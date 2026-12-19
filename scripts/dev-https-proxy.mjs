#!/usr/bin/env node
/**
 * Local HTTPS same-origin reverse proxy for KhataFlow development & isolated E2E testing.
 *
 * Security invariants (§16):
 *  - Fixed, validated internal upstreams only (no open/arbitrary proxy destinations).
 *  - Terminates local disposable TLS (never mutates OS/global certificate trust stores).
 *  - Strips untrusted client-supplied X-Forwarded-* / Forwarded headers before forwarding
 *    and sets trusted X-Forwarded-Proto: https + X-Forwarded-For from the actual socket.
 *  - Preserves multiple Set-Cookie headers verbatim (HttpOnly, Secure, SameSite, Path=/api/v1/auth)
 *    as well as Origin, Sec-Fetch-Site, X-CSRF-Token, Idempotency-Key, Idempotency-Replayed, Retry-After.
 *  - Routes /api/* and /health/* -> Fastify (API_INTERNAL_URL); all other paths -> Next.js (NEXT_INTERNAL_URL).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function parseLoopbackUrl(raw, fallback) {
  const value = raw || fallback;
  const u = new URL(value);
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) {
    throw new Error(`Refusing non-loopback internal upstream: ${value}`);
  }
  return u;
}

const apiTarget = parseLoopbackUrl(process.env.API_INTERNAL_URL, 'http://127.0.0.1:3001');
const nextTarget = parseLoopbackUrl(process.env.NEXT_INTERNAL_URL, 'http://127.0.0.1:3000');
const listenHost = process.env.HTTPS_PROXY_HOST || '127.0.0.1';
const listenPort = Number(process.env.HTTPS_PROXY_PORT || '8443');

if (!['127.0.0.1', 'localhost'].includes(listenHost)) {
  throw new Error(`Refusing non-loopback proxy listen host: ${listenHost}`);
}
if (!Number.isInteger(listenPort) || listenPort < 1024 || listenPort > 65535) {
  throw new Error(`Invalid HTTPS_PROXY_PORT: ${listenPort}`);
}

const tlsDir = process.env.HTTPS_TLS_DIR || path.join(root, '.local-tls');
const certPath = path.join(tlsDir, 'dev-cert.pem');
const keyPath = path.join(tlsDir, 'dev-key.pem');

function findOpenSSL() {
  const candidates = [
    process.env.OPENSSL_BIN,
    'openssl',
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
  ].filter(Boolean);
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['version'], { stdio: 'ignore', windowsHide: true });
      return bin;
    } catch {
      // continue
    }
  }
  throw new Error('OpenSSL binary not found. Set OPENSSL_BIN or install Git for Windows.');
}

function ensureLocalCert() {
  if (fs.existsSync(certPath) && fs.existsSync(keyPath)) return;
  fs.mkdirSync(tlsDir, { recursive: true });
  const openssl = findOpenSSL();
  execFileSync(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-sha256',
      '-days',
      '30',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1,DNS:localhost',
    ],
    { stdio: 'pipe', windowsHide: true },
  );
}

const STRIPPED_HEADERS = new Set([
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-real-ip',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function selectUpstream(urlPath) {
  if (
    urlPath === '/api' ||
    urlPath.startsWith('/api/') ||
    urlPath.startsWith('/health/') ||
    urlPath === '/health'
  ) {
    return apiTarget;
  }
  return nextTarget;
}

function buildForwardHeaders(req) {
  const out = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    const lower = k.toLowerCase();
    if (STRIPPED_HEADERS.has(lower)) continue;
    out[lower] = v;
  }
  const remoteIp = req.socket.remoteAddress?.replace(/^::ffff:/, '') || '127.0.0.1';
  out['x-forwarded-proto'] = 'https';
  out['x-forwarded-for'] = remoteIp;
  out['x-forwarded-host'] = `${listenHost}:${listenPort}`;
  out['host'] = `${listenHost}:${listenPort}`;
  return out;
}

ensureLocalCert();

const server = https.createServer(
  {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  },
  (req, res) => {
    const urlPath = req.url || '/';
    const upstream = selectUpstream(urlPath);
    const headers = buildForwardHeaders(req);
    const proxyReq = http.request(
      {
        hostname: upstream.hostname,
        port: Number(upstream.port),
        method: req.method,
        path: urlPath,
        headers,
      },
      (proxyRes) => {
        // Preserve multi-value Set-Cookie headers verbatim as array
        const resHeaders = { ...proxyRes.headers };
        delete resHeaders['transfer-encoding'];
        res.writeHead(proxyRes.statusCode || 502, resHeaders);
        proxyRes.pipe(res);
      },
    );

    proxyReq.on('error', () => {
      if (!res.headersSent) {
        const isApi = upstream === apiTarget;
        res.writeHead(503, {
          'content-type': isApi ? 'application/problem+json' : 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        });
        res.end(
          isApi
            ? JSON.stringify({
                type: 'urn:khataflow:unavailable',
                code: 'DEPENDENCY_UNAVAILABLE',
                title: 'Service unavailable',
                status: 503,
                detail: 'The backend API server is unreachable.',
                instance: 'urn:khataflow:proxy',
                requestId: 'proxy-unavailable',
              })
            : 'Frontend server unavailable',
        );
      }
    });

    req.pipe(proxyReq);
  },
);

// Support Next.js HMR WebSocket upgrades on non-API paths only
server.on('upgrade', (req, socket, head) => {
  const urlPath = req.url || '/';
  if (selectUpstream(urlPath) !== nextTarget) {
    socket.destroy();
    return;
  }
  const upstreamSocket = net.connect(Number(nextTarget.port), nextTarget.hostname, () => {
    const rawHeaders = Object.entries(req.headers)
      .filter(
        ([k]) => !['forwarded', 'x-forwarded-for', 'x-forwarded-proto'].includes(k.toLowerCase()),
      )
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
      .join('\r\n');
    upstreamSocket.write(
      `${req.method} ${urlPath} HTTP/${req.httpVersion}\r\n${rawHeaders}\r\n\r\n`,
    );
    if (head.length) upstreamSocket.write(head);
    upstreamSocket.pipe(socket);
    socket.pipe(upstreamSocket);
  });
  upstreamSocket.on('error', () => socket.destroy());
  socket.on('error', () => upstreamSocket.destroy());
});

server.listen(listenPort, listenHost, () => {
  console.log(
    `KhataFlow local HTTPS proxy listening on https://${listenHost}:${listenPort} -> API ${apiTarget.origin} | Web ${nextTarget.origin}`,
  );
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
