import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import {
  readMergedReviewEvidence,
  readProposalPriceEvidence,
} from '../scripts/zai-evidence-artifacts.mjs';
import {
  readVerifiedZaiPredecessor,
  stageZaiEvidence,
  trustedZaiPricingEvidence,
} from '../scripts/zai-price-evidence.mjs';
import {
  zaiPricingShapeSha256,
  ZAI_STANDARD_PRICE_LIST,
  ZAI_STANDARD_PRICING_URL,
  ZAI_STANDARD_SUPPLEMENTAL,
} from '../scripts/official-sources/zai-international-standard.mjs';

const repo = 'naoshengyun/llm-metadata';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (path, object) => writeFileSync(path, JSON.stringify(object));
const fixture = gunzipSync(
  readFileSync(new URL('./fixtures/official-check/zai-2026-12-04.gz', import.meta.url)),
);
const support = new Map(['cache', 'chat'].map((id) => [
  id,
  gunzipSync(readFileSync(new URL('./fixtures/official-check/zai-' + id + '-2026-12-07.gz', import.meta.url))),
]));
const sourceFor = (bytes, date = '2026-12-07') => ({
  url: ZAI_STANDARD_PRICING_URL,
  sha256: sha(bytes),
  checkedAt: date,
  supplemental: ZAI_STANDARD_SUPPLEMENTAL.map(({ url, sha256 }) => ({
    url, sha256, checkedAt: date,
  })),
});
const quoteId = 'us-zai-glm-5.3-international-standard';
const checkFor = (bytes, date) => ({
  observed: { identity: { modelId: 'glm-5.3' } },
  evidence: { sha256: sha(bytes), finalUrl: ZAI_STANDARD_PRICING_URL },
  candidate: { record: { source: sourceFor(bytes, date) } },
});
const evidenceResponse = (body, url, obtainedAt = '2026-12-07T08:00:00Z') => ({
  body,
  evidence: { requestedUrl: url, finalUrl: url, sha256: sha(body), status: 200, obtainedAt },
});
const oldHead = 'a'.repeat(40);
const first = 'b'.repeat(40);
const second = 'c'.repeat(40);

