/** Read and verify the published Pages snapshot, retain its immutable files and check a release. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { remote, validPath } from './cny-pages-remote.mjs';

const bootstrap = {
  sourceSha: '19af68518c9bbe5551093e961f081d6c411dacf4',
  releaseId: 'a4776c8de605e06c980dd11031d5f9827cf650a8d3d490f89c655f2592417e3f',
  manifestSha256: 'e375efa1357b42fc898d5078816d00ab2e40dd9261a201dbe1be2e3b99ea2853',
  siteManifestSha256: 'defa7176f40b9bef26463d5b0ba4579d2725305eaf049406dddf6e0f1ce9fd1d',
};
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const digest = /^[0-9a-f]{64}$/;
const read = (root, path) => readFileSync(join(root, path));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const decode = (bytes) => JSON.parse(bytes);

function checked(bytes, entry, path) {
  try {
    assert.equal(bytes.length, entry?.bytes, path + ' byte length');
    assert.equal(sha(bytes), entry?.sha256, path + ' hash');
    return bytes;
  } catch (error) {
    console.error(JSON.stringify({ kind: 'cny-pages-verify-error', path, error: error.message }));
    throw error;
  }
}

// Bounded reads: a fixed number of workers, so a throttled origin is never hit with a burst.
const READ_CONCURRENCY = 8;

async function collect(paths, readPath, onRead = () => {}) {
  const entries = Object.entries(paths);
  let next = 0;
  let completed = 0;
  const worker = async () => {
    while (next < entries.length) {
      const [path, entry] = entries[next++];
      await readPath(path, entry);
      onRead(path);
      completed += 1;
      // Report the first read too, so a stalled read-back is visible before sixteen files arrive.
      if (completed === 1 || completed % 16 === 0 || completed === entries.length)
        console.error(
          JSON.stringify({
            kind: 'cny-pages-verify-progress',
            completed,
            total: entries.length,
            lastPath: path,
          }),
        );
    }
  };
  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, entries.length) }, worker));
}

function walkFiles(root, prefix = '') {
  return readdirSync(join(root, prefix), { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix ? prefix + '/' + entry.name : entry.name;
    return entry.isDirectory() ? walkFiles(root, relative) : [relative];
  });
}

function write(root, path, bytes, flag = 'wx') {
  assert.ok(validPath(path), path);
  const dest = join(root, path);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, bytes, { flag });
}

function validatePointer(current) {
  assert.match(current.releaseId, digest);
  assert.match(current.manifestSha256, digest);
  assert.match(current.modelSourceSha256, digest);
  assert.equal(current.fixedBase, 'versions/' + current.releaseId + '/');
  assert.equal(
    current.modelSource,
    current.fixedBase +
      (current.schemaVersion === 3 ? 'api/newapi/ratio_config.json' : 'ratio_config.json'),
  );
}

function verifyPredecessor(pointer, source, releaseId) {
  const sameRelease = !releaseId || pointer.releaseId === releaseId;
  assert.ok(
    sameRelease &&
      ((pointer.schemaVersion === 3 && pointer.sourceSha === source) ||
        (pointer.schemaVersion === 2 &&
          source === bootstrap.sourceSha &&
          pointer.releaseId === bootstrap.releaseId &&
          pointer.manifestSha256 === bootstrap.manifestSha256)),
    'Public pointer does not identify the expected preceding deployment',
  );
}

async function deploymentHead(readPath, expectedSource) {
  const manifestBytes = await readPath('site-manifest.json');
  const manifest = decode(manifestBytes);
  const load = async (path, options) => {
    assert.ok(validPath(path), 'Invalid site path: ' + path);
    return checked(await readPath(path, options), manifest.files[path], path);
  };
  const pointerBytes = await load('current.json');
  const pointer = decode(pointerBytes);
  validatePointer(pointer);
  if (expectedSource) verifyPredecessor(pointer, expectedSource);
  if (pointer.schemaVersion === 2) verifyPredecessor(pointer, bootstrap.sourceSha);
  else {
    assert.equal(pointer.schemaVersion, 3);
    assert.match(pointer.sourceSha, /^[0-9a-f]{40}$/);
  }
  assert.equal(manifest.sourceSha, pointer.sourceSha);
  assert.equal(manifest.releaseId, pointer.releaseId);
  assert.equal(manifest.manifestSha256, pointer.manifestSha256);
  assert.ok(pointer.complete === undefined || typeof pointer.complete === 'boolean');
  assert.equal(manifest.complete === true, pointer.complete === true);
  return { manifest, manifestBytes, pointer, pointerBytes, load };
}

async function siteSnapshot(readPath, expectedSource) {
  const { manifest, manifestBytes, pointer, pointerBytes, load } = await deploymentHead(
    readPath,
    expectedSource,
  );
  const fixedBytes = await load(pointer.fixedBase + 'manifest.json');
  assert.equal(sha(fixedBytes), pointer.manifestSha256);
  const fixedManifest = decode(fixedBytes);
  assert.equal(fixedManifest.candidateId ?? fixedManifest.releaseId, pointer.releaseId);
  assert.equal(sha(await load('api/newapi/ratio_config.json')), pointer.modelSourceSha256);
  assert.equal(sha(await load(pointer.modelSource)), pointer.modelSourceSha256);
  if (pointer.schemaVersion === 3) assert.equal(fixedManifest.sourceSha, pointer.sourceSha);
  let completionReceipt;
  if (pointer.complete === true) {
    const receiptBytes = await load('completion-receipt.json');
    const receiptHash = sha(receiptBytes);
    assert.equal(pointer.completionReceiptSha256, receiptHash);
    assert.equal(manifest.completionReceiptSha256, receiptHash);
    completionReceipt = decode(receiptBytes);
    assert.equal(completionReceipt.schemaVersion, 1);
    assert.equal(completionReceipt.sourceSha, pointer.sourceSha);
    assert.equal(completionReceipt.releaseId, pointer.releaseId);
    assert.match(completionReceipt.initialSiteManifestSha256, digest);
    assert.match(completionReceipt.initialPublicationReceiptSha256, digest);
    assert.match(completionReceipt.initialPointerSha256, digest);
    assert.match(completionReceipt.runId, /^[1-9][0-9]*$/);
    assert.match(completionReceipt.runAttempt, /^[1-9][0-9]*$/);
  } else {
    assert.equal(pointer.completionReceiptSha256, undefined);
    assert.equal(manifest.completionReceiptSha256, undefined);
  }
  return { manifest, manifestBytes, pointer, pointerBytes, load, completionReceipt };
}

const publicSnapshot = (origin, source) => siteSnapshot((path) => remote(origin, path), source);

async function snapshot(origin, destination, source, mode, expectedHash) {
  assert.ok(['review', 'retain', 'backup'].includes(mode));
  const { pointer, pointerBytes, manifest, manifestBytes, load } = await publicSnapshot(
    origin,
    source,
  );
  if (mode === 'backup' || expectedHash) {
    assert.match(expectedHash, digest);
    assert.equal(sha(manifestBytes), expectedHash, 'Public site inventory hash');
  }
  mkdirSync(destination);
  if (mode === 'backup') {
    await collect(manifest.files, async (path) => write(destination, path, await load(path)));
    write(destination, 'site-manifest.json', manifestBytes);
    console.log(JSON.stringify(pointer));
    return;
  }
  if (mode === 'retain') {
    const versions = Object.fromEntries(
      Object.entries(manifest.files).filter(([path]) => /^versions\/[0-9a-f]{64}\//.test(path)),
    );
    await collect(versions, async (path) => write(destination, path, await load(path)));
  } else if (pointer.schemaVersion === 3) {
    for (const file of [
      'manifest.json',
      'official-selection.json',
      'policy.json',
      'coverage.json',
      'display-coverage.json',
      'api/all.json',
      'selection.json',
      'api/newapi/ratio_config.json',
    ]) {
      const path = pointer.fixedBase + file;
      write(destination, path, await load(path));
    }
  }
  write(destination, 'current.json', pointerBytes);
  if (expectedHash) write(destination, 'site-manifest.json', manifestBytes);
  console.log(JSON.stringify(pointer));
}

// Pages keeps the current release and the releases immediately before it, not every release.
const RETAINED_RELEASES = 7;

// Walk back from the published pointer through each fixed manifest's previous-manifest input.
function retainedReleases(previous, releaseId, previousReleaseId) {
  const prior = new Set(readdirSync(join(previous, 'versions')));
  const manifestPath = (id) => `versions/${id}/manifest.json`;
  const byManifest = new Map(
    [...prior]
      .filter((id) => existsSync(join(previous, manifestPath(id))))
      .map((id) => [sha(read(previous, manifestPath(id))), id]),
  );
  const kept = [releaseId];
  const seen = new Set();
  for (let id = previousReleaseId; id && prior.has(id) && !seen.has(id); ) {
    seen.add(id);
    if (kept.length >= RETAINED_RELEASES) break;
    if (!kept.includes(id)) kept.push(id);
    const path = manifestPath(id);
    const inputs = existsSync(join(previous, path)) ? decode(read(previous, path)).inputs : null;
    id = byManifest.get(inputs?.['previous/manifest.json']);
  }
  return kept;
}

function seal(site, previous) {
  const manifest = decode(read(site, 'site-manifest.json'));
  const pointer = decode(read(site, 'current.json'));
  // Completion lives in the cny-pages/verified status, never in the deployed files.
  assert.equal(pointer.complete, undefined, 'A release pointer must not claim completion');
  assert.equal(manifest.complete, undefined, 'A release inventory must not claim completion');
  const oldPointerBytes = read(previous, 'current.json');
  const old = decode(oldPointerBytes);
  const walk = (path) =>
    readdirSync(join(previous, path), { withFileTypes: true }).flatMap((entry) => {
      const relative = path + '/' + entry.name;
      return entry.isDirectory() ? walk(relative) : [relative];
    });
  const kept = retainedReleases(previous, pointer.releaseId, old.releaseId);
  // Directories the site generator recreates (such as the first release) stay and are compared.
  const retained = (id) => kept.includes(id) || existsSync(join(site, 'versions', id));
  const dropped = new Set();
  // Compare bytes even when the initial site generator already recreated the old directory.
  for (const path of walk('versions')) {
    const id = path.split('/')[1];
    if (!retained(id)) {
      dropped.add(id);
      continue;
    }
    const bytes = read(previous, path);
    if (existsSync(join(site, path)))
      assert.ok(read(site, path).equals(bytes), 'Immutable Pages file changed: ' + path);
    else write(site, path, bytes);
    manifest.files[path] = { sha256: sha(bytes), bytes: bytes.length };
  }
  pointer.previousRelease = old.releaseId;
  const pointerBytes = Buffer.from(json(pointer));
  write(site, 'current.json', pointerBytes, 'w');
  manifest.files['current.json'] = { sha256: sha(pointerBytes), bytes: pointerBytes.length };
  const manifestBytes = Buffer.from(json(manifest));
  write(site, 'site-manifest.json', manifestBytes, 'w');
  console.log(
    JSON.stringify({
      sourceSha: pointer.sourceSha,
      releaseId: pointer.releaseId,
      manifestSha256: pointer.manifestSha256,
      siteManifestSha256: sha(manifestBytes),
      previousRelease: old.releaseId,
      previousPointerSha256: sha(oldPointerBytes),
      pointerSha256: sha(pointerBytes),
      retainedReleases: kept,
      droppedReleases: [...dropped].sort(),
    }),
  );
}

function convergenceSetting(name, fallback, maximum) {
  const value = Number(process.env[name] ?? fallback);
  assert.ok(Number.isSafeInteger(value) && value >= 1 && value <= maximum, 'Invalid ' + name);
  return value;
}

async function convergeDeployment(readPath, expectedHash, knownStaleHashes) {
  const known = new Set(knownStaleHashes.filter(Boolean));
  if (!known.size) return;
  for (const hash of known) assert.match(hash, digest, 'Known stale site inventory hash');
  const budgetMs = convergenceSetting('CNY_PAGES_CONVERGENCE_BUDGET_MS', 120_000, 180_000);
  const backoffMs = convergenceSetting('CNY_PAGES_CONVERGENCE_BACKOFF_MS', 1000, 30_000);
  const deadline = Date.now() + budgetMs;
  let poll = 0;
  let last = 'initial';
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0)
      throw Error(
        `Pages deployment convergence budget exhausted after ${budgetMs}ms; last=${last}; expected=${expectedHash}`,
      );
    poll += 1;
    try {
      const { manifestBytes } = await deploymentHead(
        (path) => readPath(path, { deadline }),
      );
      const actual = sha(manifestBytes);
      if (actual === expectedHash) {
        console.error(
          JSON.stringify({
            kind: 'cny-pages-convergence',
            status: 'converged',
            poll,
            actualSiteManifestSha256: actual,
            expectedSiteManifestSha256: expectedHash,
          }),
        );
        return;
      }
      if (!known.has(actual)) {
        console.error(
          JSON.stringify({
            kind: 'cny-pages-convergence',
            status: 'unknown',
            poll,
            actualSiteManifestSha256: actual,
            expectedSiteManifestSha256: expectedHash,
          }),
        );
        assert.equal(actual, expectedHash, 'Public site inventory hash');
      }
      last = actual;
      console.error(
        JSON.stringify({
          kind: 'cny-pages-convergence',
          status: 'stale',
          poll,
          actualSiteManifestSha256: actual,
          expectedSiteManifestSha256: expectedHash,
        }),
      );
    } catch (error) {
      if (
        Date.now() >= deadline &&
        (/^Pages verification budget exhausted for (?:site-manifest\.json|current\.json)$/.test(
          error.message,
        ) ||
          error.name === 'TimeoutError' ||
          error.name === 'AbortError')
      )
        continue;
      if (![429, 503].includes(error.status)) throw error;
      last = error.message;
    }
    const waitMs = Math.min(
      backoffMs * 2 ** Math.min(poll - 1, 5),
      30_000,
      Math.max(0, deadline - Date.now()),
    );
    if (waitMs) await delay(waitMs);
  }
}

async function verify(readPath, source, expectedHash, knownStaleHashes = []) {
  assert.match(expectedHash, digest);
  await convergeDeployment(readPath, expectedHash, knownStaleHashes);
  const { manifest, manifestBytes, pointer, pointerBytes, load, completionReceipt } =
    await siteSnapshot(readPath, source);
  assert.equal(sha(manifestBytes), expectedHash, 'Public site inventory hash');
  await collect(manifest.files, load);
  assert.ok(
    (await load('current.json')).equals(pointerBytes),
    'Site pointer changed during verification',
  );
  return {
    sourceSha: source,
    releaseId: pointer.releaseId,
    siteManifestSha256: expectedHash,
    pointerSha256: sha(pointerBytes),
    complete: pointer.complete,
    ...(completionReceipt && { completionReceipt }),
  };
}

// Before deployment: every listed file, retained history included, and nothing unlisted.
async function verifyPackage(site, source, expectedHash) {
  const result = await verify((path) => read(site, path), source, expectedHash);
  assert.equal(result.complete, undefined, 'A release pointer must not claim completion');
  const listed = new Set([
    ...Object.keys(decode(read(site, 'site-manifest.json')).files),
    'site-manifest.json',
  ]);
  const unlisted = walkFiles(site).filter((path) => !listed.has(path));
  assert.deepEqual(unlisted, [], 'Deployment package contains files outside its inventory');
  return { ...result, files: listed.size };
}

/**
 * Which files the public read-back must fetch. Only an immutable fixed-version file that the last
 * verified release already listed with the same bytes is exempt; every mutable entry is read.
 */
