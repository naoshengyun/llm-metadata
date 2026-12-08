import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import {
  adapter,
  verifyZaiResponseSet,
  ZAI_CURRENT_PRICING_SHAPE,
  ZAI_INITIAL_PRICING_SHA256,
  ZAI_INITIAL_PRICING_SHAPE,
  ZAI_STANDARD_PRICE_LIST,
  ZAI_STANDARD_PRICING_URL,
  ZAI_STANDARD_SUPPLEMENTAL,
  zaiPricingShapeSha256,
} from './official-sources/zai-international-standard.mjs';
import { readMergedReviewEvidence, readProposalPriceEvidence, readZaiCheckEvidence } from './zai-evidence-artifacts.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const zaiApproval = (policy) =>
  policy?.regionalDisplayPolicy?.officialPrimaries?.find(
    ({ providerId, priceList }) => providerId === 'zai' && priceList === ZAI_STANDARD_PRICE_LIST,
  );
// Releases published before receipts were bound store each reviewed response as its body string.
const zaiResponses = (policy) =>
  Object.entries(zaiApproval(policy)?.reviewedPricingResponses ?? {}).map(([digest, response]) => [
    digest,
    typeof response === 'string'
      ? { body: response, shapeSha256: zaiPricingShapeSha256(Buffer.from(response)) }
      : response,
  ]);
const approvedSources = (policy, digest) =>
  Object.values(zaiApproval(policy)?.reviewedSourceByModel ?? {}).filter(
    (source) => source.sha256 === digest,
  );
const includesSource = (sources, source) =>
  sources.some((entry) => isDeepStrictEqual(entry, source));

const initialDate = '2026-12-07';
const initialSource = {
  url: ZAI_STANDARD_PRICING_URL,
  sha256: ZAI_INITIAL_PRICING_SHA256,
  checkedAt: initialDate,
  supplemental: ZAI_STANDARD_SUPPLEMENTAL.map(({ url, sha256 }) => ({
    url, sha256, checkedAt: initialDate,
  })),
};

function verifyResponse(digest, response) {
  assert.ok(
    typeof response?.body === 'string' &&
      sha256(response.body) === digest &&
      zaiPricingShapeSha256(Buffer.from(response.body)) === response.shapeSha256,
    'Unverified Z.AI pricing evidence body or structure: ' + digest,
  );
}

export function trustedZaiPricingEvidence(previousPolicy, evidenceDir) {
  const trusted = new Map();
  const register = (digest, shapeSha256, sources) => {
    assert.ok(sources.every((source) => source.sha256 === digest), 'Z.AI receipt source digest mismatch');
    const existing = trusted.get(digest);
    if (existing) assert.equal(existing.shapeSha256, shapeSha256);
    trusted.set(digest, { shapeSha256, sources: [...(existing?.sources ?? []), ...sources] });
  };
  register(ZAI_INITIAL_PRICING_SHA256, ZAI_INITIAL_PRICING_SHAPE, [initialSource]);
  // A verified predecessor manifest binds the previously approved response and its source dates.
  for (const [digest, response] of zaiResponses(previousPolicy)) {
    verifyResponse(digest, response);
    register(digest, response.shapeSha256, approvedSources(previousPolicy, digest));
  }
  const receipts = evidenceDir ? JSON.parse(readFileSync(join(evidenceDir, 'evidence.json'))) : [];
  for (const { sha256: digest, shapeSha256, sources } of receipts) {
    assert.match(digest, /^[a-f0-9]{64}$/);
    const bytes = readFileSync(join(evidenceDir, digest + '.md'));
    assert.equal(sha256(bytes), digest, 'Independent Z.AI pricing response digest mismatch');
    assert.equal(zaiPricingShapeSha256(bytes), shapeSha256);
    register(digest, shapeSha256, sources);
  }
  return trusted;
}

async function fetchEvidence(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  const body = Buffer.from(await response.arrayBuffer());
  return {
    body,
    evidence: {
      finalUrl: response.url,
      status: response.status,
      sha256: sha256(body),
      obtainedAt: new Date().toISOString(),
    },
  };
}

