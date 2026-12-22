/**
 * Standalone PostgREST stand-in for the Supabase stub suite.
 *
 *  - Binds to 127.0.0.1 ONLY (the host is not configurable). Fake credentials only.
 *  - Serves GET /rest/v1/<table> from stub-data.mjs, honouring select, eq filters, order and limit.
 *  - Logs every data request and FLAGS anything the app must never do: select a seed column, select '*',
 *    write, use a key other than the fake one, or read a table the app does not use.
 *  - Control endpoints (never counted as data requests):
 *      GET /__health                  -> {"ok":true}
 *      GET /__log                     -> {hits, requests, flags}
 *      GET /__reset                   -> clears the log, modes and ratings
 *      GET /__control?table=<t|*>&mode=<ok|empty|status|flaky|slow|drop>[&status=503][&ms=7000]
 *      GET /__control?rated=1|0       -> real-looking ratings on or off
 *      GET /__auth?enabled=1[&mode=<ok|status|slow|late|drop>][&only=<token|verify|...>][&times=1][&status=503][&code=...][&ms=7000][&ttl=3600][&alg=HS256][&session=<ttl>][&age=<seconds>]
 *                                           [&google=<address|cancel>] [&stop=1|0]
 *                                     -> switches the Auth stand-in on (createAuthStub); __reset switches it off again.
 *                                        slow: waits, then handles the request; late: handles it, then waits with the answer.
 *                                        times: only the next N requests. age: every session was last refreshed, and every
 *                                        code from Google issued, that long ago. google: what the visitor does at "Google";
 *                                        stop: wait there, on a page with the link back.
 *                                        While it is off, any Auth request is flagged like every other unknown request.
 *      GET /__authlog                 -> {requests, flags} of the Auth stand-in; never a token, code or address
 *
 * Run standalone with `node tests/e2e-supabase/stub-main.mjs` (stops cleanly on SIGINT/SIGTERM). This module has no
 * import.meta so the unit tests can import it.
 */
import crypto from 'node:crypto';
import http from 'node:http';
import { APP_URL, STUB_ANON_KEY, STUB_AUTH, STUB_PORT } from './config.mjs';
import { applyRatings, createData } from './stub-data.mjs';

const HOST = '127.0.0.1';
const KNOWN_TABLES = new Set(['cities', 'restaurants', 'dishes']);
const RESERVED = new Set(['select', 'order', 'limit', 'offset']);

/** Splits on commas that are not inside parentheses. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

function parseSelect(text) {
  return splitTopLevel(text).map((token) => {
    const open = token.indexOf('(');
    if (open === -1) return token.trim();
    const head = token.slice(0, open);
    const alias = head.includes(':') ? head.split(':')[0] : head.replace(/!.*$/, '');
    return { alias, items: parseSelect(token.slice(open + 1, token.lastIndexOf(')'))) };
  });
}

function project(row, items) {
  if (items.includes('*')) return row; // returned in full on purpose: a leak would then be visible in the page
  const out = {};
  for (const item of items) {
    if (typeof item === 'string') out[item] = row[item];
    else {
      const nested = row[item.alias];
      out[item.alias] = Array.isArray(nested) ? nested.map((n) => project(n, item.items)) : nested == null ? null : project(nested, item.items);
    }
  }
  return out;
}

function sortRows(rows, order) {
  const keys = order.split(',').filter(Boolean).map((part) => part.split('.')[0]);
  return [...rows].sort((a, b) => {
    for (const key of keys) {
      const x = a[key];
      const y = b[key];
      if (x === y) continue;
      if (x == null) return 1;
      if (y == null) return -1;
      return typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    }
    return 0;
  });
}

/**
 * Stand-in for Supabase Auth: only what the app uses, with fake accounts (config.mjs) and keys made at start-up.
 * Refresh tokens follow internal/tokens/service.go of supabase/auth (the counter format). A refresh is handled in one go, like
 * under the row lock there. The newest token rotates. An older one returns the newest token without rotating if it is one step
 * old (its answer was probably lost) or if the last refresh was under 10 s ago (parallel requests). Otherwise it counts as
 * stolen: the whole session ends, for the newest token too. Not modelled: the older token format, its upgrade and lock conflicts.
 *
 * Google (internal/api/external.go and token.go): /authorize stands for Supabase and Google together and sends the browser back
 * at once. A code works once, for 5 minutes, and only with the secret whose SHA-256 came with /authorize. Sign-ups are off, so an
 * address without an account is refused. An address to return to that is not on the app's own origin is replaced by the Site URL.
 */
