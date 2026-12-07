import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ZAI_CURRENT_PRICING_SHAPE,
  ZAI_INITIAL_PRICING_SHA256,
  ZAI_INITIAL_PRICING_SHAPE,
  ZAI_STANDARD_PRICE_LIST,
  ZAI_STANDARD_PRICING_URL,
  zaiPricingShapeSha256,
} from './official-sources/zai-international-standard.mjs';
import { readMergedReviewEvidence, readProposalPriceEvidence } from './zai-evidence-artifacts.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const zaiResponses = (policy) =>
  Object.entries(
    policy?.regionalDisplayPolicy?.officialPrimaries?.find(
      ({ providerId, priceList }) => providerId === 'zai' && priceList === ZAI_STANDARD_PRICE_LIST,
    )?.reviewedPricingResponses ?? {},
  );

function verifyResponse(digest, response) {
  assert.ok(
    typeof response?.body === 'string' &&
      sha256(response.body) === digest &&
      zaiPricingShapeSha256(Buffer.from(response.body)) === response.shapeSha256,
    'Unverified Z.AI pricing evidence body or structure: ' + digest,
  );
}

export function trustedZaiPricingShapes(previousPolicy, evidenceDir) {
  const trusted = new Map([[ZAI_INITIAL_PRICING_SHA256, ZAI_INITIAL_PRICING_SHAPE]]);
  // The predecessor policy is bound to the verified fixed candidate by its manifest.
  for (const [digest, response] of zaiResponses(previousPolicy)) {
    verifyResponse(digest, response);
    trusted.set(digest, response.shapeSha256);
  }
  for (const file of evidenceDir ? readdirSync(evidenceDir) : []) {
    if (!/^[0-9a-f]{64}\.md$/.test(file)) continue;
    const bytes = readFileSync(join(evidenceDir, file));
    const digest = file.slice(0, -3);
    assert.equal(sha256(bytes), digest, 'Independent Z.AI pricing response digest mismatch');
    trusted.set(digest, zaiPricingShapeSha256(bytes));
  }
  return trusted;
}

async function fetchEvidence(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  assert.ok(response.ok, 'Pricing evidence returned HTTP ' + response.status + ': ' + url);
  return Buffer.from(await response.arrayBuffer());
}

export function readVerifiedZaiPredecessor(snapshot, receipt) {
  if (!snapshot) return null;
  assert.ok(receipt, 'Expected an independently verified Pages receipt');
  const read = (name) => readFileSync(join(snapshot, name));
  const pointerBytes = read('current.json');
  const pointer = JSON.parse(pointerBytes);
  const siteBytes = read('site-manifest.json');
  assert.equal(
    sha256(siteBytes),
    receipt.siteManifestSha256,
    'Predecessor site inventory differs from the verified receipt',
  );
  const site = JSON.parse(siteBytes);
  assert.equal(
    site.sourceSha,
    receipt.sourceSha,
    'Predecessor source differs from the verified receipt',
  );
  assert.equal(
    pointer.sourceSha,
    receipt.sourceSha,
    'Predecessor pointer is not from the verified source',
  );
  assert.equal(site.releaseId, pointer.releaseId);
  assert.equal(site.files['current.json'].sha256, sha256(pointerBytes));
  if (pointer.schemaVersion === 2) return null;
  assert.match(pointer.releaseId, /^[0-9a-f]{64}$/);
  assert.equal(pointer.fixedBase, 'versions/' + pointer.releaseId + '/');
  const manifestName = pointer.fixedBase + 'manifest.json';
  const manifestBytes = read(manifestName);
  assert.equal(sha256(manifestBytes), pointer.manifestSha256);
  assert.equal(site.files[manifestName].sha256, pointer.manifestSha256);
  const manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.candidateId, pointer.releaseId);
  assert.equal(manifest.sourceSha, receipt.sourceSha);
  const policyName = pointer.fixedBase + 'policy.json';
  const bytes = read(policyName);
  assert.equal(sha256(bytes), manifest.files['policy.json'].sha256);
  assert.equal(sha256(bytes), site.files[policyName].sha256);
  return JSON.parse(bytes);
}

