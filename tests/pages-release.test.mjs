import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (value) => JSON.stringify(value) + '\n';
const run = (...args) =>
  promisify(execFile)(process.execPath, ['scripts/cny-pages-release.mjs', ...args]);
const runWithEnv = (env, ...args) =>
  promisify(execFile)(
    process.execPath,
    ['scripts/cny-pages-release.mjs', ...args],
    { env: { ...process.env, ...env } },
  );
const runRetry = (...args) =>
  promisify(execFile)(process.execPath, ['scripts/cny-pages-verify-with-retry.mjs', ...args]);
const runRetryWithEnv = (env, ...args) =>
  promisify(execFile)(
    process.execPath,
    ['scripts/cny-pages-verify-with-retry.mjs', ...args],
    { env: { ...process.env, ...env } },
  );

function release(marker) {
  const sourceSha = marker.repeat(40);
  const releaseId = marker.repeat(64);
  const fixedBase = `versions/${releaseId}/`;
  const modelSource = fixedBase + 'api/newapi/ratio_config.json';
  const prices = json({ success: true, message: '', data: {} });
  const fixed = json({ candidateId: releaseId, sourceSha });
  const manifestSha256 = sha(fixed);
  const files = {
    'index.html': '<p>Verified prices</p>',
    'app/js/site.js': 'window.site = true;',
    'api/newapi/ratio_config.json': prices,
    [modelSource]: prices,
    [fixedBase + 'manifest.json']: fixed,
    'current.json': json({
      schemaVersion: 3,
      sourceSha,
      releaseId,
      manifestSha256,
      fixedBase,
      modelSource,
      modelSourceSha256: sha(prices),
    }),
  };
  files['site-manifest.json'] = json({
    sourceSha,
    releaseId,
    manifestSha256,
    files: Object.fromEntries(
      Object.entries(files).map(([path, body]) => [
        path,
        { sha256: sha(body), bytes: Buffer.byteLength(body) },
      ]),
    ),
  });
  return {
    files,
    sourceSha,
    releaseId,
    manifestHash: sha(files['site-manifest.json']),
    pointerHash: sha(files['current.json']),
  };
}

async function waitFor(check, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await delay(20);
  }
  assert.ok(check(), 'condition was not met before the test deadline');
}

function writeFiles(root, files) {
  mkdirSync(root, { recursive: true });
  for (const [path, body] of Object.entries(files)) {
    const destination = join(root, path);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, body);
  }
}