const REUSE_INTERVAL_MS = 10_000; // Supabase's default
const CODE_LIFETIME_MS = 300_000; // Supabase's default

function createAuthStub(json) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
  const userId = (email) => `00000000-0000-4000-8000-${crypto.createHash('sha256').update(email).digest('hex').slice(0, 12)}`;
  let state;
  const reset = () => {
    state = { enabled: false, rule: { mode: 'ok' }, ttl: 3600, alg: 'ES256', requests: [], flags: [], pending: new Map(), sessions: new Map(), google: STUB_AUTH.accounts[0], stop: false, codes: new Map() };
  };
  reset();

  function createSession(email) {
    const session = { id: crypto.randomUUID(), email, counter: 0, refreshedAt: Date.now() };
    state.sessions.set(session.id, session);
    return session;
  }

  /** A new access token with the newest refresh token. Earlier access tokens stay valid until they expire. */
  function issue(session) {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: state.alg, typ: 'JWT', ...(state.alg === 'ES256' ? { kid: 'stub-key' } : {}) };
    const claims = { sub: userId(session.email), email: session.email, role: 'authenticated', aud: 'authenticated', session_id: session.id, is_anonymous: false, iat: now, exp: now + state.ttl };
    const head = `${b64(header)}.${b64(claims)}`;
    const signature = state.alg === 'ES256'
      ? crypto.sign('sha256', Buffer.from(head), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')
      : crypto.createHmac('sha256', 'stub-secret').update(head).digest('base64url');
    return {
      access_token: `${head}.${signature}`, token_type: 'bearer', expires_in: state.ttl, expires_at: claims.exp,
      refresh_token: `stub-refresh-${session.id}.${session.counter}`, user: user(session),
    };
  }
  const user = (session) => ({
    id: userId(session.email), aud: 'authenticated', role: 'authenticated', email: session.email, app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z',
  });
  const refuse = (res, status, code, message = code) => json(res, status, { code: status, error_code: code, msg: message });
  /** The session of the access token, or the refusal that Supabase gives. */
  function bearer(req, res) {
    let claims;
    try {
      claims = JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1], 'base64url'));
    } catch {
      claims = { exp: 0 };
    }
    if (claims.exp * 1000 < Date.now()) return void refuse(res, 403, 'bad_jwt');
    return state.sessions.get(claims.session_id) ?? void refuse(res, 403, 'session_not_found');
  }

  function refresh(res, token) {
    const [id, counter] = String(token).replace('stub-refresh-', '').split('.');
    const session = state.sessions.get(id);
    if (!session) return refuse(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    const behind = session.counter - Number(counter);
    if (behind === 0) session.counter++;
    else if (behind !== 1 && Date.now() - session.refreshedAt >= REUSE_INTERVAL_MS) {
      state.sessions.delete(id);
      return refuse(res, 400, 'refresh_token_already_used', 'Invalid Refresh Token: Already Used');
    }
    session.refreshedAt = Date.now();
    return json(res, 200, issue(session));
  }

  function authorize(req, res, url) {
    const get = (name) => url.searchParams.get(name);
    if (get('provider') !== 'google') return refuse(res, 400, 'validation_failed', 'Unsupported provider');
    if (get('code_challenge_method') !== 's256' || !/^[\w-]{43}$/.test(get('code_challenge') ?? '')) state.flags.push('google-without-pkce');
    if (/[?&](access_type|scopes|prompt)=/.test(url.search)) state.flags.push('google-asks-for-more');
    let back;
    try {
      back = new URL(get('redirect_to'));
    } catch {
      back = new URL(APP_URL);
    }
    if (back.origin !== APP_URL) {
      state.flags.push('redirect-not-allowed');
      back = new URL(APP_URL);
    }
    const refused = (error, code, text) => {
      const answer = new URLSearchParams({ error, error_description: text, ...(code ? { error_code: code } : {}) });
      back.search = answer.toString();
      back.hash = answer.toString();
    };
    if (state.google === 'cancel') refused('access_denied', '', 'The user denied access');
    else if (!STUB_AUTH.accounts.includes(state.google)) refused('access_denied', 'signup_disabled', 'Signups not allowed for this instance');
    else {
      const code = `stub-auth-code-${crypto.randomUUID()}`;
      state.codes.set(code, { email: state.google, challenge: get('code_challenge'), at: Date.now() });
      back.searchParams.set('code', code);
    }
    if (state.stop) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(`<h1>Stand-in for Google</h1><a href="${back.toString().replaceAll('&', '&amp;')}">Back</a>`);
    }
    res.writeHead(302, { location: back.toString() });
    return res.end();
  }

  function exchange(res, { auth_code: code, code_verifier: verifier }) {
    const flow = state.codes.get(code);
    if (!flow) return refuse(res, 404, 'flow_state_not_found');
    if (Date.now() - flow.at > CODE_LIFETIME_MS) return refuse(res, 422, 'flow_state_expired');
    if (crypto.createHash('sha256').update(String(verifier)).digest('base64url') !== flow.challenge) return refuse(res, 400, 'bad_code_verifier');
    state.codes.delete(code);
    return json(res, 200, { ...issue(createSession(flow.email)), provider_token: STUB_AUTH.googleToken, provider_refresh_token: `${STUB_AUTH.googleToken}-refresh` });
  }

  /** Everything happens at once, but the answer leaves `ms` later. */
  const answerLate = (res, ms) => ({
    writeHead(...head) { this.head = head; },
    end(body) {
      setTimeout(() => {
        if (!res.destroyed) res.writeHead(...this.head).end(body);
      }, ms);
    },
  });

  function handle(req, res, url, body) {
    const path = url.pathname.replace('/auth/v1/', '');
    if (req.method === 'GET' && path === '.well-known/jwks.json') {
      return json(res, 200, { keys: state.alg === 'ES256' ? [{ ...publicKey.export({ format: 'jwk' }), kid: 'stub-key', alg: 'ES256', use: 'sig', key_ops: ['verify'] }] : [] });
    }
    if (req.method === 'GET' && path === 'user') {
      const session = bearer(req, res);
      return session && json(res, 200, user(session));
    }
    if (req.method === 'GET' && path === 'authorize') return authorize(req, res, url);
    if (req.method === 'POST' && path === 'token' && url.searchParams.get('grant_type') === 'pkce') return exchange(res, body);
    if (req.method === 'POST' && path === 'otp') {
      if (body.create_user !== false) state.flags.push('sign-up-allowed');
      if (!STUB_AUTH.accounts.includes(body.email)) return refuse(res, 422, 'otp_disabled', 'Signups not allowed for otp');
      if (state.pending.get(body.email) === 'limited') return refuse(res, 429, 'over_email_send_rate_limit');
      state.pending.set(body.email, 'sent');
      return json(res, 200, {});
    }
    if (req.method === 'POST' && path === 'verify') {
      const byLink = body.token_hash !== undefined;
      const email = byLink ? (body.type === 'invite' ? STUB_AUTH.accounts[1] : STUB_AUTH.accounts[0]) : body.email;
      const hash = body.type === 'invite' ? STUB_AUTH.inviteHash : STUB_AUTH.linkHash;
      const right = byLink ? body.token_hash === hash && state.pending.get(hash) !== 'used' : body.token === STUB_AUTH.code && state.pending.get(email) === 'sent';
      if (!right) return refuse(res, 403, 'otp_expired', 'Token has expired or is invalid');
      state.pending.set(byLink ? hash : email, 'used');
      return json(res, 200, issue(createSession(email)));
    }
    if (req.method === 'POST' && path === 'token' && url.searchParams.get('grant_type') === 'refresh_token') {
      return refresh(res, body.refresh_token);
    }
    if (req.method === 'POST' && path === 'logout') {
      if (url.searchParams.get('scope') !== 'local') state.flags.push('sign-out-scope');
      const session = bearer(req, res);
      if (!session) return undefined;
      state.sessions.delete(session.id);
      res.writeHead(204);
      return res.end();
    }
    state.flags.push(`unknown ${req.method} ${path}`);
    return refuse(res, 404, 'not_found');
  }

  return {
    reset,
    get enabled() { return state.enabled; },
    log: () => ({ requests: state.requests, flags: state.flags, sessions: state.sessions.size }),
    control(url) {
      const get = (name) => url.searchParams.get(name);
      if (get('enabled') === '1') state.enabled = true;
      if (get('mode')) state.rule = { mode: get('mode'), only: get('only'), status: Number(get('status') ?? 503), code: get('code') ?? 'unexpected_failure', ms: Number(get('ms') ?? 7000), times: Number(get('times') ?? Infinity) };
      if (get('ttl')) state.ttl = Number(get('ttl'));
      if (get('alg')) state.alg = get('alg');
      if (get('limit')) state.pending.set(get('limit'), 'limited');
      if (get('revoke')) state.sessions.clear();
      if (get('google')) state.google = get('google');
      if (get('stop')) state.stop = get('stop') === '1';
      if (get('age')) {
        const then = Date.now() - Number(get('age')) * 1000;
        for (const s of state.sessions.values()) s.refreshedAt = then;
        for (const c of state.codes.values()) c.at = then;
      }
      if (!get('session')) return {};
      // A ready-made session whose access token lives this many seconds; a negative number has expired already.
      const session = createSession(STUB_AUTH.accounts[0]);
      const usual = state.ttl;
      state.ttl = Number(get('session'));
      const issued = issue(session);
      state.ttl = usual;
      return issued;
    },
    async receive(req, res, url) {
      const path = url.pathname.replace('/auth/v1/', '');
      state.requests.push(`${req.method} ${path}`);
      // The browser itself opens /authorize, so it sends no key there.
      if (path !== 'authorize' && req.headers.apikey !== STUB_ANON_KEY) state.flags.push('unexpected-credential');
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const { mode, only, status, code, ms } = state.rule;
      const applies = (!only || path === only) && state.rule.times > 0;
      if (applies) state.rule.times--;
      if (applies && mode === 'drop') return req.socket.destroy();
      if (applies && mode === 'status') return refuse(res, status, code);
      if (applies && mode === 'slow') await new Promise((resolve) => setTimeout(resolve, ms));
      if (res.destroyed) return undefined;
      return handle(req, applies && mode === 'late' ? answerLate(res, ms) : res, url, raw ? JSON.parse(raw) : {});
    },
  };
}

