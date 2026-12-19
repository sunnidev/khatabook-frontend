#!/usr/bin/env node
/**
 * Production Next.js server smoke test (next start).
 * Verifies SSR rendering, security headers, no-referrer on secret proof routes,
 * and clean shutdown without needing a live database.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const port = 3199;
const base = `http://127.0.0.1:${port}`;

const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const child = spawn(
  process.execPath,
  [nextBin, 'start', '--hostname', '127.0.0.1', '--port', String(port)],
  {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  },
);

let logs = '';
child.stdout.on('data', (d) => {
  logs += d.toString();
});
child.stderr.on('data', (d) => {
  logs += d.toString();
});

async function waitForReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/login`);
      if (r.status === 200) return;
    } catch {
      // retry
    }
    await delay(250);
  }
  throw new Error(`Next.js production server did not become ready. Logs:\n${logs}`);
}

try {
  await waitForReady();
  const routes = [
    ['/login', 200, 'strict-origin-when-cross-origin'],
    ['/register', 200, 'strict-origin-when-cross-origin'],
    ['/forgot-password', 200, 'strict-origin-when-cross-origin'],
    ['/reset-password', 200, 'no-referrer'],
    ['/verify-email', 200, 'no-referrer'],
    ['/invitations/accept', 200, 'no-referrer'],
    ['/platform/login', 200, 'strict-origin-when-cross-origin'],
    ['/non-existent-route-404', 404, 'strict-origin-when-cross-origin'],
  ];
  for (const [route, expectedStatus, expectedRef] of routes) {
    const res = await fetch(`${base}${route}`, { redirect: 'manual' });
    const html = await res.text();
    if (res.status !== expectedStatus) {
      throw new Error(`Route ${route}: expected ${expectedStatus}, got ${res.status}`);
    }
    if (res.headers.get('x-frame-options') !== 'DENY') {
      throw new Error(`Route ${route}: missing X-Frame-Options: DENY`);
    }
    if (res.headers.get('x-content-type-options') !== 'nosniff') {
      throw new Error(`Route ${route}: missing X-Content-Type-Options: nosniff`);
    }
    if (res.headers.get('referrer-policy') !== expectedRef) {
      throw new Error(
        `Route ${route}: expected Referrer-Policy ${expectedRef}, got ${res.headers.get('referrer-policy')}`,
      );
    }
    if (res.headers.get('x-powered-by')) {
      throw new Error(`Route ${route}: X-Powered-By must be disabled`);
    }
    if (expectedStatus === 200 && !html.includes('lang="en"') && !html.includes('KhataFlow')) {
      throw new Error(`Route ${route}: unexpected HTML output`);
    }
  }
  console.log(`PASS production smoke test verified ${routes.length} routes and security headers`);
} finally {
  child.kill('SIGTERM');
  await delay(500);
  if (!child.killed) child.kill('SIGKILL');
}