export async function stageZaiEvidence(
  directory,
  {
    policy = JSON.parse(readFileSync('data/cny/unified-policy.json')),
    previousPolicy,
    checkResponse,
    reviewBase,
    basePolicy,
    reviewHead,
    readBase = readMergedReviewEvidence,
    readProducer = readProposalPriceEvidence,
    fetchCurrent = () => fetchEvidence(ZAI_STANDARD_PRICING_URL),
  } = {},
) {
  const proposed = new Map(zaiResponses(policy));
  const base = new Map(zaiResponses(basePolicy));
  const predecessor = new Map(zaiResponses(previousPolicy));
  const baseMissing = [...base.keys()].filter(
    (digest) => digest !== ZAI_INITIAL_PRICING_SHA256 && !predecessor.has(digest),
  );
  const baseResponses = new Map(
    (await readBase(reviewBase, baseMissing)).map((entry) => [entry.digest, entry]),
  );
  const needsCurrent = [...proposed.keys()].some(
    (digest) =>
      digest !== ZAI_INITIAL_PRICING_SHA256 &&
      !predecessor.has(digest) &&
      !baseResponses.has(digest),
  );
  const producer = needsCurrent && reviewHead ? await readProducer(reviewHead) : null;
  let fresh = checkResponse ?? producer?.bytes;
  const confirmed = [];
  mkdirSync(directory);
  for (const [digest, declared] of new Map([...base, ...proposed])) {
    verifyResponse(digest, declared);
    if (digest === ZAI_INITIAL_PRICING_SHA256) {
      assert.equal(declared.shapeSha256, ZAI_INITIAL_PRICING_SHAPE);
      confirmed.push({
        sha256: digest,
        shapeSha256: ZAI_INITIAL_PRICING_SHAPE,
        from: 'pinned-initial-review',
      });
      continue;
    }

    const older = predecessor.get(digest);
    const baseProof = baseResponses.get(digest);
    if (older) verifyResponse(digest, older);
    if (base.has(digest) && !older)
      assert.ok(baseProof, 'Missing independently reviewed business base evidence');
    if (!older && !baseProof && !fresh) {
      assert(!producer, 'The official proposal did not archive this Z.AI price response');
      fresh = await fetchCurrent();
    }
    const bytes = older ? Buffer.from(older.body) : (baseProof?.bytes ?? fresh);
    assert.equal(sha256(bytes), digest, 'Z.AI price response differs from the proposed evidence');
    const shapeSha256 =
      older?.shapeSha256 ?? (baseProof ? base.get(digest).shapeSha256 : ZAI_CURRENT_PRICING_SHAPE);
    assert.equal(declared.shapeSha256, shapeSha256, 'Unreviewed Z.AI pricing response structure');
    if (!older && !baseProof && producer) {
      assert.ok(
        producer.checks.some(
          ({ evidence }) =>
            evidence.sha256 === digest && evidence.finalUrl === ZAI_STANDARD_PRICING_URL,
        ),
        'Z.AI price response is absent from the proposal producer report',
      );
    }
    writeFileSync(join(directory, digest + '.md'), bytes);
    confirmed.push({
      sha256: digest,
      shapeSha256,
      from: older
        ? 'verified-predecessor'
        : baseProof
          ? 'reviewed-business-base'
          : ZAI_STANDARD_PRICING_URL,
      ...(baseProof
        ? { runId: baseProof.runId, attempt: baseProof.attempt, artifact: baseProof.artifact }
        : !older && producer
          ? { runId: producer.runId, attempt: producer.attempt, artifact: producer.artifact }
          : {}),
    });
  }
  writeFileSync(join(directory, 'evidence.json'), JSON.stringify(confirmed, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , output, snapshot, response] = process.argv;
  assert(
    output,
    'Usage: zai-price-evidence.mjs <exclusive-output> [verified-snapshot [official-check-response]]',
  );
  const {
    CNY_VERIFIED_RELEASE: receiptFile,
    CNY_ZAI_REVIEW_BASE: reviewBase,
    CNY_ZAI_REVIEW_HEAD: reviewHead,
  } = process.env;
  const receipt = receiptFile ? JSON.parse(readFileSync(receiptFile)) : null;
  if (reviewBase) assert.match(reviewBase, /^[0-9a-f]{40}$/);
  await stageZaiEvidence(output, {
    previousPolicy: readVerifiedZaiPredecessor(snapshot, receipt),
    checkResponse: response ? readFileSync(response) : undefined,
    reviewBase,
    basePolicy: reviewBase
      ? JSON.parse(execFileSync('git', ['show', reviewBase + ':data/cny/unified-policy.json']))
      : null,
    reviewHead,
  });
}