/**
 * @param {{ port?: number }} [options] port 0 picks a free one (tests).
 * @returns {Promise<{ url: string, port: number, address: string, close: () => Promise<void> }>}
 */
export async function startStubServer({ port = STUB_PORT } = {}) {
  let data = createData();
  let modes = new Map(); // table or '*' -> { mode, status, ms }
  let flakyUsed = new Set();
  let requests = [];
  let flags = [];
  const sockets = new Set();

  const reset = () => {
    data = createData();
    modes = new Map();
    flakyUsed = new Set();
    requests = [];
    flags = [];
    auth.reset();
  };

  const json = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  const auth = createAuthStub(json);

  const flag = (reason, table, detail) => flags.push({ reason, table, ...(detail ? { detail } : {}) });

  function inspect(req, url, table) {
    const select = url.searchParams.get('select') ?? '';
    // Only the select text is echoed back (it is fixed application code); credentials are never recorded.
    if (/_seed/i.test(url.search)) flag('seed-column-requested', table, select);
    if (select.split(/[,()]/).some((p) => p.trim() === '*') || /(^|&)select=\*/.test(url.search.slice(1))) flag('select-star', table, select);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? '')) flag('non-read-method', table, req.method);
    const apikey = req.headers.apikey;
    const auth = req.headers.authorization;
    if ((apikey !== undefined && apikey !== STUB_ANON_KEY) || (auth !== undefined && auth !== `Bearer ${STUB_ANON_KEY}`) || (apikey === undefined && auth === undefined)) {
      flag('unexpected-credential', table);
    }
    if (!KNOWN_TABLES.has(table)) flag('unknown-table', table);
  }

  function control(url, res) {
    const rated = url.searchParams.get('rated');
    if (rated !== null) {
      data = createData();
      if (rated === '1') applyRatings(data);
    }
    const mode = url.searchParams.get('mode');
    if (mode) {
      const table = url.searchParams.get('table') ?? '*';
      if (!['ok', 'empty', 'status', 'flaky', 'slow', 'drop'].includes(mode)) return json(res, 400, { error: 'unknown mode' });
      modes.set(table, { mode, status: Number(url.searchParams.get('status') ?? 503), ms: Number(url.searchParams.get('ms') ?? 7000) });
      flakyUsed.delete(table);
    }
    return json(res, 200, { ok: true, modes: Object.fromEntries(modes) });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${HOST}`);
    if (url.pathname === '/__health') return json(res, 200, { ok: true });
    if (url.pathname === '/__reset') {
      reset();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/__control') return control(url, res);
    if (url.pathname === '/__auth') {
      return json(res, 200, auth.control(url));
    }
    if (url.pathname === '/__authlog') return json(res, 200, auth.log());
    if (auth.enabled && url.pathname.startsWith('/auth/v1/')) {
      auth.receive(req, res, url).catch(() => req.socket.destroy());
      return undefined;
    }
    if (url.pathname === '/__log') {
      const hits = {};
      for (const r of requests) hits[r.table] = (hits[r.table] ?? 0) + 1;
      return json(res, 200, { hits, requests, flags });
    }

    const match = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    const table = match ? match[1] : url.pathname;
    requests.push({ method: req.method, table, query: url.search });
    inspect(req, url, table);
    if (!match) return json(res, 404, { message: 'not found' });

    const rule = modes.get(table) ?? modes.get('*') ?? { mode: 'ok' };
    const respond = () => {
      if (rule.mode === 'status') return json(res, rule.status, { code: 'STUB', message: `stub status ${rule.status}` });
      if (rule.mode === 'empty') return json(res, 200, []);
      if (rule.mode === 'flaky' && !flakyUsed.has(`${table}`)) {
        flakyUsed.add(`${table}`);
        return json(res, 503, { code: 'STUB', message: 'stub flaky first request' });
      }
      const rows = data[table];
      if (!rows) return json(res, 404, { message: 'unknown table' });
      let out = rows;
      for (const [key, value] of url.searchParams) {
        if (RESERVED.has(key) || !value.startsWith('eq.')) continue;
        out = out.filter((row) => String(row[key]) === value.slice(3));
      }
      const order = url.searchParams.get('order');
      if (order) out = sortRows(out, order);
      const limit = url.searchParams.get('limit');
      if (limit) out = out.slice(0, Number(limit));
      const items = parseSelect(url.searchParams.get('select') ?? '*');
      return json(res, 200, out.map((row) => project(row, items)));
    };

    if (rule.mode === 'drop') return req.socket.destroy();
    if (rule.mode === 'slow') {
      const timer = setTimeout(respond, rule.ms);
      res.on('close', () => clearTimeout(timer));
      return;
    }
    return respond();
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, resolve);
  });
  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;
  return {
    url: `http://${HOST}:${boundPort}`,
    port: boundPort,
    address: typeof address === 'object' && address ? address.address : '',
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve(undefined));
      }),
  };
}
