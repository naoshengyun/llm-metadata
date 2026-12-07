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
  trustedZaiPricingShapes,
} from '../scripts/zai-price-evidence.mjs';
import {
  zaiPricingShapeSha256,
  ZAI_STANDARD_PRICE_LIST,
  ZAI_STANDARD_PRICING_URL,
} from '../scripts/official-sources/zai-international-standard.mjs';

const repo = 'naoshengyun/llm-metadata';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (path, object) => writeFileSync(path, JSON.stringify(object));
const fixture = gunzipSync(
  readFileSync(new URL('./fixtures/official-check/zai-2026-12-04.gz', import.meta.url)),
);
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
  const file = 'responses/zai-international-standard.body';
  const pricing = { file, status: 200, sha256: sha(fixture), finalUrl: ZAI_STANDARD_PRICING_URL };
  json(join(root, 'result', 'official-check.json'), {
    publishedVersion: { sourceSha: oldHead },
    responses: { 'zai-international-standard': pricing },
    changes: [{ evidence: pricing }],
  });
  writeFileSync(join(root, 'result', file), fixture);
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

test('a failed Pages deployment still allows a follow-up review to load approved business-base evidence', async (t) => {
  const root = directory(t);
  const repriced = (price) =>
    Buffer.from(
      fixture.toString().replace('| GLM-5.3 | \\$1.4 |', '| GLM-5.3 | \\$' + price + ' |'),
    );
  const earlier = repriced('1.6');
  const current = repriced('1.7');
  const policy = (bytes) => ({
    regionalDisplayPolicy: {
      officialPrimaries: [
        {
          providerId: 'zai',
          priceList: ZAI_STANDARD_PRICE_LIST,
          reviewedPricingResponses: {
            [sha(bytes)]: {
              body: bytes.toString('utf8'),
              shapeSha256: zaiPricingShapeSha256(bytes),
            },
          },
        },
      ],
    },
  });
  const staged = join(root, 'evidence');
  await stageZaiEvidence(staged, {
    policy: policy(current),
    previousPolicy: policy(fixture),
    reviewBase: first,
    basePolicy: policy(earlier),
    checkResponse: current,
    readBase: (base, digests) => {
      assert.equal(base, first);
      assert.deepEqual(digests, [sha(earlier)]);
      return [
        {
          digest: sha(earlier),
          bytes: earlier,
          runId: '51',
          attempt: '1',
          artifact: 'review-artifact',
        },
      ];
    },
  });
  const stagedShapes = trustedZaiPricingShapes(policy(fixture), staged);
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
});
