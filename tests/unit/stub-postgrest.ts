import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest {
  method: string;
  pathname: string;
  query: URLSearchParams;
  headers: http.IncomingHttpHeaders;
}

export interface StubResponse {
  status?: number;
  body: unknown;
}

/** Fake anon key. It is not a credential; it only lets the tests check which key the client sends. */
export const STUB_ANON_KEY = 'stub-anon-key-not-a-credential';

/**
 * A minimal PostgREST stand-in on 127.0.0.1 (loopback only, random port). It records every request
 * and answers from the supplied function. No network beyond this machine is used.
 */
export async function startStub(answer: (req: RecordedRequest) => StubResponse) {
  const requests: RecordedRequest[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const recorded: RecordedRequest = { method: req.method ?? 'GET', pathname: url.pathname, query: url.searchParams, headers: req.headers };
    requests.push(recorded);
    const { status = 200, body } = answer(recorded);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
