import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

async function previousPolicy(snapshot) {
  if (!snapshot) return null;
  const load =
    snapshot === 'published'
      ? (file) => fetchEvidence('https://naoshengyun.github.io/llm-metadata/' + file)
      : (file) => readFileSync(join(snapshot, file));
  const pointer = JSON.parse(await load('current.json'));
  assert.match(pointer.releaseId, /^[0-9a-f]{64}$/);
  assert.equal(pointer.fixedBase, 'versions/' + pointer.releaseId + '/');
  const manifestBytes = await load(pointer.fixedBase + 'manifest.json');
  assert.equal(sha256(manifestBytes), pointer.manifestSha256);
  const manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.candidateId, pointer.releaseId);
  const bytes = await load(pointer.fixedBase + 'policy.json');
  assert.equal(sha256(bytes), manifest.files['policy.json'].sha256);
  return JSON.parse(bytes);
}

// The review gate obtains new bytes directly from the vendor, or uses the raw
// checker response from the separate Actions job. A proposed policy is never
// the source of new evidence bytes.
async function stageEvidence(directory, snapshot, checkResponse) {
  const policy = JSON.parse(readFileSync('data/cny/unified-policy.json'));
  const proposedResponses = zaiResponses(policy);
  const predecessor = new Map(
    zaiResponses(
      proposedResponses.some(([digest]) => digest !== ZAI_INITIAL_PRICING_SHA256)
        ? await previousPolicy(snapshot)
        : null,
    ),
  );
  const confirmed = [];
  let fresh = checkResponse ? readFileSync(checkResponse) : undefined;
  mkdirSync(directory);
  for (const [digest, proposed] of proposedResponses) {
    verifyResponse(digest, proposed);
    if (digest === ZAI_INITIAL_PRICING_SHA256) {
      assert.equal(proposed.shapeSha256, ZAI_INITIAL_PRICING_SHAPE);
      confirmed.push({
        sha256: digest,
        shapeSha256: ZAI_INITIAL_PRICING_SHAPE,
        from: 'pinned-initial-review',
      });
      continue;
    }

    const older = predecessor.get(digest);
    if (older) verifyResponse(digest, older);
    if (!older && !fresh) fresh = await fetchEvidence(ZAI_STANDARD_PRICING_URL);
    const bytes = older ? Buffer.from(older.body) : fresh;
    assert.equal(sha256(bytes), digest, 'Z.AI price response differs from the proposed evidence');
    const shapeSha256 = older ? older.shapeSha256 : ZAI_CURRENT_PRICING_SHAPE;
    assert.equal(proposed.shapeSha256, shapeSha256, 'Unreviewed Z.AI pricing response structure');
    writeFileSync(join(directory, digest + '.md'), bytes);
    confirmed.push({
      sha256: digest,
      shapeSha256,
      from: older ? 'verified-predecessor' : ZAI_STANDARD_PRICING_URL,
    });
  }
  writeFileSync(join(directory, 'evidence.json'), JSON.stringify(confirmed, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , output, snapshot, response] = process.argv;
  assert(
    output,
    'Usage: zai-price-evidence.mjs <exclusive-output> [verified-snapshot|published [official-check-response]]',
  );
  await stageEvidence(output, snapshot || undefined, response);
}