function readbackPlan(files, verifiedFiles) {
  const required = {};
  let exempt = 0;
  for (const [path, entry] of Object.entries(files)) {
    const verified = verifiedFiles[path];
    if (
      path.startsWith('versions/') &&
      verified?.sha256 === entry.sha256 &&
      verified?.bytes === entry.bytes
    )
      exempt += 1;
    else required[path] = entry;
  }
  return { required, exempt };
}

// Paths an earlier attempt already read back for this exact deployment.
function resumed(progressPath, siteHash, pointerHash) {
  if (!progressPath || !existsSync(progressPath)) return new Set();
  const entries = readFileSync(progressPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    });
  return new Set(
    entries
      .filter((entry) => entry?.siteManifestSha256 === siteHash && entry.pointerSha256 === pointerHash)
      .map((entry) => entry.path),
  );
}

async function verifyRelease(
  readPath,
  source,
  expectedHash,
  runId,
  runAttempt,
  verifiedManifestPath,
  verifiedSiteHash,
  progressPath,
) {
  assert.match(runId, /^[1-9][0-9]*$/, 'Release verification runId');
  assert.match(runAttempt, /^[1-9][0-9]*$/, 'Release verification runAttempt');
  assert.match(expectedHash, digest);
  assert.match(verifiedSiteHash ?? '', digest, 'Last verified site inventory hash');
  const verifiedBytes = readFileSync(verifiedManifestPath);
  assert.equal(sha(verifiedBytes), verifiedSiteHash, 'Last verified site inventory hash');
  const verifiedFiles = decode(verifiedBytes).files;
  await convergeDeployment(readPath, expectedHash, [verifiedSiteHash]);
  const { manifest, manifestBytes, pointer, pointerBytes, load } = await siteSnapshot(
    readPath,
    source,
  );
  assert.equal(sha(manifestBytes), expectedHash, 'Public site inventory hash');
  assert.equal(pointer.complete, undefined, 'A release pointer must not claim completion');
  const pointerHash = sha(pointerBytes);
  const { required, exempt } = readbackPlan(manifest.files, verifiedFiles);
  const done = resumed(progressPath, expectedHash, pointerHash);
  const pending = Object.fromEntries(Object.entries(required).filter(([path]) => !done.has(path)));
  await collect(pending, load, (path) => {
    if (progressPath)
      appendFileSync(
        progressPath,
        JSON.stringify({ siteManifestSha256: expectedHash, pointerSha256: pointerHash, path }) + '\n',
      );
  });
  // The same deployment must still be served at the end, or reads from two releases were mixed.
  assert.ok(
    (await readPath('site-manifest.json')).equals(manifestBytes),
    'Site inventory changed during verification',
  );
  assert.ok((await load('current.json')).equals(pointerBytes), 'Site pointer changed during verification');
  return {
    sourceSha: source,
    releaseId: pointer.releaseId,
    siteManifestSha256: expectedHash,
    pointerSha256: pointerHash,
    runId,
    runAttempt,
    previousSiteManifestSha256: verifiedSiteHash,
    readback: {
      inventory: Object.keys(manifest.files).length,
      required: Object.keys(required).length,
      read: Object.keys(pending).length,
      resumed: Object.keys(required).length - Object.keys(pending).length,
      exempt,
    },
  };
}

