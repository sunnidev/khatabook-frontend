#!/usr/bin/env node
/**
 * OpenAPI contract sync & verification for KhataFlow frontend.
 *
 * Modes:
 *   --generate : Sync snapshot from ../backend/docs/openapi.json (when available),
 *                verify expected SHA-256 provenance, and regenerate src/lib/api/schema.d.ts.
 *   --check    : Verify snapshot provenance digest, verify parity with ../backend/docs/openapi.json
 *                (when present in the multi-repo workspace), and verify src/lib/api/schema.d.ts
 *                matches fresh openapi-typescript generation byte-for-byte.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const backendSpec = path.resolve(root, '..', 'backend', 'docs', 'openapi.json');
const snapshotPath = path.join(root, 'contracts', 'openapi.snapshot.json');
const provenancePath = path.join(root, 'contracts', 'PROVENANCE.json');
const schemaOutPath = path.join(root, 'src', 'lib', 'api', 'schema.d.ts');

const EXPECTED_SHA256 = '05DDE10FBF95360F20289C36B67DDE497DD5C302CCD4AABFFDB81D0E50D49EB9';
const EXPECTED_OPERATIONS = 106;
const EXPECTED_PATHS = 85;

function sha256(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').toUpperCase();
}

function inspectSpec(filePath) {
  const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const paths = Object.keys(doc.paths ?? {});
  let operations = 0;
  for (const methods of Object.values(doc.paths ?? {})) {
    for (const m of Object.keys(methods ?? {})) {
      if (['get', 'post', 'put', 'patch', 'delete'].includes(m)) operations++;
    }
  }
  return { openapi: doc.openapi, pathCount: paths.length, operationCount: operations };
}

function generateTypes(sourceSpecPath, outPath) {
  const bin = path.join(
    root,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'openapi-typescript.cmd' : 'openapi-typescript',
  );
  const res =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/c', bin, sourceSpecPath, '-o', outPath], {
          cwd: root,
          encoding: 'utf8',
          windowsHide: true,
        })
      : spawnSync(bin, [sourceSpecPath, '-o', outPath], {
          cwd: root,
          encoding: 'utf8',
        });
  if (res.status !== 0) {
    console.error(res.stdout);
    console.error(res.stderr);
    throw new Error(`openapi-typescript failed with exit code ${res.status}`);
  }
}

const mode = process.argv.includes('--generate')
  ? 'generate'
  : process.argv.includes('--check')
    ? 'check'
    : 'check';

if (mode === 'generate') {
  fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
  fs.mkdirSync(path.dirname(schemaOutPath), { recursive: true });

  const sourcePath = fs.existsSync(backendSpec) ? backendSpec : snapshotPath;
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`No OpenAPI spec found at ${backendSpec} or ${snapshotPath}`);
  }
  const digest = sha256(sourcePath);
  if (digest !== EXPECTED_SHA256) {
    throw new Error(`OpenAPI digest mismatch: expected ${EXPECTED_SHA256}, got ${digest}`);
  }
  const stats = inspectSpec(sourcePath);
  if (stats.operationCount !== EXPECTED_OPERATIONS || stats.pathCount !== EXPECTED_PATHS) {
    throw new Error(
      `Unexpected spec counts: ${stats.operationCount} ops / ${stats.pathCount} paths`,
    );
  }
  if (sourcePath === backendSpec) {
    fs.copyFileSync(backendSpec, snapshotPath);
  }
  generateTypes(snapshotPath, schemaOutPath);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const schemaDigest = sha256(schemaOutPath);
  fs.writeFileSync(
    provenancePath,
    JSON.stringify(
      {
        source: '../backend/docs/openapi.json',
        openapiVersion: stats.openapi,
        pathCount: stats.pathCount,
        operationCount: stats.operationCount,
        contractSha256: digest,
        generatedSchemaPath: 'src/lib/api/schema.d.ts',
        generatedSchemaSha256: schemaDigest,
        generator: `openapi-typescript@${pkg.devDependencies['openapi-typescript']}`,
        pinnedAt: '2026-12-19',
      },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `PASS api:types generated (${stats.operationCount} ops / ${stats.pathCount} paths, contract=${digest}, schema=${schemaDigest})`,
  );
} else {
  if (
    !fs.existsSync(snapshotPath) ||
    !fs.existsSync(schemaOutPath) ||
    !fs.existsSync(provenancePath)
  ) {
    throw new Error(
      'Missing OpenAPI snapshot, provenance, or generated schema. Run npm run api:types.',
    );
  }
  const snapDigest = sha256(snapshotPath);
  if (snapDigest !== EXPECTED_SHA256) {
    throw new Error(`Snapshot SHA-256 mismatch: expected ${EXPECTED_SHA256}, got ${snapDigest}`);
  }
  if (fs.existsSync(backendSpec)) {
    const backendDigest = sha256(backendSpec);
    if (backendDigest !== snapDigest) {
      throw new Error(
        `Backend OpenAPI (${backendDigest}) differs from frontend snapshot (${snapDigest}).`,
      );
    }
  }
  const stats = inspectSpec(snapshotPath);
  if (stats.operationCount !== EXPECTED_OPERATIONS || stats.pathCount !== EXPECTED_PATHS) {
    throw new Error(`Spec count mismatch: ${stats.operationCount} ops / ${stats.pathCount} paths`);
  }
  const tmpOut = path.join(root, 'contracts', '.schema-check.tmp.d.ts');
  try {
    generateTypes(snapshotPath, tmpOut);
    const actual = fs.readFileSync(schemaOutPath, 'utf8').replace(/\r\n/g, '\n');
    const fresh = fs.readFileSync(tmpOut, 'utf8').replace(/\r\n/g, '\n');
    if (actual !== fresh) {
      throw new Error('src/lib/api/schema.d.ts is out of date with openapi.snapshot.json.');
    }
  } finally {
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
  }
  console.log(
    `PASS api:check verified (${stats.operationCount} ops / ${stats.pathCount} paths, contract=${snapDigest})`,
  );
}
