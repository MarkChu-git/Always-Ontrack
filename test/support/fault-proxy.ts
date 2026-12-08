/**
 * A TCP proxy that sits between the CLI and the mock OnTrack and breaks the
 * connection the way real networks do. It does what Toxiproxy does, in
 * process, so the tests need no extra binary and run on every platform.
 */
import { once } from 'node:events';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

export type TransportFault =
  /** Pass everything through. */
  | { readonly kind: 'none' }
  /** Hold each request for a while before forwarding it. */
  | { readonly kind: 'latency'; readonly ms: number }
  /** Drop the connection before the request reaches the server. */
  | { readonly kind: 'reset_before_request' }
  /** Let the request reach the server, then drop the connection before any response. */
  | { readonly kind: 'reset_after_request' }
  /** Deliver only the first bytes of the response, then drop the connection. */
  | { readonly kind: 'truncate_response'; readonly bytes: number }
  /** Deliver the whole response head and only the first bytes of its body, then drop the connection. */
  | { readonly kind: 'truncate_body'; readonly bytes: number }
  /** Close the connection cleanly without sending a response. */
  | { readonly kind: 'close_without_response' };

/** Limits a fault to requests whose first line matches, e.g. `/^PUT /`. Others pass through. */
export type FaultScope = RegExp | undefined;

const REQUEST_LINE = /^[A-Z]+ \S+ HTTP\/1\.[01]$/;

export interface FaultProxy {
  /** `http://127.0.0.1:<port>`: use this where the upstream origin would go. */
  readonly origin: string;
  /** `<origin>/api` */
  readonly baseUrl: string;
  /** Connections accepted so far. */
  readonly connections: () => number;
  /**
   * Replace the fault. Open connections are dropped first: a client keeps
   * connections alive, and a reused one would carry the previous fault.
   */
  setFault(fault: TransportFault, scope?: FaultScope): void;
  close(): Promise<void>;
}

/** Start a proxy in front of `upstreamOrigin` (`http://host:port`). */
export async function startFaultProxy(
  upstreamOrigin: string,
  initial: TransportFault = { kind: 'none' },
): Promise<FaultProxy> {
  const upstream = new URL(upstreamOrigin);
  const upstreamPort = Number(upstream.port);
  let fault = initial;
  let scope: FaultScope;
  let accepted = 0;
  const open = new Set<Socket>();

  const track = (socket: Socket): void => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    // A peer that resets is the point of this proxy; it must not crash the test process.
    socket.on('error', () => undefined);
  };

  const server = createServer((client) => {
    accepted += 1;
    track(client);
    // Decided again at each request line. A client reuses a connection for
    // several requests in turn, and each one starts a new chunk.
    let applied: TransportFault | undefined;
    let upstreamSocket: Socket | undefined;
    let delivered = 0;
    let headEnd = -1;

    const openUpstream = (): Socket => {
      const socket = connect(upstreamPort, upstream.hostname);
      track(socket);
      client.on('close', () => socket.destroy());
      socket.on('close', () => client.destroy());
      socket.on('data', (chunk: Buffer) => {
        if (applied?.kind === 'reset_after_request') {
          client.resetAndDestroy();
          return;
        }
        if (applied?.kind === 'truncate_body') {
          // The head ends at the first blank line; everything after it is body.
          let allowed = chunk.length;
          if (headEnd === -1) {
            const marker = chunk.indexOf('\r\n\r\n');
            if (marker === -1) {
              client.write(chunk);
              return;
            }
            headEnd = marker + 4;
            allowed = Math.min(chunk.length, headEnd + applied.bytes);
          } else {
            allowed = Math.max(0, Math.min(chunk.length, applied.bytes - delivered));
          }
          client.write(chunk.subarray(0, allowed));
          delivered += Math.max(0, allowed - (delivered === 0 ? headEnd : 0));
          if (allowed < chunk.length || delivered >= applied.bytes) client.resetAndDestroy();
          return;
        }
        if (applied?.kind === 'truncate_response') {
          const room = applied.bytes - delivered;
          if (room > 0) client.write(chunk.subarray(0, room));
          delivered += chunk.length;
          if (delivered >= applied.bytes) client.resetAndDestroy();
          return;
        }
        client.write(chunk);
      });
      return socket;
    };

    client.on('data', (chunk: Buffer) => {
      const requestLine = chunk.toString('latin1').split('\r\n', 1)[0] ?? '';
      if (!applied || REQUEST_LINE.test(requestLine)) {
        applied = !scope || scope.test(requestLine) ? fault : { kind: 'none' };
        delivered = 0;
        headEnd = -1;
      }
      if (applied.kind === 'reset_before_request') {
        client.resetAndDestroy();
        return;
      }
      if (applied.kind === 'close_without_response') {
        client.end();
        return;
      }
      upstreamSocket ??= openUpstream();
      const target = upstreamSocket;
      if (applied.kind === 'latency') {
        setTimeout(() => target.write(chunk), applied.ms);
      } else {
        target.write(chunk);
      }
    });
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    origin,
    baseUrl: `${origin}/api`,
    connections: () => accepted,
    setFault(next, onlyRequests) {
      for (const socket of open) socket.destroy();
      fault = next;
      scope = onlyRequests;
    },
    async close() {
      for (const socket of open) socket.destroy();
      server.close();
      await once(server, 'close');
    },
  };
}