function directory(t) {
  const root = mkdtempSync(join(tmpdir(), 'zai-evidence-workflow-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function snapshot(root, sourceSha) {
  mkdirSync(root);
  const releaseId = 'd'.repeat(64);
  const fixedBase = 'versions/' + releaseId + '/';
  mkdirSync(join(root, fixedBase), { recursive: true });
  const policy = { asOf: '2026-12-07T08:00:00Z' };
  const policyPath = fixedBase + 'policy.json';
  json(join(root, policyPath), policy);
  const policyHash = sha(readFileSync(join(root, policyPath)));
  const manifestPath = fixedBase + 'manifest.json';
  json(join(root, manifestPath), {
    sourceSha,
    candidateId: releaseId,
    files: { 'policy.json': { sha256: policyHash } },
  });
  const manifestSha256 = sha(readFileSync(join(root, manifestPath)));
  json(join(root, 'current.json'), {
    sourceSha,
    releaseId,
    fixedBase,
    manifestSha256,
    schemaVersion: 3,
  });
  const site = {
    sourceSha,
    releaseId,
    files: {
      'current.json': { sha256: sha(readFileSync(join(root, 'current.json'))) },
      [manifestPath]: { sha256: manifestSha256 },
      [policyPath]: { sha256: policyHash },
    },
  };
  json(join(root, 'site-manifest.json'), site);
  const siteManifestSha256 = sha(readFileSync(join(root, 'site-manifest.json')));
  return { sourceSha, siteManifestSha256 };
}

test('a self-consistent deployed pointer cannot replace the independently verified predecessor', (t) => {
  const root = directory(t);
  const verified = join(root, 'verified');
  const unverified = join(root, 'unverified');
  const receipt = snapshot(verified, first);
  snapshot(unverified, second);
  assert.equal(readVerifiedZaiPredecessor(verified, receipt).asOf, '2026-12-07T08:00:00Z');
  assert.throws(() => readVerifiedZaiPredecessor(unverified, receipt), /site inventory differs/);
});

test('the proposal commit pins an exact successful price-check attempt and original raw response', async (t) => {
  const root = directory(t);
  mkdirSync(join(root, 'result', 'responses'), { recursive: true });
  const writeResponse = (id, url, body) => {
    const evidence = evidenceResponse(body, url).evidence;
    evidence.file = 'responses/' + id + '.body';
    writeFileSync(join(root, 'result', evidence.file), body);
    return evidence;
  };
  const pricing = writeResponse('zai-international-standard', ZAI_STANDARD_PRICING_URL, fixture);
  const responses = { 'zai-international-standard': pricing };
  pricing.supplemental = {};
  for (const { id, url } of ZAI_STANDARD_SUPPLEMENTAL) {
    const name = 'zai-international-standard--' + id;
    responses[name] = pricing.supplemental[id] = writeResponse(name, url, support.get(id));
  }
  json(join(root, 'result', 'official-check.json'), {
    attemptedAt: '2026-12-07T07:00:00Z',
    publishedVersion: { sourceSha: oldHead },
    responses,
    changes: [{ ...checkFor(fixture), evidence: pricing }],
  });
  const get = async (path) => {
    assert.match(path, /\/runs\/31\/attempts\/1(?:\/jobs\?per_page=100)?$/);
    if (path.includes('/jobs?'))
      return {
        jobs: [
          {
            name: 'check',
            conclusion: 'success',
            steps: [
              {
                name: 'Check official prices against the current verified release',
                conclusion: 'success',
              },
              { name: 'Archive official response bytes for this attempt', conclusion: 'success' },
            ],
          },
        ],
      };
    return {
      path: '.github/workflows/naoshengyun-official-price-check.yml',
      head_branch: 'naoshengyun',
      head_repository: { full_name: repo },
      head_sha: oldHead,
      event: 'schedule',
      run_attempt: 1,
    };
  };
  const result = await readProposalPriceEvidence(first, {
    api: get,
    git: (args) =>
      args[0] === 'show'
        ? 'Review current official prices\n\nCNY official evidence run: 31/attempts/1\n'
        : oldHead,
    download: (run, artifact, consume) => {
      assert.equal(run, '31');
      assert.equal(artifact, 'cny-official-check-31-1');
      return consume(root);
    },
  });
  assert.deepEqual(result.bytes, fixture);
  await assert.rejects(
    readProposalPriceEvidence(first, {
      api: async (path) => ({ ...(await get(path)), head_sha: second }),
      git: (args) => (args[0] === 'show' ? 'CNY official evidence run: 31/attempts/1' : oldHead),
    }),
  );
});

function policy(bytes, date) {
  return {
    regionalDisplayPolicy: {
      officialPrimaries: [{
        providerId: 'zai',
        priceList: ZAI_STANDARD_PRICE_LIST,
        reviewedSourceByModel: { 'glm-5.3': sourceFor(bytes, date) },
        reviewedPricingResponses: {
          [sha(bytes)]: { body: bytes.toString('utf8'), shapeSha256: zaiPricingShapeSha256(bytes) },
        },
      }],
    },
  };
}

const repriced = (price) =>
  Buffer.from(fixture.toString().replace('| GLM-5.3 | \\$1.4 |', '| GLM-5.3 | \\$' + price + ' |'));

test('manual Z.AI evidence uses the same supplemental guard and binds all three dates', async (t) => {
  const root = directory(t);
  const price = repriced('1.5');
  const responses = new Map([
    [ZAI_STANDARD_PRICING_URL, price],
    ...ZAI_STANDARD_SUPPLEMENTAL.map(({ id, url }) => [url, support.get(id)]),
  ]);
  const options = { previousPolicy: policy(fixture), policy: policy(price, '2026-12-08') };
  const fetchWith = (changed, changedDate) => async (url) => {
    const body = responses.get(url);
    return evidenceResponse(
      url === changed ? Buffer.concat([body, Buffer.from('\n')]) : body,
      url,
      url === changedDate ? '2026-12-09T00:00:00Z' : '2026-12-08T08:00:00Z',
    );
  };
  const staged = join(root, 'success');
  await stageZaiEvidence(staged, { ...options, getResponse: fetchWith() });
  const receipt = trustedZaiPricingEvidence(null, staged).get(sha(price));
  assert.deepEqual(receipt.sources, [sourceFor(price, '2026-12-08')]);
  for (const { id, url } of ZAI_STANDARD_SUPPLEMENTAL) {
    await assert.rejects(
      stageZaiEvidence(join(root, id), { ...options, getResponse: fetchWith(url) }),
      /supplemental evidence changed; review required/,
    );
  }
  for (const [index, url] of [...responses.keys()].entries()) {
    await assert.rejects(
      stageZaiEvidence(join(root, 'date-' + index), { ...options, getResponse: fetchWith(null, url) }),
      /checked dates or response differ/,
    );
  }
});

test('manual repricing with a historical table still checks the current supplementary documents', async (t) => {
  const root = directory(t);
  const current = repriced('1.5');
  const previous = policy(current, '2026-12-08');
  const approval = previous.regionalDisplayPolicy.officialPrimaries[0];
  const { reviewedSourceByModel, reviewedPricingResponses } = policy(fixture).regionalDisplayPolicy.officialPrimaries[0];
  Object.assign(approval.reviewedPricingResponses, reviewedPricingResponses);
  approval.reviewedSourceByModel['glm-5.4'] = reviewedSourceByModel['glm-5.3'];
  const candidate = structuredClone(previous);
  candidate.regionalDisplayPolicy.officialPrimaries[0].reviewedSourceByModel['glm-5.3'] =
    reviewedSourceByModel['glm-5.3'];
  const responses = new Map([
    [ZAI_STANDARD_PRICING_URL, fixture],
    ...ZAI_STANDARD_SUPPLEMENTAL.map(({ id, url }) => [url, support.get(id)]),
  ]);
  const cacheUrl = ZAI_STANDARD_SUPPLEMENTAL[0].url;
  await assert.rejects(
    stageZaiEvidence(join(root, 'manual'), {
      previousPolicy: previous,
      policy: candidate,
      getResponse: async (url) => evidenceResponse(
        url === cacheUrl ? Buffer.concat([responses.get(url), Buffer.from('\n')]) : responses.get(url),
        url,
      ),
    }),
    /supplemental evidence changed; review required/,
  );
});

test('a failed Pages deployment still allows a follow-up review to load approved business-base evidence', async (t) => {
  const root = directory(t);
  const earlier = repriced('1.6');
  const current = repriced('1.7');
  const staged = join(root, 'evidence');
  await stageZaiEvidence(staged, {
    policy: policy(current),
    previousPolicy: policy(fixture),
    reviewBase: first,
    basePolicy: policy(earlier),
    checkReceipt: { bytes: current, checks: [checkFor(current)], source: sourceFor(current) },
    readBase: (base, digests) => {
      assert.equal(base, first);
      assert.deepEqual(digests, [sha(earlier)]);
      return [
        {
          digest: sha(earlier),
          bytes: earlier,
          sources: [sourceFor(earlier)],
          runId: '51',
          attempt: '1',
          artifact: 'review-artifact',
        },
      ];
    },
  });
  const stagedShapes = trustedZaiPricingEvidence(policy(fixture), staged);
  assert.ok(stagedShapes.has(sha(earlier)) && stagedShapes.has(sha(current)));
  const receipts = JSON.parse(readFileSync(join(staged, 'evidence.json')));
  assert.equal(
    receipts.find(({ sha256 }) => sha256 === sha(earlier)).from,
    'reviewed-business-base',
  );
});

test('business base evidence uses the review artifact for its exact merged tree', async (t) => {
  const root = directory(t);
  const tested = 'e'.repeat(40);
  const tree = 'f'.repeat(40);
  const producer = {
    number: 57,
    head: { sha: second, ref: 'branch' },
    base: { ref: 'naoshengyun' },
    merge_commit_sha: first,
    merged_at: '2026-12-07T08:00:00Z',
  };
  const digest = sha(fixture);
  writeFileSync(join(root, digest + '.md'), fixture);
  json(join(root, 'evidence.json'), [{ sha256: digest, sources: [sourceFor(fixture)] }]);
  const receipts = await readMergedReviewEvidence(first, [digest], {
    api: async (path) => {
      if (path.endsWith('/pulls')) return [producer];
      if (path.includes('/workflows/'))
        return {
          workflow_runs: [
            {
              path: '.github/workflows/naoshengyun-cny-review.yml',
              event: 'pull_request',
              id: 51,
              head_sha: second,
              head_branch: 'branch',
              head_repository: { full_name: repo },
              run_attempt: 1,
            },
          ],
        };
      if (path.includes('/artifacts'))
        return { artifacts: [{ name: 'cny-review-' + tested + '-1' }] };
      return {
        jobs: [
          {
            id: 100,
            name: 'CNY reviewed build',
            head_sha: second,
            conclusion: 'success',
            steps: [
              'Require the simulated merge of the PR into the business branch',
              'Run price and publication regressions',
              'Build the simulated merge and fixed candidate',
              'Test the built page and the fixed HTTP JSON',
            ].map((name) => ({ name, conclusion: 'success' })),
          },
        ],
      };
    },
    reviewGit: {
      fetch() {},
      isAncestor: () => true,
      revParse: (expression) =>
        expression.endsWith('^{tree}') ? tree : expression.endsWith('^2') ? second : oldHead,
    },
    download: (run, artifact, consume) => {
      assert.equal(run, 51);
      assert.equal(artifact, 'cny-zai-evidence-' + tested + '-1');
      return consume(root);
    },
  });
  assert.deepEqual(receipts[0].bytes, fixture);
  assert.equal(receipts[0].runId, '51');
  assert.deepEqual(receipts[0].sources, [sourceFor(fixture)]);
});

test('a predecessor published with string Z.AI responses is still trusted by digest', () => {
  const legacy = (bytes, body = bytes.toString('utf8')) => {
    const value = policy(bytes);
    value.regionalDisplayPolicy.officialPrimaries[0].reviewedPricingResponses = { [sha(bytes)]: body };
    return value;
  };
  const trusted = trustedZaiPricingEvidence(legacy(fixture));
  assert.equal(trusted.get(sha(fixture)).shapeSha256, zaiPricingShapeSha256(fixture));
  const current = repriced('1.6');
  assert.ok(trustedZaiPricingEvidence(legacy(current)).has(sha(current)));
  assert.throws(
    () => trustedZaiPricingEvidence(legacy(current, repriced('1.7').toString('utf8'))),
    /Unverified Z\.AI pricing evidence body or structure/,
  );
});
