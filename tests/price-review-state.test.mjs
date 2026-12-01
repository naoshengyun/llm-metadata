import assert from 'node:assert/strict';
import test from 'node:test';
import { observePriceReview } from '../scripts/upstream-price-review.mjs';
import { publishPriceReviewState } from '../scripts/price-review-state.mjs';

const repo = 'naoshengyun/llm-metadata';
const sourceSha = 'a'.repeat(40);
const upstreamSha = 'b'.repeat(40);
const env = {
  GITHUB_REPOSITORY: repo,
  GITHUB_REF: 'refs/heads/naoshengyun',
  GITHUB_SHA: sourceSha,
  GITHUB_RUN_ID: '31',
  GITHUB_RUN_ATTEMPT: '1',
  GH_TOKEN: 'test-contents-token',
};
const observation = (observedAt) =>
  observePriceReview(
    null,
    [
      {
        providerId: 'alibaba-cn',
        modelId: 'qwen4-max',
        status: 'missing',
        reason: 'missing-original-CNY',
        endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        selected: false,
        syncable: false,
      },
    ],
    {
      observedAt,
      source: {
        candidateId: '1'.repeat(64),
        sourceSha,
        upstreamSha,
        coverageSha256: 'c'.repeat(64),
      },
      runtime: {
        url: 'https://github.com/' + repo + '/actions/runs/31',
        runId: '31',
        attempt: '1',
      },
    },
  );
const reply = (body, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

test('state publication survives bootstrap, failed-ref retry, idempotence and concurrent advancement', async () => {
  const ref = 'refs/heads/cny-price-review-state';
  const remote = {
    revision: null,
    state: null,
    pending: null,
    writes: 0,
    failNextPatch: false,
    competitor: null,
  };
  const fetchApi = async (raw, options) => {
    const url = new URL(raw);
    const path = url.pathname;
    const method = options.method;
    const api = '/repos/' + repo;
    const body = options.body && JSON.parse(options.body);
    if (path === api + '/git/ref/heads/cny-price-review-state') {
      return remote.revision
        ? reply({ ref, object: { type: 'commit', sha: remote.revision } })
        : reply({}, 404);
    }
    if (path === api + '/contents/price-review.json') {
      assert.equal(url.searchParams.get('ref'), remote.revision);
      return reply({
        path: 'price-review.json',
        encoding: 'base64',
        content: Buffer.from(JSON.stringify(remote.state)).toString('base64'),
      });
    }
    if (path === api + '/git/blobs') {
      remote.pending = JSON.parse(Buffer.from(body.content, 'base64'));
      return reply({ sha: 'e'.repeat(40) }, 201);
    }
    if (path === api + '/git/trees') {
      assert.deepEqual(body.tree, [
        { path: 'price-review.json', mode: '100644', type: 'blob', sha: 'e'.repeat(40) },
      ]);
      return reply({ sha: 'f'.repeat(40) }, 201);
    }
    if (path === api + '/git/commits') {
      assert.deepEqual(body.parents, remote.revision ? [remote.revision] : []);
      return reply({ sha: String(++remote.writes).repeat(40) }, 201);
    }
    if (path === api + '/git/refs/heads/cny-price-review-state' && method === 'PATCH') {
      assert.equal(body.force, false);
      if (remote.failNextPatch) {
        remote.failNextPatch = false;
        return reply({}, 500);
      }
      if (remote.competitor) {
        remote.revision = '9'.repeat(40);
        remote.state = remote.competitor;
        remote.competitor = null;
        return reply({}, 422);
      }
      remote.revision = body.sha;
      remote.state = remote.pending;
      return reply({ ref, object: { sha: remote.revision } });
    }
    if (path === api + '/git/refs' && method === 'POST') {
      assert.equal(body.ref, ref);
      assert.equal(remote.revision, null);
      remote.revision = body.sha;
      remote.state = remote.pending;
      return reply({ ref, object: { sha: remote.revision } }, 201);
    }
    throw Error('Unexpected fixture operation: ' + method + ' ' + path);
  };
  const options = { env, fetchApi };
  const first = observation('2026-12-01T01:00:00Z');
  assert.equal(await publishPriceReviewState(first, options), '1'.repeat(40));
  assert.equal(await publishPriceReviewState(first, options), '1'.repeat(40));
  const sameSecondRetry = {
    ...first,
    runtime: { ...first.runtime, attempt: '2' },
  };
  assert.equal(
    await publishPriceReviewState(sameSecondRetry, {
      env: { ...env, GITHUB_RUN_ATTEMPT: '2' },
      fetchApi,
    }),
    '1'.repeat(40),
  );
  assert.equal(remote.writes, 1);

  const second = observation('2026-12-01T02:00:00Z');
  remote.failNextPatch = true;
  const successfulRevision = remote.revision;
  await assert.rejects(
    publishPriceReviewState(second, options),
    /advance price review state ref failed/,
  );
  assert.equal(remote.revision, successfulRevision);
  assert.deepEqual(remote.state, first);
  const retryRevision = await publishPriceReviewState(second, options);
  assert.equal(remote.revision, retryRevision);
  assert.deepEqual(remote.state, second);
  assert.equal(await publishPriceReviewState(second, options), retryRevision);

  const third = observation('2026-12-01T03:00:00Z');
  remote.competitor = second;
  await assert.rejects(
    publishPriceReviewState(third, options),
    /advance price review state ref failed/,
  );
  assert.equal(remote.revision, '9'.repeat(40));
  assert.deepEqual(remote.state, second);
  const afterCompetitor = await publishPriceReviewState(third, options);
  assert.equal(remote.revision, afterCompetitor);
  assert.deepEqual(remote.state, third);
});