async function readLiveZaiEvidence(getResponse) {
  const [pricing, ...support] = await Promise.all(
    [adapter.url, ...adapter.supplemental.map(({ url }) => url)].map(getResponse),
  );
  const supplemental = new Map(adapter.supplemental.map(({ id }, index) => [id, support[index]]));
  return { bytes: pricing.body, source: verifyZaiResponseSet(pricing, supplemental) };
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
    checkReceipt,
    reviewBase,
    basePolicy,
    reviewHead,
    readBase = readMergedReviewEvidence,
    readProducer = readProposalPriceEvidence,
    getResponse = fetchEvidence,
  } = {},
) {
  const proposed = new Map(zaiResponses(policy));
  const base = new Map(zaiResponses(basePolicy));
  const predecessor = new Map(zaiResponses(previousPolicy));
  const trusted = trustedZaiPricingEvidence(previousPolicy);
  const inheritedSources = (digest, baseProof) => [
    ...(trusted.get(digest)?.sources ?? []),
    ...(baseProof?.sources ?? []),
  ];
  const unconfirmed = (input, digest, available) =>
    approvedSources(input, digest).filter((source) => !includesSource(available, source));
  const baseMissing = [...base.keys()].filter((digest) =>
    !trusted.has(digest) || unconfirmed(basePolicy, digest, inheritedSources(digest)).length,
  );
  const baseResponses = new Map(
    (await readBase(reviewBase, baseMissing)).map((entry) => [entry.digest, entry]),
  );
  const previousApprovals = zaiApproval(basePolicy ?? previousPolicy)?.reviewedSourceByModel ?? {};
  const approvals = Object.entries(zaiApproval(policy)?.reviewedSourceByModel ?? {});
  const needsIndependentCheck = ([modelId, source], digest, inherited) =>
    source.sha256 === digest && (
      !includesSource(inherited, source) ||
      (Object.hasOwn(previousApprovals, modelId) &&
        !isDeepStrictEqual(previousApprovals[modelId], source))
    );
  const needsCurrent = [...proposed.keys()].some((digest) =>
    approvals.some((entry) => needsIndependentCheck(
      entry, digest, inheritedSources(digest, baseResponses.get(digest)),
    )),
  );
  const producer = needsCurrent && reviewHead ? await readProducer(reviewHead) : null;
  let fresh = checkReceipt ?? producer;
  const confirmed = [];
  mkdirSync(directory);
  for (const [digest, declared] of new Map([...base, ...proposed])) {
    verifyResponse(digest, declared);
    const older = predecessor.get(digest);
    const baseProof = baseResponses.get(digest);
    const inherited = inheritedSources(digest, baseProof);
    const baseSources = approvedSources(basePolicy, digest);
    assert.ok(
      baseSources.every((source) => includesSource(inherited, source)),
      'Missing independently reviewed business base evidence',
    );
    const candidateSources = approvedSources(policy, digest);
    const requireCheck = approvals.filter((entry) => needsIndependentCheck(entry, digest, inherited));
    const newSources = requireCheck.map(([, source]) => source);
    if (newSources.length && !fresh) fresh = await readLiveZaiEvidence(getResponse);
    assert.ok(
      newSources.every((source) => isDeepStrictEqual(fresh?.source, source)),
      'Z.AI checked dates or response differ from the independently reviewed evidence',
    );
    if (newSources.length && (producer || checkReceipt)) {
      for (const [modelId] of requireCheck) {
        assert.ok(
          fresh.checks.some(({ observed, evidence }) =>
            observed?.identity.modelId === modelId &&
            evidence.sha256 === digest && evidence.finalUrl === ZAI_STANDARD_PRICING_URL),
          'Z.AI price response is absent from the proposal producer report: ' + modelId,
        );
      }
    }
    const bytes = newSources.length
      ? fresh.bytes
      : baseProof?.bytes ?? Buffer.from(older?.body ?? declared.body);
    assert.equal(sha256(bytes), digest, 'Z.AI price response differs from the proposed evidence');
    const shapeSha256 = trusted.get(digest)?.shapeSha256 ??
      (baseProof ? base.get(digest).shapeSha256 : ZAI_CURRENT_PRICING_SHAPE);
    assert.equal(declared.shapeSha256, shapeSha256, 'Unreviewed Z.AI pricing response structure');
    assert.ok(trusted.has(digest) || baseProof || newSources.length, 'Missing independently reviewed Z.AI evidence');
    const sources = [...baseSources, ...candidateSources].filter(
      (source, index, all) => !includesSource(all.slice(0, index), source),
    );
    writeFileSync(join(directory, digest + '.md'), bytes);
    confirmed.push({
      sha256: digest,
      shapeSha256,
      sources,
      from: newSources.length
        ? ZAI_STANDARD_PRICING_URL
        : baseProof
          ? 'reviewed-business-base'
          : digest === ZAI_INITIAL_PRICING_SHA256
            ? 'pinned-initial-review'
            : 'verified-predecessor',
      ...(baseProof && !newSources.length
        ? { runId: baseProof.runId, attempt: baseProof.attempt, artifact: baseProof.artifact }
        : producer && newSources.length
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
    'Usage: zai-price-evidence.mjs <exclusive-output> [verified-snapshot [official-check-report]]',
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
    checkReceipt: response ? readZaiCheckEvidence(response) : undefined,
    reviewBase,
    basePolicy: reviewBase
      ? JSON.parse(execFileSync('git', ['show', reviewBase + ':data/cny/unified-policy.json']))
      : null,
    reviewHead,
  });
}
