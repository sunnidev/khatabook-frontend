#!/usr/bin/env node
/**
 * Disposable full-stack live E2E runner for KhataFlow Phase 10 and opt-in Phase 11.
 *
 * Spins up strictly disposable local infrastructure:
 *  1. Disposable PostgreSQL 18.7 cluster in os.tmpdir() initialized with backend migrations 0001-0003
 *     + reference.sql + local-grants.sql + identity.sql + tenancy.sql + core-business.sql (read-only).
 *  2. Disposable Redis container (redis:8.12.2-alpine) labeled khata.verify=kf10e2e.
 *  3. Ephemeral Ed25519 JWKS key bundle in os.tmpdir().
 *  4. Local synthetic mail catcher (http://127.0.0.1:<mailPort>) capturing Fastify localMail POSTs.
 *  5. Real Fastify backend (backend/dist/src/server.js) with AUTH_ENABLED=true & AUTH_WEB_ORIGIN=https://127.0.0.1:8443.
 *  6. Real Next.js production server (next start on http://127.0.0.1:3100).
 *  7. Real local HTTPS reverse proxy (scripts/dev-https-proxy.mjs on https://127.0.0.1:8443).
 *  8. Playwright real Chrome suite (src/tests/e2e/phase10.spec.ts).
 *
 * Cleans up every child process, disposable Redis container, and temp directory in finally{}.
 * Never touches real databases, global TLS trust stores, or unrelated Docker resources.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const backendRoot = path.resolve(frontendRoot, '..', 'backend');
const businessCloseout = process.argv.includes('--business-closeout');
const business = process.argv.includes('--business');
const platform = business || businessCloseout || process.argv.includes('--platform');
const platformShots = path.resolve(frontendRoot, '..', 'docs', 'phases', 'phase-11', 'screenshots');

const pgBin = process.env.PG_BIN || 'C:\\Program Files\\PostgreSQL\\18\\bin';
const exe = (name) => path.join(pgBin, name + (process.platform === 'win32' ? '.exe' : ''));
const secret = () => randomBytes(24).toString('hex');

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject).listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function runCmd(program, args, opts = {}) {
  const r = spawnSync(program, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120_000,
    ...(program === exe('pg_ctl') ? { stdio: 'ignore' } : {}),
    ...opts,
  });
  if (r.status !== 0) {
    throw new Error(
      `${path.basename(program)} ${args.join(' ')} failed (${r.status}):\n${r.stdout || ''}\n${r.stderr || ''}`,
    );
  }
  return r.stdout;
}

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kf10-e2e-'));
const screenshotsDir =
  business && process.env.KF_UPDATE_BUSINESS_SHOTS === '1'
    ? path.resolve(frontendRoot, '..', 'docs', 'phases', 'phase-12', 'screenshots')
    : platform && process.env.KF_UPDATE_PLATFORM_SHOTS === '1'
      ? platformShots
      : path.join(tmpBase, 'screenshots');
const ageMarker = path.join(tmpBase, 'age-session');
const pgData = path.join(tmpBase, 'pgdata');
const tlsDir = path.join(tmpBase, 'tls');
const keyFile = path.join(tmpBase, 'jwks.json');
const runId = randomBytes(4).toString('hex');
const redisContainer = `kf10-e2e-redis-${runId}`;

let pgStarted = false;
let redisStarted = false;
let mailServer = null;
const children = [];

function spawnBg(name, program, args, opts = {}) {
  const logFile = path.join(tmpBase, `${name}.log`);
  const fd = fs.openSync(logFile, 'w');
  const child = spawn(program, args, {
    stdio: ['ignore', fd, fd],
    windowsHide: true,
    ...opts,
  });
  children.push({ name, child, fd, logFile });
  return { child, logFile };
}

async function waitHttp(url, label, logFile, rejectUnauthorized = true) {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(url, {
        ...(rejectUnauthorized ? {} : {}),
      });
      if (r.ok || r.status === 200) return;
    } catch {
      // retry
    }
    await delay(250);
  }
  const tail =
    logFile && fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').slice(-2000) : '';
  throw new Error(`${label} did not become ready at ${url}.\n${tail}`);
}

try {
  fs.mkdirSync(screenshotsDir, { recursive: true });

  const pgPort = await getFreePort();
  const redisPort = await getFreePort();
  const mailPort = await getFreePort();
  const apiPort = await getFreePort();
  const nextPort = await getFreePort();
  const httpsPort = process.env.E2E_HTTPS_PORT
    ? Number(process.env.E2E_HTTPS_PORT)
    : await getFreePort();
  const publicOrigin = `https://127.0.0.1:${httpsPort}`;

  // 1. Disposable PostgreSQL 18.7
  console.log(`[e2e] Starting disposable PostgreSQL 18.7 on 127.0.0.1:${pgPort}...`);
  const adminPass = secret();
  const pwFile = path.join(tmpBase, 'pgpass');
  fs.writeFileSync(pwFile, adminPass + '\n', { mode: 0o600 });
  runCmd(exe('initdb'), [
    '-D',
    pgData,
    '-U',
    'fixture_admin',
    `--pwfile=${pwFile}`,
    '--auth=scram-sha-256',
    '--encoding=UTF8',
    '--locale=C',
    '--no-sync',
  ]);
  fs.unlinkSync(pwFile);
  runCmd(exe('pg_ctl'), [
    '-D',
    pgData,
    '-l',
    path.join(tmpBase, 'postgres.log'),
    '-o',
    `-h 127.0.0.1 -p ${pgPort}`,
    '-w',
    'start',
  ]);
  pgStarted = true;

  const rolePass = {
    kf_migrator: secret(),
    kf_application: secret(),
    kf_identity: secret(),
    kf_worker: secret(),
    kf_platform: secret(),
  };
  const dbName = 'khataflow_phase10_e2e';
  const pgUrl = (role, pass, db = dbName) =>
    `postgresql://${role}:${pass}@127.0.0.1:${pgPort}/${db}`;

  const psql = (connUrl, sqlOrFile, isFile = false) => {
    const db = new URL(connUrl);
    const result = spawnSync(
      exe('psql'),
      [
        '-X',
        '-h',
        '127.0.0.1',
        '-p',
        String(pgPort),
        '-U',
        db.username,
        '-d',
        db.pathname.slice(1),
        '-v',
        'ON_ERROR_STOP=1',
        '-f',
        isFile ? sqlOrFile : '-',
      ],
      {
        env: { ...process.env, PGPASSWORD: db.password },
        input: isFile ? undefined : sqlOrFile,
        encoding: 'utf8',
        windowsHide: true,
        timeout: 120000,
      },
    );
    if (result.status !== 0) throw Error('Isolated SQL step failed (' + result.status + ')');
  };

  const adminUrl = pgUrl('fixture_admin', adminPass, 'postgres');
  psql(
    adminUrl,
    [
      `CREATE ROLE kf_migrator LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${rolePass.kf_migrator}';`,
      `CREATE ROLE kf_application LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${rolePass.kf_application}';`,
      `CREATE ROLE kf_worker LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${rolePass.kf_worker}';`,
      ...(platform
        ? [
            `CREATE ROLE kf_platform NOINHERIT LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${rolePass.kf_platform}';`,
          ]
        : []),
      `CREATE ROLE kf_identity NOINHERIT LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${rolePass.kf_identity}';`,
    ].join('\n'),
  );
  psql(adminUrl, `CREATE DATABASE ${dbName} OWNER kf_migrator;`);

  const migratorUrl = pgUrl('kf_migrator', rolePass.kf_migrator);
  // Apply the inherited migrations and optional platform migration + reference seed + strict least-privilege access SQL
  for (const rel of [
    'prisma/migrations/202612160001_baseline/migration.sql',
    'prisma/migrations/202612160002_integrity/migration.sql',
    'prisma/migrations/202612180003_tenancy_support/migration.sql',
    ...(platform
      ? [
          'prisma/migrations/202612190004_platform_console/migration.sql',
          'prisma/access/platform.sql',
        ]
      : []),
    'prisma/seed/reference.sql',
    'scripts/local-grants.sql',
    'prisma/access/identity.sql',
    'prisma/access/tenancy.sql',
    'prisma/access/core-business.sql',
  ]) {
    psql(migratorUrl, path.join(backendRoot, rel), true);
  }

  const newKey = () => randomBytes(32).toString('hex');
  const factorKey = newKey();
  const accounts = platform
    ? await (
        await import('../../backend/scripts/platform-fixtures.mjs')
      ).operators(migratorUrl, factorKey)
    : [];
  // Test-only clock fixture. No database credentials go to the browser worker.
  if (platform)
    fs.watchFile(ageMarker, { interval: 150 }, (stat) => {
      if (!stat.size) return;
      fs.unwatchFile(ageMarker);
      const id = accounts[4].id;
      if (!/^[a-f0-9-]{36}$/.test(id)) return;
      try {
        psql(
          migratorUrl,
          `DO $$ BEGIN
        UPDATE platform_sessions SET created_at=created_at-interval '6 minutes',expires_at=expires_at-interval '6 minutes',authenticated_at=authenticated_at-interval '6 minutes'
        WHERE user_id='${id}' AND revoked_at IS NULL;
        IF NOT FOUND THEN RAISE EXCEPTION 'Missing operator fixture'; END IF;
      END $$;`,
        );
        fs.writeFileSync(ageMarker + '.done', 'ok');
      } catch {
        console.error('Failed to age disposable operator session');
      }
    });
  // 2. Disposable Redis container
  console.log(`[e2e] Starting disposable Redis on 127.0.0.1:${redisPort}...`);
  runCmd('docker', [
    'run',
    '-d',
    '--rm',
    '--name',
    redisContainer,
    '--label',
    'khata.verify=kf10e2e',
    '-p',
    `127.0.0.1:${redisPort}:6379`,
    process.env.E2E_REDIS_IMAGE || 'redis:8-alpine',
    'redis-server',
    '--save',
    '',
    '--appendonly',
    'no',
  ]);
  redisStarted = true;
  for (let i = 0; i < 40; i++) {
    const ping = spawnSync('docker', ['exec', redisContainer, 'redis-cli', 'ping'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (ping.status === 0 && ping.stdout.trim() === 'PONG') break;
    await delay(250);
  }

  // 3. Ephemeral Ed25519 JWKS
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  fs.writeFileSync(
    keyFile,
    JSON.stringify({
      active: 'e2e-current',
      privateKey: privateKey.export({ format: 'pem', type: 'pkcs8' }),
      binding: randomBytes(32).toString('base64url'),
      keys: [{ kid: 'e2e-current', pem: publicKey.export({ format: 'pem', type: 'spki' }) }],
    }),
    { mode: 0o600 },
  );

  // 4. Local synthetic mail catcher
  const inbox = [];
  mailServer = http.createServer((req, res) => {
    const u = new URL(req.url || '/', `http://127.0.0.1:${mailPort}`);
    if (req.method === 'POST' && u.pathname === '/messages') {
      let body = '';
      req.on('data', (c) => {
        body += c;
      });
      req.on('end', () => {
        try {
          inbox.push({ ...JSON.parse(body), receivedAt: Date.now() });
          res.writeHead(202, { 'content-type': 'application/json' });
          res.end('{"accepted":true}');
        } catch {
          res.writeHead(400);
          res.end();
        }
      });
      return;
    }
    if (req.method === 'GET' && u.pathname === '/messages') {
      const email = u.searchParams.get('email')?.toLowerCase();
      const purpose = u.searchParams.get('purpose');
      const filtered = inbox.filter(
        (m) =>
          (!email || String(m.email).toLowerCase() === email) &&
          (!purpose || m.purpose === purpose),
      );
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(filtered));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mailServer.listen(mailPort, '127.0.0.1', resolve));

  // 5. Real Fastify backend (compiled dist/src/server.js)
  console.log(`[e2e] Starting real Fastify backend on 127.0.0.1:${apiPort}...`);
  const backendEntry = path.join(backendRoot, 'dist', 'src', 'server.js');
  if (!fs.existsSync(backendEntry)) {
    throw new Error(`Missing compiled backend at ${backendEntry}. Run npm run build in backend/.`);
  }
  const apiBg = spawnBg('backend', process.execPath, [backendEntry], {
    cwd: backendRoot,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(apiPort),
      LOG_LEVEL: 'warn',
      // Return UTC timestamptz values to the Prisma adapter before business-zone formatting.
      PGOPTIONS: '-c timezone=UTC',
      DATABASE_URL: pgUrl('kf_application', rolePass.kf_application),
      IDENTITY_DATABASE_URL: pgUrl('kf_identity', rolePass.kf_identity),
      REDIS_URL: `redis://127.0.0.1:${redisPort}/0`,
      CORS_ALLOWED_ORIGINS: publicOrigin,
      TRUSTED_PROXY_CIDRS: '127.0.0.1/32',
      RATE_LIMIT_MAX: '500',
      AUTH_ENABLED: 'true',
      PLATFORM_ENABLED: String(platform),
      ...(platform
        ? {
            PLATFORM_DATABASE_URL: pgUrl('kf_platform', rolePass.kf_platform),
            PLATFORM_SIGNING_KEY: newKey(),
            PLATFORM_STATE_KEY: newKey(),
            PLATFORM_FACTOR_KEY: factorKey,
          }
        : {}),
      AUTH_KEYS_PATH: keyFile,
      AUTH_ISSUER: 'https://issuer.khataflow.local',
      AUTH_WEB_ORIGIN: publicOrigin,
      AUTH_WEB_AUDIENCE: 'khataflow-web',
      AUTH_MOBILE_AUDIENCE: 'khataflow-mobile',
      AUTH_PLATFORM_AUDIENCE: 'khataflow-platform',
      AUTH_LOGIN_ATTEMPTS: '30',
      AUTH_LOCAL_MAIL_PORT: String(mailPort),
    },
  });
  await waitHttp(`http://127.0.0.1:${apiPort}/health/ready`, 'Fastify backend', apiBg.logFile);

  // 6. Real Next.js production server
  console.log(`[e2e] Starting real Next.js server on 127.0.0.1:${nextPort}...`);
  const nextBin = path.join(frontendRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  const nextBg = spawnBg(
    'nextjs',
    process.execPath,
    [nextBin, 'start', '--hostname', '127.0.0.1', '--port', String(nextPort)],
    {
      cwd: frontendRoot,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PLATFORM_ENABLED: String(platform),
        API_INTERNAL_URL: `http://127.0.0.1:${apiPort}`,
        APP_PUBLIC_ORIGIN: publicOrigin,
      },
    },
  );
  await waitHttp(`http://127.0.0.1:${nextPort}/login`, 'Next.js server', nextBg.logFile);

  // 7. Real local HTTPS reverse proxy
  console.log(`[e2e] Starting local HTTPS reverse proxy on ${publicOrigin}...`);
  const proxyBg = spawnBg(
    'https-proxy',
    process.execPath,
    [path.join(frontendRoot, 'scripts', 'dev-https-proxy.mjs')],
    {
      cwd: frontendRoot,
      env: {
        ...process.env,
        API_INTERNAL_URL: `http://127.0.0.1:${apiPort}`,
        NEXT_INTERNAL_URL: `http://127.0.0.1:${nextPort}`,
        HTTPS_PROXY_HOST: '127.0.0.1',
        HTTPS_PROXY_PORT: String(httpsPort),
        HTTPS_TLS_DIR: tlsDir,
      },
    },
  );
  // Wait for HTTPS proxy to generate cert and print its listening banner
  for (let i = 0; i < 60; i++) {
    const logTxt = fs.existsSync(proxyBg.logFile) ? fs.readFileSync(proxyBg.logFile, 'utf8') : '';
    if (
      logTxt.includes('listening on https://') &&
      fs.existsSync(path.join(tlsDir, 'dev-cert.pem'))
    ) {
      break;
    }
    await delay(200);
  }
  const proxyLog = fs.existsSync(proxyBg.logFile) ? fs.readFileSync(proxyBg.logFile, 'utf8') : '';
  if (
    !proxyLog.includes('listening on https://') ||
    !fs.existsSync(path.join(tlsDir, 'dev-cert.pem'))
  ) {
    throw new Error(`HTTPS proxy failed to initialize:\n${proxyLog}`);
  }

  // 8. Run Playwright real Chrome suite
  console.log('[e2e] Running Playwright real-backend browser E2E suite...');
  const pwBin = path.join(
    frontendRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'playwright.cmd' : 'playwright',
  );
  const pwEnv = {
    ...process.env,
    E2E_BASE_URL: publicOrigin,
    ...(platform
      ? { KF_TEST_OPERATORS: JSON.stringify(accounts), KF_TEST_AGE_MARKER: ageMarker }
      : {}),
    E2E_MAIL_URL: `http://127.0.0.1:${mailPort}`,
    E2E_API_INTERNAL_URL: `http://127.0.0.1:${apiPort}`,
    E2E_SCREENSHOTS_DIR: screenshotsDir,
  };
  const extraPwArgs = businessCloseout
    ? [
        'src/tests/e2e/phase12-closeout.spec.ts',
        ...process.argv.slice(2).filter((v) => v !== '--business-closeout'),
      ]
    : business
      ? [
          'src/tests/e2e/phase12.spec.ts',
          ...process.argv.slice(2).filter((v) => v !== '--business'),
        ]
      : platform
        ? [
            'src/tests/e2e/phase11.spec.ts',
            ...process.argv.slice(2).filter((v) => v !== '--platform'),
          ]
        : [...process.argv.slice(2), '--grep-invert', 'Phase 11|Phase 12'];
  const pwArgs = ['test', ...extraPwArgs, ...(platform ? ['--reporter=list', '--trace=off'] : [])];
  // Use async spawn (NOT spawnSync!) so the local mailServer on this event loop stays responsive
  const pwStatus = await new Promise((resolve, reject) => {
    const pwChild =
      process.platform === 'win32'
        ? spawn('cmd.exe', ['/c', pwBin, ...pwArgs], {
            cwd: frontendRoot,
            stdio: 'inherit',
            windowsHide: true,
            env: pwEnv,
          })
        : spawn(pwBin, pwArgs, {
            cwd: frontendRoot,
            stdio: 'inherit',
            env: pwEnv,
          });
    pwChild.on('error', reject);
    pwChild.on('close', (code) => resolve(code ?? 1));
  });

  if (pwStatus !== 0) {
    for (const c of children) {
      if (fs.existsSync(c.logFile)) {
        console.error(
          `--- ${c.name}.log tail ---\n${fs.readFileSync(c.logFile, 'utf8').slice(-1500)}`,
        );
      }
    }
    process.exitCode = pwStatus;
  } else {
    console.log('[e2e] PASS all live backend Playwright E2E, a11y, responsive & screenshot checks');
  }
} finally {
  fs.unwatchFile(ageMarker);
  for (const { child, fd } of children.reverse()) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    try {
      fs.closeSync(fd);
    } catch {
      // ignore
    }
  }
  await delay(500);
  if (mailServer) {
    await new Promise((r) => mailServer.close(r));
  }
  if (redisStarted) {
    spawnSync('docker', ['rm', '-f', redisContainer], { windowsHide: true, stdio: 'ignore' });
  }
  if (pgStarted) {
    spawnSync(exe('pg_ctl'), ['-D', pgData, '-m', 'fast', 'stop'], {
      windowsHide: true,
      stdio: 'ignore',
    });
  }
  try {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  } catch {
    // ignore Windows file lock
  }
}
