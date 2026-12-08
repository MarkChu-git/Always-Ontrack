import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MockRequest {
  method: string;
  /** Path and query as received, e.g. `/api/projects?include_inactive=true`. */
  url: string;
  headers: IncomingMessage['headers'];
  body: string;
}

export interface MockReply {
  status?: number;
  json?: unknown;
  body?: string | Uint8Array;
  headers?: Record<string, string | string[]>;
}

/** A canned JSON payload, or a function of the request; `null` answers 404. */
/** A JSON body, or a function of the request: `(request) => MockReply | null`, possibly async. */
export type MockRoute = unknown;

export interface MockOnTrack {
  server: Server;
  /** `http://127.0.0.1:<port>` */
  origin: string;
  /** `<origin>/api`, the value a saved session or `--base-url` takes. */
  baseUrl: string;
  /** Every request received, in arrival order. */
  requests: MockRequest[];
  /** Number of requests seen for `METHOD /path` (query string ignored). */
  count(route: string): number;
  close(): Promise<void>;
}

export interface MockOnTrackOptions {
  /** Delay every response, to make round-trip counts visible in timings. */
  latencyMs?: number;
}

export function sendJson(response: ServerResponse, payload: unknown, status = 200): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(payload));
}

async function readBody(request: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of request as AsyncIterable<Buffer>) {
    body += chunk.toString('utf8');
  }
  return body;
}

/** Listen on a loopback port with a raw `node:http` handler. */
export async function startMockServer(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<{ server: Server; origin: string; baseUrl: string; close(): Promise<void> }> {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    server,
    origin,
    baseUrl: `${origin}/api`,
    close: () =>
      new Promise((resolveClose) => {
        server.close(() => resolveClose());
        server.closeAllConnections();
      }),
  };
}

/**
 * Loopback OnTrack mock driven by a route table keyed `METHOD /path` (query
 * string ignored when matching). Unmatched requests answer 404.
 */
export async function startMockOnTrack(
  routes: Record<string, MockRoute>,
  options: MockOnTrackOptions = {},
): Promise<MockOnTrack> {
  const requests: MockRequest[] = [];
  const keyOf = (method: string, url: string): string => `${method} ${url.split('?', 1)[0]}`;
  const mock = await startMockServer((incoming, response) => {
    void (async () => {
      const request: MockRequest = {
        method: incoming.method ?? 'GET',
        url: incoming.url ?? '/',
        headers: incoming.headers,
        body: await readBody(incoming),
      };
      requests.push(request);
      if (options.latencyMs) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, options.latencyMs));
      }
      const key = keyOf(request.method, request.url);
      const route = Object.hasOwn(routes, key) ? routes[key] : null;
      const reply: MockReply | null =
        typeof route === 'function'
          ? await (route as (request: MockRequest) => MockReply | null | Promise<MockReply | null>)(
              request,
            )
          : route === null
            ? null
            : { json: route };
      if (reply === null) {
        response.writeHead(404).end();
        return;
      }
      if (reply.body !== undefined) {
        response.writeHead(reply.status ?? 200, reply.headers).end(reply.body);
        return;
      }
      response.writeHead(reply.status ?? 200, {
        'content-type': 'application/json',
        ...reply.headers,
      });
      response.end(JSON.stringify(reply.json ?? null));
    })();
  });
  return {
    ...mock,
    requests,
    count: (route) =>
      requests.filter((request) => keyOf(request.method, request.url) === route).length,
  };
}
