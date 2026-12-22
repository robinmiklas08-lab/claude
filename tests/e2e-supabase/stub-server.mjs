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
 *
 * Run standalone with `node tests/e2e-supabase/stub-main.mjs` (stops cleanly on SIGINT/SIGTERM). This module has no
 * import.meta so the unit tests can import it.
 */
import http from 'node:http';
import { STUB_ANON_KEY, STUB_PORT } from './config.mjs';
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
  };

  const json = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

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
