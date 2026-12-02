/** Read and verify the published Pages snapshot and retain its immutable files. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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

async function collect(paths, readPath) {
  const entries = Object.entries(paths);
  for (let i = 0; i < entries.length; i += 16) {
    const batch = entries.slice(i, i + 16);
    await Promise.all(batch.map(([path, entry]) => readPath(path, entry)));
    console.error(
      JSON.stringify({
        kind: 'cny-pages-verify-progress',
        completed: Math.min(i + 16, entries.length),
        total: entries.length,
        lastPath: batch.at(-1)[0],
      }),
    );
  }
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
  if (mode === 'backup') {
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
      'selection.json',
      'api/newapi/ratio_config.json',
    ]) {
      const path = pointer.fixedBase + file;
      write(destination, path, await load(path));
    }
  }
  write(destination, 'current.json', pointerBytes);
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
  assert.equal(pointer.complete, false, 'Initial publication pointer must be incomplete');
  assert.equal(manifest.complete, false, 'Initial site inventory must be incomplete');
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

async function verifyCandidate(readPath, source, expectedHash, runId, runAttempt, previousSiteHash) {
  assert.match(runId, /^[1-9][0-9]*$/, 'Candidate proof runId');
  assert.match(runAttempt, /^[1-9][0-9]*$/, 'Candidate proof runAttempt');
  const result = await verify(readPath, source, expectedHash, previousSiteHash ? [previousSiteHash] : []);
  assert.equal(result.complete, false, 'Candidate verification requires complete=false');
  return { ...result, runId, runAttempt };
}

async function verifyComplete(readPath, source, expectedHash, runId, runAttempt, initialSiteHash, previousSiteHash) {
  const result = await verify(
    readPath,
    source,
    expectedHash,
    [initialSiteHash, previousSiteHash].filter(Boolean),
  );
  assert.equal(result.complete, true, 'Final verification requires complete=true');
  assert.equal(result.completionReceipt.runId, runId, 'Completion run ID');
  assert.equal(result.completionReceipt.runAttempt, runAttempt, 'Completion run attempt');
  return result;
}

async function promote(site, sealedReceiptPath, publicProofPath, runId, runAttempt) {
  assert.match(runId, /^[1-9][0-9]*$/, 'Completion run ID');
  assert.match(runAttempt, /^[1-9][0-9]*$/, 'Completion run attempt');
  const sealedBytes = readFileSync(sealedReceiptPath);
  const sealed = decode(sealedBytes);
  const publicProof = decode(readFileSync(publicProofPath));
  assert.equal(publicProof.complete, false, 'Initial public proof complete');
  assert.equal(publicProof.runId, runId, 'Initial public proof runId');
  assert.equal(publicProof.runAttempt, runAttempt, 'Initial public proof runAttempt');
  const initial = await verifyCandidate(
    (path) => read(site, path),
    sealed.sourceSha,
    sealed.siteManifestSha256,
    runId,
    runAttempt,
  );
  for (const field of ['sourceSha', 'releaseId', 'siteManifestSha256', 'pointerSha256']) {
    assert.equal(publicProof[field], initial[field], 'Initial public proof ' + field);
    assert.equal(sealed[field], initial[field], 'Sealed publication receipt ' + field);
  }
  const receiptBytes = Buffer.from(
    json({
      schemaVersion: 1,
      sourceSha: initial.sourceSha,
      releaseId: initial.releaseId,
      initialSiteManifestSha256: initial.siteManifestSha256,
      initialPublicationReceiptSha256: sha(sealedBytes),
      initialPointerSha256: initial.pointerSha256,
      runId,
      runAttempt,
    }),
  );
  const receiptHash = sha(receiptBytes);
  const manifest = decode(read(site, 'site-manifest.json'));
  const pointer = decode(read(site, 'current.json'));
  pointer.complete = true;
  pointer.completionReceiptSha256 = receiptHash;
  manifest.complete = true;
  manifest.completionReceiptSha256 = receiptHash;
  const pointerBytes = Buffer.from(json(pointer));
  manifest.files['current.json'] = { sha256: sha(pointerBytes), bytes: pointerBytes.length };
  manifest.files['completion-receipt.json'] = {
    sha256: receiptHash,
    bytes: receiptBytes.length,
  };
  const manifestBytes = Buffer.from(json(manifest));
  write(site, 'current.json', pointerBytes, 'w');
  write(site, 'completion-receipt.json', receiptBytes);
  write(site, 'site-manifest.json', manifestBytes, 'w');
  console.log(
    JSON.stringify({
      sourceSha: initial.sourceSha,
      releaseId: initial.releaseId,
      siteManifestSha256: sha(manifestBytes),
      pointerSha256: sha(pointerBytes),
      completionReceiptSha256: receiptHash,
    }),
  );
}

async function guardCandidate(origin, source, expectedPointerHash) {
  assert.match(source, /^[0-9a-f]{40}$/);
  assert.match(expectedPointerHash, digest);
  const bytes = await remote(origin, 'current.json');
  assert.equal(sha(bytes), expectedPointerHash, 'Candidate pointer changed before promotion');
  const pointer = decode(bytes);
  validatePointer(pointer);
  assert.equal(pointer.sourceSha, source, 'Candidate source changed before promotion');
  assert.equal(pointer.complete, false, 'Promotion requires the initial incomplete pointer');
  assert.equal(
    sha(await remote(origin, 'current.json')),
    expectedPointerHash,
    'Candidate pointer changed during promotion guard',
  );
  return { sourceSha: source, releaseId: pointer.releaseId, pointerSha256: expectedPointerHash };
}

async function guardRestore(
  origin,
  source,
  siteHash,
  previousPointerHash,
  initialFailedPointerHash,
  promotedFailedPointerHash,
) {
  assert.match(previousPointerHash, digest);
  assert.match(initialFailedPointerHash, digest);
  if (promotedFailedPointerHash) assert.match(promotedFailedPointerHash, digest);
  const knownFailedPointers = [initialFailedPointerHash, promotedFailedPointerHash].filter(Boolean);
  const readPath = (path) => remote(origin, path);
  const pointerHash = sha(await readPath('current.json'));
  assert.ok(
    pointerHash === previousPointerHash || knownFailedPointers.includes(pointerHash),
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
else if (command === 'promote') await promote(...args);
else if (command === 'bootstrap') console.log(JSON.stringify(bootstrap));
else if (command === 'guard') {
  const [origin, source, release] = args;
  verifyPredecessor(decode(await remote(origin, 'current.json')), source, release);
} else if (command === 'guard-candidate') {
  console.log(JSON.stringify(await guardCandidate(...args)));
} else if (command === 'guard-restore') {
  console.log(await guardRestore(...args));
} else if (['verify', 'verify-local', 'verify-candidate', 'verify-complete'].includes(command)) {
  const [location, source, siteHash, runId, runAttempt, ...knownStale] = args;
  const readPath =
    command === 'verify-local'
      ? (path) => read(location, path)
      : (path, options) => remote(location, path, options);
  const result =
    command === 'verify-candidate'
      ? await verifyCandidate(readPath, source, siteHash, runId, runAttempt, knownStale[0])
      : command === 'verify-complete'
        ? await verifyComplete(readPath, source, siteHash, runId, runAttempt, knownStale[0], knownStale[1])
        : await verify(readPath, source, siteHash, [runId, runAttempt].filter(Boolean));
  console.log(JSON.stringify(result));
} else
  throw Error(
    'Use snapshot, seal, promote, bootstrap, guard, guard-candidate, guard-restore, verify, verify-local, verify-candidate, or verify-complete',
  );
