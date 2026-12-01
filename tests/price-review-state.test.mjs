import assert from 'node:assert/strict';
import test from 'node:test';
import { observePriceReview, priceReviewStateSha256 } from '../scripts/upstream-price-review.mjs';
import { publishPriceReviewState } from '../scripts/price-review-state.mjs';

const repo = 'naoshengyun/llm-metadata';
const sourceA = 'a'.repeat(40);
const sourceB = 'd'.repeat(40);
const upstreamSha = 'b'.repeat(40);
const qwen = {
  providerId: 'alibaba-cn',
  modelId: 'qwen4-max',
  status: 'missing',
  reason: 'missing-original-CNY',
  endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  selected: false,
  syncable: false,
};
const reply = (body, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

function observation(previous, models, { time, sourceSha, runId, attempt, revision }) {
  return observePriceReview(previous, models, {
    observedAt: time,
    source: { candidateId: '1'.repeat(64), sourceSha, upstreamSha, coverageSha256: 'c'.repeat(64) },
    runtime: { url: 'https://github.com/' + repo + '/actions/runs/' + runId, runId, attempt },
    ledger: previous
      ? { revision, stateSha256: priceReviewStateSha256(previous) }
      : { revision: null, stateSha256: null },
    artifact: { name: 'cny-upstream-check-' + runId + '-' + attempt },
  });
}

function remoteFixture(initial = {}) {
  const remote = {
    businessSha: sourceA,
    revision: null,
    state: null,
    pending: null,
    writes: 0,
    mutations: [],
    failNextPatch: false,
    competitor: null,
    advanceBusinessOnCommit: null,
    advanceBusinessOnRef: null,
    ...initial,
  };
  const fetchApi = async (raw, options) => {
    const url = new URL(raw);
    const path = url.pathname;
    const method = options.method;
    const api = '/repos/' + repo;
    const body = options.body && JSON.parse(options.body);
    if (path === api + '/git/ref/heads/naoshengyun') {
      return reply({
        ref: 'refs/heads/naoshengyun',
        object: { type: 'commit', sha: remote.businessSha },
      });
    }
    if (path === api + '/git/ref/heads/cny-price-review-state') {
      return remote.revision
        ? reply({
            ref: 'refs/heads/cny-price-review-state',
            object: { type: 'commit', sha: remote.revision },
          })
        : reply({}, 404);
    }
    if (path === api + '/contents/price-review.json') {
      assert.equal(url.searchParams.get('ref'), remote.revision);
      return reply({
        path: 'price-review.json',
        encoding: 'base64',
        content: Buffer.from(JSON.stringify(remote.state) + '\n').toString('base64'),
      });
    }
    if (path === api + '/git/blobs') {
      remote.mutations.push('blob');
      remote.pending = JSON.parse(Buffer.from(body.content, 'base64'));
      return reply({ sha: 'e'.repeat(40) }, 201);
    }
    if (path === api + '/git/trees') {
      remote.mutations.push('tree');
      assert.deepEqual(body.tree, [
        { path: 'price-review.json', mode: '100644', type: 'blob', sha: 'e'.repeat(40) },
      ]);
      return reply({ sha: 'f'.repeat(40) }, 201);
    }
    if (path === api + '/git/commits') {
      remote.mutations.push('commit');
      assert.deepEqual(body.parents, remote.revision ? [remote.revision] : []);
      if (remote.advanceBusinessOnCommit) remote.businessSha = remote.advanceBusinessOnCommit;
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
      if (remote.advanceBusinessOnRef) remote.businessSha = remote.advanceBusinessOnRef;
      remote.mutations.push('ref');
      remote.revision = body.sha;
      remote.state = remote.pending;
      return reply({ ref: 'refs/heads/cny-price-review-state', object: { sha: remote.revision } });
    }
    if (path === api + '/git/refs' && method === 'POST') {
      assert.equal(body.ref, 'refs/heads/cny-price-review-state');
      assert.equal(remote.revision, null);
      if (remote.advanceBusinessOnRef) remote.businessSha = remote.advanceBusinessOnRef;
      remote.mutations.push('ref');
      remote.revision = body.sha;
      remote.state = remote.pending;
      return reply(
        { ref: 'refs/heads/cny-price-review-state', object: { sha: remote.revision } },
        201,
      );
    }
    throw Error('Unexpected fixture operation: ' + method + ' ' + path);
  };
  return { remote, fetchApi };
}

function options(obs, fetchApi, models, overrides = {}) {
  return {
    env: {
      GITHUB_REPOSITORY: repo,
      GITHUB_REF: 'refs/heads/naoshengyun',
      GITHUB_SHA: obs.source.sourceSha,
      GITHUB_RUN_ID: 'consumer-run-id-is-not-producer',
      GITHUB_RUN_ATTEMPT: '99',
      PRICE_REVIEW_PRODUCER_RUN_ID: obs.runtime.runId,
      PRICE_REVIEW_PRODUCER_ATTEMPT: obs.runtime.attempt,
      PRICE_REVIEW_ARTIFACT_NAME: obs.artifact.name,
      GH_TOKEN: 'test-contents-token',
      ...overrides,
    },
    fetchApi,
    currentModels: models,
  };
}

test('publication binds business source, exact predecessor and full transitions across rerun and closure', async () => {
  const { remote, fetchApi } = remoteFixture();
  const first = observation(null, [qwen], {
    time: '2026-12-01T01:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '1',
  });
  const firstCommit = await publishPriceReviewState(first, options(first, fetchApi, [qwen]));
  assert.equal(firstCommit, '1'.repeat(40));
  assert.equal(await publishPriceReviewState(first, options(first, fetchApi, [qwen])), firstCommit);
  assert.equal(remote.writes, 1);

  const sameSecondRetry = {
    ...first,
    runtime: { ...first.runtime, attempt: '2' },
    artifact: { name: 'cny-upstream-check-31-2' },
  };
  assert.equal(
    await publishPriceReviewState(sameSecondRetry, options(sameSecondRetry, fetchApi, [qwen])),
    firstCommit,
  );
  assert.equal(remote.writes, 1);

  remote.businessSha = sourceB;
  const resolved = observation(first, [], {
    time: '2026-12-01T02:00:00Z',
    sourceSha: sourceB,
    runId: '32',
    attempt: '1',
    revision: firstCommit,
  });
  const resolvedCommit = await publishPriceReviewState(resolved, options(resolved, fetchApi, []));
  assert.equal(remote.state.summary.closed, 1);

  const stale = observation(resolved, [qwen], {
    time: '2026-12-01T03:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '2',
    revision: resolvedCommit,
  });
  const mutations = remote.mutations.length;
  await assert.rejects(
    publishPriceReviewState(stale, options(stale, fetchApi, [qwen])),
    /business|source/i,
  );
  assert.equal(remote.mutations.length, mutations);
  assert.equal(remote.state.summary.reopened, 0);

  remote.businessSha = sourceA;
  const wrongPredecessor = observation(first, [qwen], {
    time: '2026-12-01T03:00:00Z',
    sourceSha: sourceA,
    runId: '33',
    attempt: '1',
    revision: firstCommit,
  });
  await assert.rejects(
    publishPriceReviewState(wrongPredecessor, options(wrongPredecessor, fetchApi, [qwen])),
    /predecessor|recompute/i,
  );
  assert.equal(remote.revision, resolvedCommit);
  assert.equal(remote.state.summary.closed, 1);

  const reopened = observation(resolved, [qwen], {
    time: '2026-12-01T03:00:00Z',
    sourceSha: sourceA,
    runId: '33',
    attempt: '1',
    revision: resolvedCommit,
  });
  await publishPriceReviewState(reopened, options(reopened, fetchApi, [qwen]));
  assert.equal(remote.state.summary.reopened, 1);
});

test('conditional update rejects a moved predecessor instead of adopting its latest parent', async () => {
  const first = observation(null, [qwen], {
    time: '2026-12-01T01:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '1',
  });
  const firstCommit = '1'.repeat(40);
  const resolved = observation(first, [], {
    time: '2026-12-01T02:00:00Z',
    sourceSha: sourceA,
    runId: '32',
    attempt: '1',
    revision: firstCommit,
  });
  const resolvedCommit = '2'.repeat(40);
  const { remote, fetchApi } = remoteFixture({ revision: resolvedCommit, state: resolved });
  const reopened = observation(resolved, [qwen], {
    time: '2026-12-01T03:00:00Z',
    sourceSha: sourceA,
    runId: '33',
    attempt: '1',
    revision: resolvedCommit,
  });

  remote.failNextPatch = true;
  await assert.rejects(
    publishPriceReviewState(reopened, options(reopened, fetchApi, [qwen])),
    /advance price review state ref failed/,
  );
  assert.equal(remote.revision, resolvedCommit);
  await publishPriceReviewState(reopened, options(reopened, fetchApi, [qwen]));
  assert.equal(remote.state.summary.reopened, 1);

  const competitor = observation(reopened, [], {
    time: '2026-12-01T04:00:00Z',
    sourceSha: sourceA,
    runId: '34',
    attempt: '1',
    revision: '3'.repeat(40),
  });
  const next = observation(reopened, [qwen], {
    time: '2026-12-01T04:00:00Z',
    sourceSha: sourceA,
    runId: '34',
    attempt: '1',
    revision: '3'.repeat(40),
  });
  remote.revision = '3'.repeat(40);
  remote.state = reopened;
  remote.competitor = competitor;
  await assert.rejects(
    publishPriceReviewState(next, options(next, fetchApi, [qwen])),
    /advance price review state ref failed/,
  );
  assert.equal(remote.revision, '9'.repeat(40));
  assert.deepEqual(remote.state, competitor);
  await assert.rejects(
    publishPriceReviewState(next, options(next, fetchApi, [qwen])),
    /predecessor|recompute/i,
  );
  assert.equal(remote.revision, '9'.repeat(40));

  const recomputed = observation(competitor, [qwen], {
    time: '2026-12-01T05:00:00Z',
    sourceSha: sourceA,
    runId: '35',
    attempt: '1',
    revision: '9'.repeat(40),
  });
  await publishPriceReviewState(recomputed, options(recomputed, fetchApi, [qwen]));
  assert.equal(remote.state.summary.reopened, 1);
});

test('business advancement during publication stops the state update before the ref write', async () => {
  const first = observation(null, [qwen], {
    time: '2026-12-01T01:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '1',
  });
  const firstCommit = '1'.repeat(40);
  const { remote, fetchApi } = remoteFixture({ revision: firstCommit, state: first });
  const next = observation(first, [], {
    time: '2026-12-01T02:00:00Z',
    sourceSha: sourceA,
    runId: '32',
    attempt: '1',
    revision: firstCommit,
  });
  remote.advanceBusinessOnCommit = sourceB;
  await assert.rejects(
    publishPriceReviewState(next, options(next, fetchApi, [])),
    /business|source/i,
  );
  assert.equal(remote.revision, firstCommit);
  assert.deepEqual(remote.state, first);
});

test('business advancement after the last source read is recorded without a cross-ref rollback claim', async () => {
  const first = observation(null, [qwen], {
    time: '2026-12-01T01:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '1',
  });
  const firstCommit = '1'.repeat(40);
  const { remote, fetchApi } = remoteFixture({ revision: firstCommit, state: first });
  const next = observation(first, [], {
    time: '2026-12-01T02:00:00Z',
    sourceSha: sourceA,
    runId: '32',
    attempt: '1',
    revision: firstCommit,
  });
  remote.advanceBusinessOnRef = sourceB;
  const commit = await publishPriceReviewState(next, options(next, fetchApi, []));
  assert.equal(remote.revision, commit);
  assert.equal(remote.businessSha, sourceB);
  assert.equal(remote.state.source.sourceSha, sourceA);
  assert.equal(remote.state.summary.closed, 1);
});

test('invalid predecessor events and closed history cannot continue or write state', async () => {
  const other = { ...qwen, modelId: 'qwen4-max-plus' };
  const first = observation(null, [qwen, other], {
    time: '2026-12-01T01:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '1',
  });
  const duplicate = structuredClone(first);
  duplicate.changes.new[1] = structuredClone(duplicate.changes.new[0]);
  const duplicateNext = observation(first, [qwen, other], {
    time: '2026-12-01T02:00:00Z',
    sourceSha: sourceA,
    runId: '32',
    attempt: '1',
    revision: '1'.repeat(40),
  });
  duplicateNext.ledger.stateSha256 = priceReviewStateSha256(duplicate);

  const closed = {
    id: JSON.stringify(['alibaba-cn', 'other', qwen.endpoint]),
    providerId: 'alibaba-cn',
    modelId: 'other',
    endpoint: qwen.endpoint,
    previousReason: 'missing-cost',
    resolution: 'missing',
    reason: null,
    since: '2026-11-30T00:00:00Z',
    closedAt: '2026-11-29T00:00:00Z',
  };
  const badHistory = structuredClone(first);
  badHistory.closed = [closed];
  const historyNext = observation(first, [qwen, other], {
    time: '2026-12-01T02:00:00Z',
    sourceSha: sourceA,
    runId: '32',
    attempt: '1',
    revision: '1'.repeat(40),
  });
  historyNext.closed = [closed];
  historyNext.ledger.stateSha256 = priceReviewStateSha256(badHistory);

  for (const [state, next, models] of [
    [duplicate, duplicateNext, [qwen, other]],
    [badHistory, historyNext, [qwen, other]],
  ]) {
    const { remote, fetchApi } = remoteFixture({ revision: '1'.repeat(40), state });
    await assert.rejects(
      publishPriceReviewState(next, options(next, fetchApi, models)),
      /changes|duplicate|resolution|closed|transition|predecessor/i,
    );
    assert.equal(remote.mutations.length, 0);
    assert.equal(remote.revision, '1'.repeat(40));
    assert.deepEqual(remote.state, state);
  }
});

test('future ongoing predecessor cannot write, while earlier and equal openings close legally', async () => {
  const first = observation(null, [qwen], {
    time: '2026-12-01T01:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '1',
  });
  const ongoing = observation(first, [qwen], {
    time: '2026-12-01T02:00:00Z',
    sourceSha: sourceA,
    runId: '32',
    attempt: '1',
    revision: '1'.repeat(40),
  });
  const future = structuredClone(ongoing);
  future.open[0].since = '2099-01-01T00:00:00Z';
  const next = observation(ongoing, [qwen], {
    time: '2026-12-01T03:00:00Z',
    sourceSha: sourceA,
    runId: '33',
    attempt: '1',
    revision: '2'.repeat(40),
  });
  next.open[0].since = future.open[0].since;
  next.ledger.stateSha256 = priceReviewStateSha256(future);
  const invalid = remoteFixture({ revision: '2'.repeat(40), state: future });
  await assert.rejects(
    publishPriceReviewState(next, options(next, invalid.fetchApi, [qwen])),
    /open-gap|since|observation/i,
  );
  assert.deepEqual(invalid.remote.mutations, []);
  assert.equal(invalid.remote.revision, '2'.repeat(40));
  assert.deepEqual(invalid.remote.state, future);

  for (const since of [first.observedAt, ongoing.observedAt]) {
    const valid = structuredClone(ongoing);
    valid.open[0].since = since;
    const closing = observation(valid, [], {
      time: '2026-12-01T03:00:00Z',
      sourceSha: sourceA,
      runId: '33',
      attempt: '1',
      revision: '2'.repeat(40),
    });
    const fixture = remoteFixture({ revision: '2'.repeat(40), state: valid });
    await publishPriceReviewState(closing, options(closing, fixture.fetchApi, []));
    assert.equal(fixture.remote.state.summary.closed, 1);
    assert.equal(fixture.remote.state.closed[0].since, since);
  }
});

test('producer attempt, artifact and current full coverage are independently required', async () => {
  const first = observation(null, [qwen], {
    time: '2026-12-01T01:00:00Z',
    sourceSha: sourceA,
    runId: '31',
    attempt: '1',
  });
  const { remote, fetchApi } = remoteFixture();
  await publishPriceReviewState(first, options(first, fetchApi, [qwen]));
  assert.equal(remote.state.artifact.name, 'cny-upstream-check-31-1');

  const other = remoteFixture();
  await assert.rejects(
    publishPriceReviewState(
      first,
      options(first, other.fetchApi, [qwen], { PRICE_REVIEW_PRODUCER_ATTEMPT: '2' }),
    ),
    /attempt/i,
  );
  assert.equal(other.remote.mutations.length, 0);
  await assert.rejects(
    publishPriceReviewState(
      first,
      options(first, other.fetchApi, [qwen], {
        PRICE_REVIEW_ARTIFACT_NAME: 'cny-upstream-check-31-2',
      }),
    ),
    /artifact/i,
  );
  assert.equal(other.remote.mutations.length, 0);
  await assert.rejects(
    publishPriceReviewState(first, options(first, other.fetchApi, [])),
    /observation|transition|coverage/i,
  );
  assert.equal(other.remote.mutations.length, 0);
});