async function guardRestore(origin, source, siteHash, previousPointerHash, failedPointerHash) {
  assert.match(previousPointerHash, digest);
  assert.match(failedPointerHash, digest);
  const readPath = (path) => remote(origin, path);
  const pointerHash = sha(await readPath('current.json'));
  assert.ok(
    pointerHash === previousPointerHash || pointerHash === failedPointerHash,
    'Refusing to restore over a newer or unknown publication',
  );
  if (pointerHash === previousPointerHash) {
    try {
      await verify(readPath, source, siteHash);
      return 'already-verified';
    } catch (error) {
      console.error('Previous pointer is present but its site did not verify:', error.message);
    }
  }
  assert.equal(
    sha(await readPath('current.json')),
    pointerHash,
    'Public pointer changed during recovery check',
  );
  return 'restore';
}

const [command, ...args] = process.argv.slice(2);
if (command === 'snapshot') await snapshot(...args);
else if (command === 'seal') seal(...args);
else if (command === 'bootstrap') console.log(JSON.stringify(bootstrap));
else if (command === 'guard') {
  const [origin, source, release] = args;
  verifyPredecessor(decode(await remote(origin, 'current.json')), source, release);
} else if (command === 'guard-restore') {
  console.log(await guardRestore(...args));
} else if (command === 'verify-package') {
  console.log(JSON.stringify(await verifyPackage(...args)));
} else if (command === 'verify-release') {
  const [origin, ...rest] = args;
  const readPath = (path, options) => remote(origin, path, options);
  console.log(JSON.stringify(await verifyRelease(readPath, ...rest)));
} else if (['verify', 'verify-local'].includes(command)) {
  const [location, source, siteHash, ...knownStale] = args;
  const readPath =
    command === 'verify-local'
      ? (path) => read(location, path)
      : (path, options) => remote(location, path, options);
  console.log(JSON.stringify(await verify(readPath, source, siteHash, knownStale.filter(Boolean))));
} else
  throw Error(
    'Use snapshot, seal, bootstrap, guard, guard-restore, verify, verify-local, verify-package, or verify-release',
  );