async function serve(t, initial) {
  let files = initial;
  const server = createServer(({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    const bytes = files[path];
    response.writeHead(bytes === undefined ? 404 : 200).end(bytes);
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: 'http://127.0.0.1:' + server.address().port + '/',
    update(next) { files = next; },
  };
}

async function sealedCandidate(t, marker = 'b') {
  const dir = mkdtempSync(join(tmpdir(), 'pages-release-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const previous = release('a');
  const candidate = release(marker);
  const site = join(dir, 'site');
  writeFiles(site, candidate.files);
  writeFiles(join(dir, 'previous'), previous.files);
  const sealedPath = join(dir, 'sealed.json');
  writeFileSync(
    sealedPath,
    (await run('seal', site, join(dir, 'previous'))).stdout,
  );
  const sealed = JSON.parse(readFileSync(sealedPath));
  return { dir, previous, candidate, site, sealedPath, sealed };
}

const convergenceEnv = {
  CNY_PAGES_CONVERGENCE_BUDGET_MS: '2000',
  CNY_PAGES_CONVERGENCE_BACKOFF_MS: '5',
};

// The most polls convergence can make before its budget ends, mirroring its capped backoff.
function maxConvergencePolls(budgetMs, backoffMs) {
  let waited = 0;
  let polls = 1;
  while (waited < budgetMs) {
    waited += Math.min(backoffMs * 2 ** Math.min(polls - 1, 5), 30_000);
    polls += 1;
  }
  return polls;
}

function rootFiles(site) {
  return Object.fromEntries(
    readdirSync(site)
      .filter((path) => !['versions', 'api', 'app'].includes(path))
      .map((path) => [path, readFileSync(join(site, path), 'utf8')]),
  );
}

test('retaining the verified Pages archive retries a transient 503', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-retain-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const previous = release('a');
  const current = JSON.parse(previous.files['current.json']);
  const archivePath = current.fixedBase + 'manifest.json';
  const precedingPath = 'versions/' + 'b'.repeat(64) + '/manifest.json';
  const preceding = release('b').files[precedingPath];
  const manifest = JSON.parse(previous.files['site-manifest.json']);
  manifest.files[precedingPath] = { sha256: sha(preceding), bytes: Buffer.byteLength(preceding) };
  const files = {
    ...previous.files,
    [precedingPath]: preceding,
    'site-manifest.json': json(manifest),
  };
  let attempts = 0;
  const server = createServer(({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    if (path === precedingPath && ++attempts <= 2) {
      response.writeHead(503).end();
      return;
    }
    response.writeHead(files[path] === undefined ? 404 : 200).end(files[path]);
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const backup = join(dir, 'retain');
  await run('snapshot', origin, backup, previous.sourceSha, 'retain');
  assert.equal(attempts, 3);
  assert.equal(readFileSync(join(backup, archivePath), 'utf8'), previous.files[archivePath]);
  assert.equal(readFileSync(join(backup, precedingPath), 'utf8'), preceding);
});

test('a verified Pages backup can recover a failed publication without replacing a newer pointer', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-recovery-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const previous = release('a');
  const candidate = release('b');
  const newer = release('c');
  let served = previous.files;
  const server = createServer(({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    const bytes = served[path];
    response.writeHead(bytes === undefined ? 404 : 200).end(bytes);
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const backup = join(dir, 'backup');
  const canRestore = () =>
    run(
      'guard-restore',
      origin,
      previous.sourceSha,
      previous.manifestHash,
      previous.pointerHash,
      candidate.pointerHash,
    );
  await assert.rejects(
    run('snapshot', origin, backup, previous.sourceSha, 'backup', candidate.manifestHash),
    /Public site inventory hash/,
  );
  await run('snapshot', origin, backup, previous.sourceSha, 'backup', previous.manifestHash);
  assert.equal(
    readFileSync(join(backup, 'app/js/site.js'), 'utf8'),
    previous.files['app/js/site.js'],
  );
  await run('verify-local', backup, previous.sourceSha, previous.manifestHash);

  // A deployment can become visible after the deploy action times out; HTTP determines the result.
  await assert.rejects(run('verify', origin, candidate.sourceSha, candidate.manifestHash));
  assert.equal((await canRestore()).stdout.trim(), 'already-verified');
  served = candidate.files;
  const receipt = JSON.parse(
    (await run('verify', origin, candidate.sourceSha, candidate.manifestHash)).stdout,
  );
  assert.deepEqual(receipt, {
    sourceSha: candidate.sourceSha,
    releaseId: 'b'.repeat(64),
    siteManifestSha256: candidate.manifestHash,
    pointerSha256: candidate.pointerHash,
  });

  served = { ...candidate.files, 'app/js/site.js': 'corrupt' };
  await assert.rejects(
    run('verify', origin, candidate.sourceSha, candidate.manifestHash),
    /site.js/,
  );
  assert.equal((await canRestore()).stdout.trim(), 'restore');
  served = newer.files;
  await assert.rejects(canRestore(), /newer or unknown publication/);
  served = Object.fromEntries(
    Object.keys(previous.files).map((path) => [path, readFileSync(join(backup, path))]),
  );
  assert.equal((await canRestore()).stdout.trim(), 'already-verified');
  await run('verify', origin, previous.sourceSha, previous.manifestHash);

  writeFileSync(join(backup, 'app/js/site.js'), 'corrupt');
  await assert.rejects(
    run('verify-local', backup, previous.sourceSha, previous.manifestHash),
    /site.js/,
  );
});

function diskFiles(root, prefix = '') {
  return Object.fromEntries(
    readdirSync(join(root, prefix), { withFileTypes: true }).flatMap((entry) => {
      const path = prefix + entry.name;
      return entry.isDirectory()
        ? Object.entries(diskFiles(root, path + '/'))
        : [[path, readFileSync(join(root, path))]];
    }),
  );
}

async function publishedCandidate(t) {
  const staged = await sealedCandidate(t);
  return {
    ...staged,
    files: diskFiles(staged.site),
    previousFiles: staged.previous.files,
    verifiedManifest: join(staged.dir, 'previous', 'site-manifest.json'),
  };
}

const releaseArgs = (origin, staged, extra = []) => [
  'verify-release',
  origin,
  staged.candidate.sourceSha,
  staged.sealed.siteManifestSha256,
  '12345',
  '2',
  staged.verifiedManifest,
  staged.previous.manifestHash,
  ...extra,
];

function recordingServer(t, files) {
  const reads = [];
  let served = files;
  const server = createServer(async ({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    reads.push(path);
    const bytes = await (typeof served === 'function' ? served(path, reads) : served[path]);
    response.writeHead(bytes === undefined ? 404 : 200).end(bytes);
  });
  t.after(() => server.close());
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({
        origin: 'http://127.0.0.1:' + server.address().port + '/',
        reads,
        update(next) { served = next; },
      }),
    ),
  );
}

// A site from the retired two-phase flow, whose root pointer carried a completion receipt.
function completedLegacy(rel) {
  const pointer = JSON.parse(rel.files['current.json']);
  const receipt = json({
    schemaVersion: 1,
    sourceSha: pointer.sourceSha,
    releaseId: pointer.releaseId,
    initialSiteManifestSha256: '1'.repeat(64),
    initialPublicationReceiptSha256: '2'.repeat(64),
    initialPointerSha256: '3'.repeat(64),
    runId: '7',
    runAttempt: '1',
  });
  const files = {
    ...rel.files,
    'completion-receipt.json': receipt,
    'current.json': json({ ...pointer, complete: true, completionReceiptSha256: sha(receipt) }),
  };
  delete files['site-manifest.json'];
  files['site-manifest.json'] = json({
    ...JSON.parse(rel.files['site-manifest.json']),
    complete: true,
    completionReceiptSha256: sha(receipt),
    files: Object.fromEntries(
      Object.entries(files).map(([path, body]) => [path, { sha256: sha(body), bytes: Buffer.byteLength(body) }]),
    ),
  });
  return {
    files,
    sourceSha: rel.sourceSha,
    releaseId: rel.releaseId,
    manifestHash: sha(files['site-manifest.json']),
    pointerHash: sha(files['current.json']),
  };
}

test('the local package check covers retained history and rejects unlisted files', async (t) => {
  const staged = await sealedCandidate(t);
  const check = () =>
    run('verify-package', staged.site, staged.candidate.sourceSha, staged.sealed.siteManifestSha256);
  const listedFiles = Object.keys(JSON.parse(readFileSync(join(staged.site, 'site-manifest.json'))).files);
  assert.equal(JSON.parse((await check()).stdout).files, listedFiles.length + 1);
  const retained = `versions/${'a'.repeat(64)}/manifest.json`;
  assert.ok(listedFiles.includes(retained));
  const original = readFileSync(join(staged.site, retained));
  writeFileSync(join(staged.site, retained), 'changed');
  await assert.rejects(check(), /manifest.json (byte length|hash)/);
  writeFileSync(join(staged.site, retained), original);
  writeFileSync(join(staged.site, 'stray.txt'), 'not in the inventory');
  await assert.rejects(check(), /outside its inventory/);
});

test('sealing refuses a release that claims completion inside the site', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-seal-claim-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const candidate = release('b');
  writeFiles(join(dir, 'site'), {
    ...candidate.files,
    'current.json': json({ ...JSON.parse(candidate.files['current.json']), complete: false }),
  });
  writeFiles(join(dir, 'previous'), release('a').files);
  await assert.rejects(run('seal', join(dir, 'site'), join(dir, 'previous')), /must not claim completion/);
});

test('release read-back reads every mutable entry and new file but skips unchanged retained history', async (t) => {
  const staged = await publishedCandidate(t);
  const server = await recordingServer(t, staged.files);
  const receipt = JSON.parse((await run(...releaseArgs(server.origin, staged))).stdout);
  const inventory = Object.keys(JSON.parse(staged.files['site-manifest.json']).files);
  const unchanged = inventory.filter((path) => path.startsWith(`versions/${'a'.repeat(64)}/`));
  assert.ok(unchanged.length > 0);
  assert.deepEqual(receipt, {
    sourceSha: staged.candidate.sourceSha,
    releaseId: staged.candidate.releaseId,
    siteManifestSha256: staged.sealed.siteManifestSha256,
    pointerSha256: staged.sealed.pointerSha256,
    runId: '12345',
    runAttempt: '2',
    previousSiteManifestSha256: staged.previous.manifestHash,
    readback: {
      inventory: inventory.length,
      required: inventory.length - unchanged.length,
      read: inventory.length - unchanged.length,
      resumed: 0,
      exempt: unchanged.length,
    },
  });
  for (const path of unchanged) assert.ok(!server.reads.includes(path), path);
  for (const path of inventory.filter((entry) => !unchanged.includes(entry)))
    assert.ok(server.reads.includes(path), path);
  // Identity is read at the start and confirmed again at the end.
  assert.ok(server.reads.filter((path) => path === 'site-manifest.json').length >= 2);
});

test('a retained file whose bytes differ from the last verified release is read back', async (t) => {
  const staged = await publishedCandidate(t);
  const retained = `versions/${'a'.repeat(64)}/manifest.json`;
  const verified = JSON.parse(readFileSync(staged.verifiedManifest));
  verified.files[retained] = { sha256: '0'.repeat(64), bytes: 1 };
  writeFileSync(staged.verifiedManifest, json(verified));
  const verifiedHash = sha(readFileSync(staged.verifiedManifest));
  const args = (origin) => {
    const list = releaseArgs(origin, staged);
    list[list.length - 1] = verifiedHash;
    return list;
  };
  const server = await recordingServer(t, staged.files);
  const receipt = JSON.parse((await run(...args(server.origin))).stdout);
  assert.ok(server.reads.includes(retained));
  assert.equal(receipt.readback.exempt, receipt.readback.inventory - receipt.readback.required);
  server.update({ ...staged.files, [retained]: 'changed on the public site' });
  await assert.rejects(run(...args(server.origin)), /manifest.json (byte length|hash)/);
});

test('release verification rejects reads that span two deployments', async (t) => {
  const staged = await publishedCandidate(t);
  const newer = release('c').files;
  let manifestReads = 0;
  const server = await recordingServer(t, (path) => {
    if (path === 'site-manifest.json' && ++manifestReads >= 3) return newer[path];
    return staged.files[path];
  });
  await assert.rejects(run(...releaseArgs(server.origin, staged)), /Site inventory changed during verification/);
});

test('release verification needs the exact last verified inventory and no completion claim', async (t) => {
  const staged = await publishedCandidate(t);
  const server = await recordingServer(t, staged.files);
  const wrong = releaseArgs(server.origin, staged);
  wrong[wrong.length - 1] = 'f'.repeat(64);
  await assert.rejects(run(...wrong), /Last verified site inventory hash/);
  const claimed = completedLegacy(release('b'));
  server.update(claimed.files);
  const list = releaseArgs(server.origin, staged);
  list[3] = claimed.manifestHash;
  await assert.rejects(run(...list), /must not claim completion/);
});

test('a resumed read-back only fetches files no earlier attempt verified for this deployment', async (t) => {
  const staged = await publishedCandidate(t);
  const inventory = Object.keys(JSON.parse(staged.files['site-manifest.json']).files);
  const mutable = inventory.filter((path) => !path.startsWith('versions/'));
  const [done, stale] = [mutable.slice(0, 2), mutable.slice(2, 3)];
  const progress = join(staged.dir, 'progress.ndjson');
  const entry = (path, siteManifestSha256) =>
    JSON.stringify({ siteManifestSha256, pointerSha256: staged.sealed.pointerSha256, path }) + '\n';
  writeFileSync(
    progress,
    done.map((path) => entry(path, staged.sealed.siteManifestSha256)).join('') +
      stale.map((path) => entry(path, 'f'.repeat(64))).join('') +
      'not json\n',
  );
  const server = await recordingServer(t, staged.files);
  const receipt = JSON.parse((await run(...releaseArgs(server.origin, staged, [progress]))).stdout);
  assert.equal(receipt.readback.resumed, done.length);
  assert.equal(receipt.readback.read, receipt.readback.required - done.length);
  for (const path of done.filter((path) => !['current.json', 'api/newapi/ratio_config.json'].includes(path)))
    assert.ok(!server.reads.includes(path), path);
  for (const path of stale) assert.ok(server.reads.includes(path), path);
  const recorded = readFileSync(progress, 'utf8').split('\n').filter((line) => line.startsWith('{'));
  assert.equal(
    new Set(
      recorded
        .map((line) => JSON.parse(line))
        .filter((line) => line.siteManifestSha256 === staged.sealed.siteManifestSha256)
        .map((line) => line.path),
    ).size,
    receipt.readback.required,
  );
});

test('the retry wrapper resumes a release read-back after a failed attempt', async (t) => {
  const staged = await publishedCandidate(t);
  const dir = mkdtempSync(join(tmpdir(), 'pages-retry-resume-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const progress = join(dir, 'progress.ndjson');
  let failed = false;
  const server = await recordingServer(t, async (path) => {
    if (path === 'app/js/site.js' && !failed) {
      failed = true;
      // Fail only after the first attempt has recorded a verified file, so there is something to resume.
      while (!existsSync(progress) || readFileSync(progress, 'utf8').trim() === '')
        await new Promise((resolve) => setTimeout(resolve, 10));
      return 'corrupt once';
    }
    return staged.files[path];
  });
  const result = await runRetry(
    ...releaseArgs(server.origin, staged),
    '--attempts=2',
    '--sleep-ms=0',
    '--log=' + dir,
  );
  const receipt = JSON.parse(result.stdout);
  assert.ok(receipt.readback.resumed > 0, JSON.stringify(receipt.readback));
  assert.ok(receipt.readback.read < receipt.readback.required);
  assert.equal(server.reads.filter((path) => path === 'app/js/site.js').length, 2);
  assert.equal(JSON.parse(readFileSync(join(dir, 'outcome.json'))).result, 'verified');
});

test('the retry wrapper reports a deadline instead of starting an attempt it cannot finish', async (t) => {
  const staged = await publishedCandidate(t);
  const server = await recordingServer(t, staged.files);
  const dir = mkdtempSync(join(tmpdir(), 'pages-retry-deadline-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await assert.rejects(
    runRetry(...releaseArgs(server.origin, staged), `--deadline=${Date.now() + 1000}`, '--log=' + dir),
    /deadline reached after 0 attempts/,
  );
  assert.equal(server.reads.length, 0);
  assert.equal(JSON.parse(readFileSync(join(dir, 'outcome.json'))).result, 'timeout');

  const slow = createServer(() => {});
  t.after(() => {
    slow.closeAllConnections();
    slow.close();
  });
  await new Promise((resolve) => slow.listen(0, '127.0.0.1', resolve));
  const slowLog = join(dir, 'slow');
  const started = Date.now();
  await assert.rejects(
    runRetry(
      ...releaseArgs('http://127.0.0.1:' + slow.address().port + '/', staged),
      `--deadline=${Date.now() + 6000}`,
      '--kill-grace-ms=500',
      '--sleep-ms=0',
      '--log=' + slowLog,
    ),
    /deadline reached/,
  );
  assert.ok(Date.now() - started < 9000, 'the deadline bounds the attempt');
  assert.equal(JSON.parse(readFileSync(join(slowLog, 'outcome.json'))).result, 'timeout');
});

test('legacy completion states remain readable as predecessors and are not carried forward', async (t) => {
  const legacy = completedLegacy(release('a'));
  const server = await serve(t, legacy.files);
  const receipt = JSON.parse((await run('verify', server.origin, legacy.sourceSha, legacy.manifestHash)).stdout);
  assert.equal(receipt.complete, true);
  assert.equal(receipt.completionReceipt.runId, '7');
  const dir = mkdtempSync(join(tmpdir(), 'pages-legacy-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await run('snapshot', server.origin, join(dir, 'prior'), legacy.sourceSha, 'backup', legacy.manifestHash);
  await run('verify-local', join(dir, 'prior'), legacy.sourceSha, legacy.manifestHash);
  const candidate = release('b');
  writeFiles(join(dir, 'site'), candidate.files);
  const sealed = JSON.parse((await run('seal', join(dir, 'site'), join(dir, 'prior'))).stdout);
  assert.equal(sealed.previousPointerSha256, legacy.pointerHash);
  assert.ok(!existsSync(join(dir, 'site', 'completion-receipt.json')));
  const pointer = JSON.parse(readFileSync(join(dir, 'site', 'current.json')));
  assert.equal(pointer.complete, undefined);
  assert.equal(pointer.completionReceiptSha256, undefined);

  const incomplete = release('c');
  const falsePointer = { ...incomplete.files };
  falsePointer['current.json'] = json({ ...JSON.parse(falsePointer['current.json']), complete: false });
  delete falsePointer['site-manifest.json'];
  falsePointer['site-manifest.json'] = json({
    ...JSON.parse(incomplete.files['site-manifest.json']),
    complete: false,
    files: Object.fromEntries(
      Object.entries(falsePointer).map(([path, body]) => [path, { sha256: sha(body), bytes: Buffer.byteLength(body) }]),
    ),
  });
  server.update(falsePointer);
  const ordinary = JSON.parse(
    (await run('verify', server.origin, incomplete.sourceSha, sha(falsePointer['site-manifest.json']))).stdout,
  );
  assert.equal(ordinary.complete, false);
});

test('deployment convergence waits for the last verified release before release verification', async (t) => {
  const staged = await publishedCandidate(t);
  let manifestReads = 0;
  const server = await recordingServer(t, (path) => {
    if (path === 'site-manifest.json') manifestReads += 1;
    return (manifestReads < 2 ? staged.previousFiles : staged.files)[path];
  });
  const result = await runWithEnv(convergenceEnv, ...releaseArgs(server.origin, staged));
  assert.equal(JSON.parse(result.stdout).siteManifestSha256, staged.sealed.siteManifestSha256);
  assert.ok(manifestReads >= 2);
});

test('deployment convergence exhausts its budget without reading a full stale inventory', async (t) => {
  const staged = await publishedCandidate(t);
  const server = await recordingServer(t, staged.previousFiles);
  const budgetMs = 1500;
  await assert.rejects(
    runWithEnv(
      { ...convergenceEnv, CNY_PAGES_CONVERGENCE_BUDGET_MS: String(budgetMs) },
      ...releaseArgs(server.origin, staged),
    ),
    /convergence budget exhausted/,
  );
  // It kept polling only the head, and never more often than its backoff allows.
  const manifestReads = server.reads.filter((path) => path === 'site-manifest.json').length;
  const ceiling = maxConvergencePolls(budgetMs, Number(convergenceEnv.CNY_PAGES_CONVERGENCE_BACKOFF_MS));
  assert.ok(manifestReads >= 2 && manifestReads <= ceiling, `${manifestReads} reads, ceiling ${ceiling}`);
  assert.equal(server.reads.filter((path) => path === 'app/js/site.js').length, 0);
});

test('deployment convergence rejects mixed, unknown and corrupt deployments immediately', async (t) => {
  const staged = await publishedCandidate(t);
  const inventory = JSON.parse(staged.files['site-manifest.json']);
  for (const [name, files, expected] of [
    ['mixed', { ...staged.files, 'current.json': staged.previousFiles['current.json'] }, /current.json (hash|byte length)/],
    ['unknown', {
      ...staged.files,
      'site-manifest.json': json({
        ...inventory,
        files: { ...inventory.files, 'app/js/site.js': { sha256: '0'.repeat(64), bytes: 1 } },
      }),
    }, /Public site inventory hash/],
    ['corrupt', { ...staged.files, 'site-manifest.json': '{broken' }, /Unexpected token|JSON/],
  ]) {
    const server = await recordingServer(t, files);
    await assert.rejects(runWithEnv(convergenceEnv, ...releaseArgs(server.origin, staged)), expected, name);
  }
});

test('deployment convergence rejects persistent HTTP 200 bodies containing retry status text', async (t) => {
  const staged = await publishedCandidate(t);
  for (const body of ['HTTP 429 Too Many Requests', 'HTTP 503 Service Unavailable']) {
    const server = await recordingServer(t, () => body);
    await assert.rejects(
      runWithEnv(
        { ...convergenceEnv, CNY_PAGES_CONVERGENCE_BUDGET_MS: '1000' },
        ...releaseArgs(server.origin, staged),
      ),
      (error) => {
        assert.match(error.message, /Unexpected token|JSON/);
        assert.doesNotMatch(error.message, /convergence budget exhausted/);
        return true;
      },
      body,
    );
    assert.equal(server.reads.length, 1, body);
  }
});

test('deployment convergence rejects an initial corrupt HTTP 200 response even if it later improves', async (t) => {
  const staged = await publishedCandidate(t);
  let manifestReads = 0;
  const server = await recordingServer(t, (path) => {
    if (path === 'site-manifest.json' && ++manifestReads === 1) return 'HTTP 503 Service Unavailable';
    return staged.files[path];
  });
  await assert.rejects(
    runWithEnv(convergenceEnv, ...releaseArgs(server.origin, staged)),
    /Unexpected token|JSON/,
  );
  assert.equal(manifestReads, 1);
  assert.equal(server.reads.filter((path) => path === 'app/js/site.js').length, 0);
});

test('deployment convergence applies the same bounded waiting to recovery', async (t) => {
  const staged = await publishedCandidate(t);
  let manifestReads = 0;
  const server = await recordingServer(t, (path) => {
    if (path === 'site-manifest.json') manifestReads += 1;
    return (manifestReads < 2 ? staged.files : staged.previousFiles)[path];
  });
  const result = await runWithEnv(
    convergenceEnv,
    'verify',
    server.origin,
    staged.previous.sourceSha,
    staged.previous.manifestHash,
    staged.sealed.siteManifestSha256,
  );
  assert.equal(JSON.parse(result.stdout).siteManifestSha256, staged.previous.manifestHash);
});

test('deployment convergence handles transient statuses within the same total budget', async (t) => {
  const staged = await publishedCandidate(t);
  let manifestReads = 0;
  let served = staged.previousFiles;
  const server = createServer(({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    if (path === 'site-manifest.json') {
      manifestReads += 1;
      if (manifestReads <= 2) {
        response.writeHead(manifestReads === 1 ? 429 : 503, { 'Retry-After': '0' }).end();
        return;
      }
      served = staged.files;
    }
    response.writeHead(served[path] === undefined ? 404 : 200).end(served[path]);
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  // Two throttles back off 1s then 2s; the shared budget leaves room for both.
  const result = await runWithEnv(
    { ...convergenceEnv, CNY_PAGES_CONVERGENCE_BUDGET_MS: '6000' },
    ...releaseArgs(`http://127.0.0.1:${server.address().port}/`, staged),
  );
  assert.equal(JSON.parse(result.stdout).siteManifestSha256, staged.sealed.siteManifestSha256);
  assert.ok(manifestReads >= 3);
});

test('deployment convergence bounds persistent 429 responses by the total budget', async (t) => {
  const staged = await publishedCandidate(t);
  let requests = 0;
  const server = createServer((request, response) => {
    requests += 1;
    response.writeHead(429, { 'Retry-After': '0' }).end();
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  // 1.5s leaves a loaded CI runner time to send the first read. However late the process runs,
  // every throttled read pauses all reads for at least 500ms, which bounds the requests.
  const budgetMs = 1500;
  const minimumPauseMs = 500;
  await assert.rejects(
    runWithEnv(
      { ...convergenceEnv, CNY_PAGES_CONVERGENCE_BUDGET_MS: String(budgetMs) },
      ...releaseArgs(`http://127.0.0.1:${server.address().port}/`, staged),
    ),
    /budget exhausted/,
  );
  assert.ok(requests >= 1, 'at least one read reaches the server');
  assert.ok(requests <= 1 + budgetMs / minimumPauseMs, `requests=${requests}`);
});

test('verification retry records slow timeouts and passes the same valid inventory with a sufficient budget', async (t) => {
  const candidate = release('b');
  const serve = (delayMs) =>
    createServer(({ url }, response) => {
      const path = new URL(url, 'http://localhost').pathname.slice(1);
      const body = candidate.files[path];
      setTimeout(() => response.writeHead(body === undefined ? 404 : 200).end(body), delayMs);
    });
  // Every slow read takes 1.5s, so a 1s attempt always times out however fast the runner is.
  const slow = serve(1500);
  const prompt = serve(0);
  t.after(() => {
    slow.closeAllConnections();
    slow.close();
    prompt.close();
  });
  await Promise.all([slow, prompt].map((server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))));
  const origin = (server) => 'http://127.0.0.1:' + server.address().port + '/';
  const dir = mkdtempSync(join(tmpdir(), 'pages-retry-slow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await assert.rejects(
    runRetry(
      'verify', origin(slow), candidate.sourceSha, candidate.manifestHash,
      '--attempts=2', '--attempt-timeout-ms=1000', '--sleep-ms=0', '--log=' + join(dir, 'slow'),
    ),
    /Verification failed after 2 attempts/,
  );
  const attempts = readFileSync(join(dir, 'slow', 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(attempts.length, 2);
  for (const [index, attempt] of attempts.entries()) {
    assert.equal(attempt.attempt, index + 1);
    assert.equal(attempt.exitCode, null);
    assert.equal(attempt.signal, 'SIGTERM');
    assert.equal(attempt.timedOut, true);
    assert.ok(attempt.durationMs >= 900);
    assert.ok(attempt.progress);
    assert.ok(attempt.lastDiagnostic);
    assert.ok(readFileSync(join(dir, 'slow', `attempt-${index + 1}.stderr.log`), 'utf8').length > 0);
  }
  // The same inventory verifies once the origin answers within the attempt.
  const direct = await run('verify', origin(prompt), candidate.sourceSha, candidate.manifestHash);
  assert.equal(JSON.parse(direct.stdout).siteManifestSha256, candidate.manifestHash);
  const verified = await runRetry(
    'verify', origin(prompt), candidate.sourceSha, candidate.manifestHash,
    '--attempts=1', '--attempt-timeout-ms=10000', '--sleep-ms=0', '--log=' + join(dir, 'valid'),
  );
  assert.equal(JSON.parse(verified.stdout).siteManifestSha256, candidate.manifestHash);
});

test('verification retry recovers from CDN inconsistency but exhausts on a real hash mismatch', async (t) => {
  const candidate = release('b');
  const previous = release('a');
  let currentReads = 0;
  let corrupt = false;
  const server = createServer(({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    let body = candidate.files[path];
    if (path === 'current.json' && ++currentReads === 1) body = previous.files[path];
    if (path === 'app/js/site.js' && corrupt) body = 'corrupt';
    response.writeHead(body === undefined ? 404 : 200).end(body);
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const dir = mkdtempSync(join(tmpdir(), 'pages-retry-mismatch-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const recovered = await runRetry(
    'verify', origin, candidate.sourceSha, candidate.manifestHash,
    '--attempts=2', '--attempt-timeout-ms=2000', '--sleep-ms=0', '--log=' + join(dir, 'recovered'),
  );
  assert.equal(JSON.parse(recovered.stdout).siteManifestSha256, candidate.manifestHash);
  const recoveryAttempts = readFileSync(join(dir, 'recovered', 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(recoveryAttempts.map((attempt) => attempt.exitCode), [1, 0]);
  assert.match(recoveryAttempts[0].lastDiagnostic, /current.json|preceding deployment/);
  corrupt = true;
  await assert.rejects(
    runRetry(
      'verify', origin, candidate.sourceSha, candidate.manifestHash,
      '--attempts=2', '--attempt-timeout-ms=2000', '--sleep-ms=0', '--log=' + join(dir, 'corrupt'),
    ),
    /Verification failed after 2 attempts/,
  );
  const corruptAttempts = readFileSync(join(dir, 'corrupt', 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(corruptAttempts.map((attempt) => attempt.exitCode), [1, 1]);
  assert.match(corruptAttempts.at(-1).lastDiagnostic, /site.js/);
  assert.equal(corruptAttempts.at(-1).timedOut, false);
});

test('remote verification retries HTTP 429 and still verifies the exact bytes', async (t) => {
  const candidate = release('b');
  let attempts = 0;
  const server = createServer(({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    if (path === 'app/js/site.js' && ++attempts < 3) {
      response.writeHead(429, { 'Retry-After': '0' }).end();
      return;
    }
    response.writeHead(candidate.files[path] === undefined ? 404 : 200).end(candidate.files[path]);
  });
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const result = await run('verify', origin, candidate.sourceSha, candidate.manifestHash);
  assert.equal(JSON.parse(result.stdout).siteManifestSha256, candidate.manifestHash);
  assert.equal(attempts, 3);
});

test('response-body disconnects and read timeouts retain the failing path', async (t) => {
  for (const mode of ['disconnect', 'timeout']) {
    const server = createServer((request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '200' });
      response.write('{');
      if (mode === 'disconnect') setTimeout(() => response.destroy(), 20);
    });
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port + '/';
    const dir = mkdtempSync(join(tmpdir(), 'pages-body-' + mode + '-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    await assert.rejects(
      runRetryWithEnv(
        { CNY_PAGES_REQUEST_TIMEOUT_MS: '100' },
        'verify', origin, 'b'.repeat(40), 'a'.repeat(64),
        '--attempts=1', '--attempt-timeout-ms=2000', '--sleep-ms=0', '--log=' + dir,
      ),
      /Verification failed after 1 attempts/,
    );
    const [attempt] = readFileSync(join(dir, 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.match(attempt.lastDiagnostic, /site-manifest\.json/);
    assert.match(attempt.lastDiagnostic, mode === 'timeout' ? /timeout/i : /terminated|aborted/i);
  }
});

test('wrapper cancellation persists running diagnostics and reaps an unresponsive child', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-wrapper-sigterm-'));
  const ignore = join(dir, 'ignore-sigterm.cjs');
  writeFileSync(
    ignore,
    "if (process.argv[1]?.endsWith('cny-pages-release.mjs')) process.on('SIGTERM', () => {});\n",
  );
  const candidate = release('b');
  let announceRequest;
  const requested = new Promise((resolve) => { announceRequest = resolve; });
  // Only the site script hangs: the identity reads and the other listed files answer, so the child
  // is still reading, with progress recorded, when the wrapper is cancelled.
  const hanging = 'app/js/site.js';
  const server = createServer(({ url }, response) => {
    announceRequest();
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    const body = candidate.files[path];
    if (path !== hanging) response.writeHead(body === undefined ? 404 : 200).end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const log = join(dir, 'diagnostics');
  const wrapper = spawn(
    process.execPath,
    [
      'scripts/cny-pages-verify-with-retry.mjs', 'verify',
      'http://127.0.0.1:' + server.address().port + '/', candidate.sourceSha, candidate.manifestHash,
      '--attempts=2', '--attempt-timeout-ms=10000', '--kill-grace-ms=50', '--log=' + log,
    ],
    {
      env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${ignore}`.trim() },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let children = [];
  t.after(() => {
    if (wrapper.exitCode === null && wrapper.signalCode === null) wrapper.kill('SIGKILL');
    for (const pid of children) {
      try { process.kill(Number(pid), 'SIGKILL'); } catch {}
    }
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await requested;
  children = execFileSync('pgrep', ['-P', String(wrapper.pid)], { encoding: 'utf8' }).trim().split('\n');
  assert.equal(children.length, 1);
  await waitFor(() => {
    if (!existsSync(join(log, 'attempt-1.json')) || !existsSync(join(log, 'attempt-1.stderr.log')))
      return false;
    const current = JSON.parse(readFileSync(join(log, 'attempt-1.json'), 'utf8'));
    return current.status === 'running' && current.progress.completed > 0;
  }, 4000);
  const running = JSON.parse(readFileSync(join(log, 'attempt-1.json'), 'utf8'));
  assert.equal(running.status, 'running');
  assert.ok(running.progress.completed > 0);
  assert.equal(running.childPid, Number(children[0]));
  wrapper.kill('SIGTERM');
  const [exitCode, signal] = await Promise.race([
    new Promise((resolve) => wrapper.on('close', (...args) => resolve(args))),
    delay(5000).then(() => { throw new Error('wrapper did not exit after SIGTERM'); }),
  ]);
  assert.equal(exitCode, null);
  assert.equal(signal, 'SIGTERM');
  await delay(100);
  for (const pid of children)
    assert.throws(() => process.kill(Number(pid), 0), { code: 'ESRCH' });
  const attempts = readFileSync(join(log, 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].interruptedBy, 'SIGTERM');
  assert.equal(attempts[0].signal, 'SIGKILL');
  assert.equal(attempts[0].escalated, true);
  assert.equal(attempts[0].status, 'finished');
  assert.match(attempts[0].lastDiagnostic, /SIGTERM/);
  assert.ok(existsSync(join(log, 'attempt-1.stdout.log')));
  assert.ok(existsSync(join(log, 'attempt-1.stderr.log')));
});

test('convergence cancellation reaps a waiting child promptly', async (t) => {
  const staged = await publishedCandidate(t);
  const dir = mkdtempSync(join(tmpdir(), 'pages-convergence-sigterm-'));
  let manifestReads = 0;
  let announceWait;
  const waiting = new Promise((resolve) => { announceWait = resolve; });
  const server = createServer(({ url }, response) => {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    if (path === 'site-manifest.json' && ++manifestReads === 2) announceWait();
    response.writeHead(staged.previousFiles[path] === undefined ? 404 : 200).end(staged.previousFiles[path]);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const log = join(dir, 'diagnostics');
  const wrapper = spawn(
    process.execPath,
    [
      'scripts/cny-pages-verify-with-retry.mjs',
      ...releaseArgs(`http://127.0.0.1:${server.address().port}/`, staged),
      '--attempts=2', '--attempt-timeout-ms=10000',
      '--kill-grace-ms=500', '--log=' + log,
    ],
    {
      env: {
        ...process.env,
        CNY_PAGES_CONVERGENCE_BUDGET_MS: '60000',
        CNY_PAGES_CONVERGENCE_BACKOFF_MS: '5000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let children = [];
  t.after(() => {
    if (wrapper.exitCode === null && wrapper.signalCode === null) wrapper.kill('SIGKILL');
    for (const pid of children) {
      try { process.kill(Number(pid), 'SIGKILL'); } catch {}
    }
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await waiting;
  children = execFileSync('pgrep', ['-P', String(wrapper.pid)], { encoding: 'utf8' }).trim().split('\n');
  assert.equal(children.length, 1);
  wrapper.kill('SIGTERM');
  const [exitCode, signal] = await Promise.race([
    new Promise((resolve) => wrapper.on('close', (...args) => resolve(args))),
    delay(3000).then(() => { throw new Error('convergence wrapper did not exit after SIGTERM'); }),
  ]);
  assert.equal(exitCode, null);
  assert.equal(signal, 'SIGTERM');
  await delay(100);
  for (const pid of children)
    assert.throws(() => process.kill(Number(pid), 0), { code: 'ESRCH' });
  const attempts = readFileSync(join(log, 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].interruptedBy, 'SIGTERM');
  assert.equal(attempts[0].escalated, false);
  assert.equal(attempts[0].status, 'finished');
});

test('a late read error cannot replace the attempt timeout in saved diagnostics', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-late-read-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const lateRead = join(dir, 'late-read.cjs');
  writeFileSync(
    lateRead,
    `if (process.argv[1]?.endsWith('cny-pages-release.mjs')) {
      globalThis.fetch = () => new Promise((resolve, reject) => {
        const keepAlive = setInterval(() => {}, 1000);
        process.once('SIGTERM', () => {
          clearInterval(keepAlive);
          reject(new Error('The operation was aborted due to timeout'));
        });
      });
    }`,
  );
  await assert.rejects(
    runRetryWithEnv(
      { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${lateRead}`.trim() },
      'verify', 'http://127.0.0.1/', 'b'.repeat(40), 'b'.repeat(64),
      '--attempts=1', '--attempt-timeout-ms=1000', '--log=' + dir,
    ),
    /Verification failed after 1 attempts/,
  );
  const stderr = readFileSync(join(dir, 'attempt-1.stderr.log'), 'utf8');
  assert.match(stderr, /exceeded 1000ms[\s\S]*site-manifest\.json.*aborted due to timeout/);
  const attempt = JSON.parse(readFileSync(join(dir, 'attempts.ndjson'), 'utf8'));
  assert.equal(attempt.timedOut, true);
  assert.equal(attempt.escalated, false);
  assert.match(attempt.lastDiagnostic, /exceeded 1000ms/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'attempt-1.json'), 'utf8')), attempt);
});

test('attempt timeouts escalate after a bounded grace period and retain every retry', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-timeout-escalation-'));
  const ignore = join(dir, 'ignore-sigterm.cjs');
  writeFileSync(
    ignore,
    // The child stays alive past its own read budget, so only the wrapper's escalation can end it.
    "if (process.argv[1]?.endsWith('cny-pages-release.mjs')) {\n" +
      "  for (const event of ['SIGTERM', 'uncaughtException', 'unhandledRejection']) process.on(event, () => {});\n" +
      '  setInterval(() => {}, 1000);\n' +
      '}\n',
  );
  const server = createServer((request, response) => {
    setTimeout(() => {
      if (!response.destroyed) response.writeHead(200).end('{}');
    }, 5000);
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await assert.rejects(
    runRetryWithEnv(
      { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${ignore}`.trim() },
      'verify', 'http://127.0.0.1:' + server.address().port + '/', 'b'.repeat(40), 'b'.repeat(64),
      // 1s lets a loaded runner start the child and install its SIGTERM handler before the
      // timeout; the server still answers far later, so every attempt times out.
      '--attempts=2', '--attempt-timeout-ms=1000', '--kill-grace-ms=50', '--sleep-ms=0', '--log=' + dir,
    ),
    /Verification failed after 2 attempts/,
  );
  const attempts = readFileSync(join(dir, 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(attempts.length, 2);
  for (const attempt of attempts) {
    assert.equal(attempt.timedOut, true);
    assert.equal(attempt.signal, 'SIGKILL');
    assert.equal(attempt.escalated, true);
    assert.match(attempt.lastDiagnostic, /exceeded 1000ms.*SIGTERM.*SIGKILL/);
    assert.throws(() => process.kill(attempt.childPid, 0), { code: 'ESRCH' });
  }
});

test('retry backoff exits promptly on SIGTERM and SIGINT without another attempt', async (t) => {
  for (const signal of ['SIGTERM', 'SIGINT']) {
    const dir = mkdtempSync(join(tmpdir(), 'pages-backoff-' + signal.toLowerCase() + '-'));
    const server = createServer((request, response) => response.writeHead(404).end('missing'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const wrapper = spawn(
      process.execPath,
      [
        'scripts/cny-pages-verify-with-retry.mjs', 'verify',
        'http://127.0.0.1:' + server.address().port + '/', 'b'.repeat(40), 'a'.repeat(64),
        '--attempts=2', '--attempt-timeout-ms=2000', '--sleep-ms=2000', '--log=' + dir,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    t.after(() => {
      if (wrapper.exitCode === null && wrapper.signalCode === null) wrapper.kill('SIGKILL');
      server.closeAllConnections();
      server.close();
      rmSync(dir, { recursive: true, force: true });
    });
    let stderr = '';
    let announceFinished;
    const firstFinished = new Promise((resolve) => { announceFinished = resolve; });
    wrapper.stderr.on('data', (bytes) => {
      stderr += bytes;
      if (stderr.includes('"status":"finished"')) announceFinished();
    });
    const closed = new Promise((resolve) => {
      wrapper.on('close', (exitCode, exitSignal) =>
        resolve({ exitCode, exitSignal, closedAt: Date.now() }),
      );
    });
    await firstFinished;
    await delay(50);
    const signalledAt = Date.now();
    wrapper.kill(signal);
    await delay(500);
    const aliveAfter500ms = wrapper.exitCode === null && wrapper.signalCode === null;
    const result = await closed;
    const exitAfterSignalMs = result.closedAt - signalledAt;
    const attempts = readFileSync(join(dir, 'attempts.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(result.exitCode, null);
    assert.equal(result.exitSignal, signal);
    assert.equal(aliveAfter500ms, false);
    assert.ok(exitAfterSignalMs < 1000, `wrapper waited ${exitAfterSignalMs}ms after ${signal}`);
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].exitCode, 1);
    assert.ok(existsSync(join(dir, 'attempt-1.json')));
    assert.ok(existsSync(join(dir, 'attempt-1.stdout.log')));
    assert.ok(existsSync(join(dir, 'attempt-1.stderr.log')));
  }
});

test('the publication workflow deploys once and keeps retry budgets inside its deadline', () => {
  const workflow = readFileSync('.github/workflows/naoshengyun-pages.yml', 'utf8');
  const retry = readFileSync('scripts/cny-pages-verify-with-retry.mjs', 'utf8');
  assert.match(retry, /DEFAULT_ATTEMPTS = 3/);
  assert.match(retry, /DEFAULT_SLEEP_MS = 5000/);
  assert.match(retry, /DEFAULT_KILL_GRACE_MS = 5000/);
  const job = (name) => workflow.split('\n  ' + name + ':\n')[1].split(/\n  [a-z][a-z0-9-]*:\n/)[0];
  const jobs = [...workflow.split('\njobs:\n')[1].matchAll(/(?:^|\n)  ([a-z][a-z0-9-]*):\n/g)].map((match) => match[1]);
  assert.deepEqual(jobs, ['build', 'deploy', 'verify', 'restore']);
  assert.equal((workflow.match(/actions\/deploy-pages@/g) ?? []).length, 2, 'one publication and one recovery deployment');
  // Only the backup lookup still names the last two-phase artifact, to read it as a predecessor.
  assert.doesNotMatch(workflow, /cny-pages-release\.mjs promote|candidate-verified|completion-receipt|verify-complete|guard-candidate/);
  assert.equal((workflow.match(/github-pages-promoted-/g) ?? []).length, 2);
  // The merge-to-verified deadline is ten minutes, counted from the merge or a rerun's start.
  assert.match(job('build'), /deadline="\$\(\( \(from \+ 600\) \* 1000 \)\)"/);
  assert.match(job('verify'), /verify-release "\$PAGES_ORIGIN" "\$GITHUB_SHA" "\$SITE_HASH" "\$GITHUB_RUN_ID" "\$GITHUB_RUN_ATTEMPT" "\$RUNNER_TEMP\/evidence\/verified-site-manifest\.json" "\$PREVIOUS_SITE_HASH" --deadline="\$DEADLINE"/);
  assert.match(job('deploy'), /expired=true/);
  assert.match(job('verify'), /timeout-minutes: 12/);
  assert.match(job('restore'), /timeout-minutes: 30/);
  assert.match(job('restore'), /FAILED_SITE_HASH: \$\{\{ needs\.build\.outputs\.site_hash \}\}/);
  assert.equal((workflow.match(/cny-pages-verify-with-retry\.mjs/g) ?? []).length, 2);
  assert.equal((workflow.match(/attempts\.ndjson/g) ?? []).length, 2);
  assert.equal((workflow.match(/outcome\.json/g) ?? []).length, 3);
});

test('the publication build reuses the merged PR review build instead of rerunning its tests', () => {
  const workflow = readFileSync('.github/workflows/naoshengyun-pages.yml', 'utf8');
  const build = workflow.split('\n  build:\n')[1].split('\n  deploy:\n')[0];
  assert.match(build, /node scripts\/check-reviewed-build\.mjs "\$GITHUB_REPOSITORY" "\$RUNNER_TEMP\/merged-pr\.json" "\$GITHUB_SHA"/);
  assert.doesNotMatch(build, /test:cny|playwright|check-unified-site/);
  assert.match(build, /npm ci --ignore-scripts/);
  assert.match(build, /build-reviewed-cny\.mjs "\$RUNNER_TEMP" --check-base/);
  assert.match(build, /verify-package "\$RUNNER_TEMP\/site"/);
  // The review build reuse must precede any build output.
  assert.ok(build.indexOf('check-reviewed-build.mjs') < build.indexOf('build-reviewed-cny.mjs'));
  // Without test:cny nothing else compiles the TypeScript the build scripts import from .cache.
  const entry = readFileSync('scripts/build-reviewed-cny.mjs', 'utf8');
  const compile = entry.indexOf("'tsc', '--outDir', '.cache/cny-build'");
  assert.ok(compile > 0, 'the reviewed build compiles the CNY sources itself');
  assert.ok(compile < entry.indexOf("run('scripts/"), 'compilation precedes every build script');
});

test('only verified releases become predecessors and Actions stay pinned', () => {
  const workflow = readFileSync('.github/workflows/naoshengyun-pages.yml', 'utf8');
  assert.equal((workflow.match(/-f state=success -f context=cny-pages\/verified/g) ?? []).length, 1);
  const resolver = readFileSync('scripts/resolve-verified-cny-release.sh', 'utf8');
  assert.match(workflow, /scripts\/resolve-verified-cny-release\.sh/);
  assert.deepEqual(
    [...resolver.matchAll(/\.context == "([^"]+)"/g)].map((match) => match[1]),
    ['cny-pages/verified'],
    'only verified releases can become publication predecessors',
  );
  assert.match(resolver, /\.state == "success"/);
  const allowed = new Set([
    'actions/checkout@11d5960a326750d5838078e36cf38b85af677262',
    'actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020',
    'actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02',
    'actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093',
    'actions/deploy-pages@d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e',
  ]);
  for (const match of workflow.matchAll(/(?:^|\n)\s*(?:-\s*)?uses:\s*([^\s#]+)/g)) {
    assert.ok(allowed.has(match[1]), 'Unpinned or unauthorized Action: ' + match[1]);
  }
});

function chainedPriorSite(root, count) {
  // Each fixed manifest names its predecessor's manifest hash, as unified candidates do.
  const ids = [];
  let previousManifest;
  for (let n = 1; n <= count; n++) {
    const id = n.toString(16).padStart(64, '0');
    const fixed = json({
      candidateId: id,
      sourceSha: n.toString(16).padStart(40, '0'),
      inputs: previousManifest ? { 'previous/manifest.json': previousManifest } : {},
    });
    writeFiles(root, {
      [`versions/${id}/manifest.json`]: fixed,
      [`versions/${id}/api/all.json`]: json({ release: n }),
    });
    previousManifest = sha(fixed);
    ids.push(id);
  }
  writeFiles(root, { 'current.json': json({ schemaVersion: 3, releaseId: ids.at(-1) }) });
  return ids;
}

const listed = (site) =>
  new Set(
    Object.keys(JSON.parse(readFileSync(join(site, 'site-manifest.json'))).files)
      .filter((path) => path.startsWith('versions/'))
      .map((path) => path.split('/')[1]),
  );

test('sealing keeps the new release and the six releases before it', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-retention-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const previous = join(dir, 'previous');
  const prior = chainedPriorSite(previous, 9);
  const regenerated = 'e'.repeat(64);
  const orphan = 'd'.repeat(64);
  const firstRelease = { [`versions/${regenerated}/ratio_config.json`]: json({ first: true }) };
  writeFiles(previous, { ...firstRelease, [`versions/${orphan}/manifest.json`]: json({}) });
  const candidate = release('c');
  const site = join(dir, 'site');
  writeFiles(site, { ...candidate.files, ...firstRelease });

  const sealed = JSON.parse((await run('seal', site, previous)).stdout);

  const expected = [candidate.releaseId, ...prior.slice(3).reverse()];
  assert.deepEqual(sealed.retainedReleases, expected);
  assert.deepEqual(sealed.droppedReleases, [...prior.slice(0, 3), orphan].sort());
  assert.deepEqual([...listed(site)].sort(), [...expected, regenerated].sort());
  assert.deepEqual(readdirSync(join(site, 'versions')).sort(), [...expected, regenerated].sort());
  assert.equal(sealed.siteManifestSha256, sha(readFileSync(join(site, 'site-manifest.json'))));
});

test('rebuilding the published release still keeps its six predecessors', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-retention-rebuild-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const previous = join(dir, 'previous');
  const prior = chainedPriorSite(previous, 9);
  const current = prior.at(-1);
  const candidate = release('c');
  const site = join(dir, 'site');
  writeFiles(site, candidate.files);
  const pointer = JSON.parse(candidate.files['current.json']);
  writeFiles(site, { 'current.json': json({ ...pointer, releaseId: current }) });

  const sealed = JSON.parse((await run('seal', site, previous)).stdout);

  assert.deepEqual(sealed.retainedReleases, prior.slice(2).reverse());
  assert.deepEqual(sealed.droppedReleases, prior.slice(0, 2));
});
