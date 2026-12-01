import assert from 'node:assert/strict';
import test from 'node:test';
import {
  observePriceReview,
  priceReviewStateSha256,
  priceReviewSummary,
  validatePriceReviewObservation,
} from '../scripts/upstream-price-review.mjs';

const ENDPOINT = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const qwen = (status = 'missing', reason = 'missing-original-CNY') => ({
  providerId: 'alibaba-cn',
  modelId: 'qwen4-max',
  status,
  reason,
  endpoint: ENDPOINT,
  selected: status === 'selected',
  syncable: status === 'selected',
  upstreamPrice: { endpoint: ENDPOINT, sourceCurrency: 'USD' },
  quoteIds: ['aggregated-official-quote-a', 'aggregated-upstream-quote-b'],
});
const context = (observedAt, previous = null, revision = '0'.repeat(40)) => ({
  observedAt,
  source: {
    candidateId: '1'.repeat(64),
    sourceSha: 'a'.repeat(40),
    upstreamSha: 'b'.repeat(40),
    coverageSha256: 'c'.repeat(64),
  },
  runtime: {
    url: 'https://github.com/naoshengyun/llm-metadata/actions/runs/31',
    runId: '31',
    attempt: '1',
  },
  ledger: previous
    ? { revision, stateSha256: priceReviewStateSha256(previous) }
    : { revision: null, stateSha256: null },
  artifact: { name: 'cny-upstream-check-31-1' },
});

test('persistent observations distinguish bootstrap, ongoing, closed and reopened without repeated events', () => {
  const first = observePriceReview(null, [qwen()], context('2026-12-01T01:00:00Z'));
  assert.deepEqual(first.summary, { open: 1, new: 1, reopened: 0, closed: 0 });
  assert.equal(first.open[0].transition, 'new');
  assert.equal(first.open[0].newSincePrevious, true);
  assert.equal(first.open[0].id, JSON.stringify(['alibaba-cn', 'qwen4-max', ENDPOINT]));
  assert.equal(first.closed.length, 0);
  assert.equal(validatePriceReviewObservation(first), first);

  const repeated = observePriceReview(first, [qwen()], context('2026-12-01T02:00:00Z', first));
  assert.deepEqual(repeated.summary, { open: 1, new: 0, reopened: 0, closed: 0 });
  assert.equal(repeated.open[0].transition, 'ongoing');
  assert.equal(repeated.open[0].since, first.open[0].since);
  assert.deepEqual(repeated.changes, { new: [], reopened: [], closed: [] });

  const resolved = observePriceReview(
    repeated,
    [qwen('deferred', 'approved-deferred-model')],
    context('2026-12-01T03:00:00Z', repeated),
  );
  assert.deepEqual(resolved.summary, { open: 0, new: 0, reopened: 0, closed: 1 });
  assert.equal(resolved.closed[0].resolution, 'deferred');
  assert.equal(resolved.closed[0].previousReason, 'missing-original-CNY');

  const settled = observePriceReview(
    resolved,
    [qwen('deferred', 'approved-deferred-model')],
    context('2026-12-01T04:00:00Z', resolved),
  );
  assert.deepEqual(settled.summary, { open: 0, new: 0, reopened: 0, closed: 0 });
  assert.equal(settled.closed.length, 1);

  const reopened = observePriceReview(settled, [qwen()], context('2026-12-01T05:00:00Z', settled));
  assert.deepEqual(reopened.summary, { open: 1, new: 0, reopened: 1, closed: 0 });
  assert.equal(reopened.open[0].transition, 'reopened');
  assert.equal(reopened.open[0].reopened, true);
  assert.equal(reopened.closed.length, 0);
});

test('malformed coverage and duplicate tuples fail before an old gap can be misclosed', () => {
  const previous = observePriceReview(null, [qwen()], context('2026-12-01T01:00:00Z'));
  assert.throws(
    () =>
      observePriceReview(
        previous,
        [{ modelId: 'qwen4-max', status: 'missing' }],
        context('2026-12-01T02:00:00Z', previous),
      ),
    /providerId/,
  );
  assert.throws(
    () =>
      observePriceReview(
        previous,
        [{ id: 'legacy-incomplete-row' }],
        context('2026-12-01T02:00:00Z', previous),
      ),
    /providerId/,
  );
  assert.throws(
    () => observePriceReview(previous, [qwen(), qwen()], context('2026-12-01T02:00:00Z', previous)),
    /Duplicate price review identity/,
  );
  assert.throws(
    () =>
      observePriceReview(
        previous,
        [{ ...qwen(), endpoint: 7 }],
        context('2026-12-01T02:00:00Z', previous),
      ),
    /endpoint/,
  );
  const malformedPrevious = {
    ...previous,
    open: [{ ...previous.open[0], providerId: '' }],
  };
  assert.throws(
    () => observePriceReview(malformedPrevious, [], context('2026-12-01T02:00:00Z', previous)),
    /providerId/,
  );
});

test('unknown statuses and inconsistent transition collections are rejected', () => {
  const previous = observePriceReview(null, [qwen()], context('2026-12-01T01:00:00Z'));
  assert.throws(
    () =>
      observePriceReview(
        previous,
        [{ ...qwen(), status: 'misssing' }],
        context('2026-12-01T02:00:00Z', previous),
      ),
    /status/,
  );

  const ongoing = observePriceReview(previous, [qwen()], context('2026-12-01T02:00:00Z', previous));
  const wrongNew = structuredClone(ongoing);
  wrongNew.changes.new = [structuredClone(wrongNew.open[0])];
  wrongNew.summary.new = 1;
  assert.throws(() => validatePriceReviewObservation(wrongNew), /changes\.new|transition|summary/);

  const omittedNew = structuredClone(previous);
  omittedNew.changes.new = [];
  omittedNew.summary.new = 0;
  assert.throws(
    () => validatePriceReviewObservation(omittedNew),
    /changes\.new|transition|summary/,
  );

  const extraClosed = structuredClone(previous);
  extraClosed.changes.closed = [
    structuredClone(
      extraClosed.closed[0] ?? {
        ...extraClosed.open[0],
        previousReason: extraClosed.open[0].reason,
        resolution: 'deferred',
        reason: 'approved',
        closedAt: extraClosed.observedAt,
      },
    ),
  ];
  extraClosed.summary.closed = 1;
  assert.throws(
    () => validatePriceReviewObservation(extraClosed),
    /changes\.closed|closed|summary/,
  );
});

test('transition events consume every expected identity exactly once', () => {
  const other = { ...qwen(), modelId: 'qwen4-max-plus' };
  const first = observePriceReview(null, [qwen(), other], context('2026-12-01T01:00:00Z'));
  assert.equal(first.changes.new.length, 2);
  const duplicate = structuredClone(first);
  duplicate.changes.new[1] = structuredClone(duplicate.changes.new[0]);
  assert.throws(
    () => validatePriceReviewObservation(duplicate),
    /changes\.new.*(duplicate|omitted|extra)|duplicate.*changes\.new/i,
  );
  assert.throws(
    () =>
      observePriceReview(duplicate, [qwen(), other], context('2026-12-01T02:00:00Z', duplicate)),
    /changes\.new|duplicate|omitted|extra/i,
  );
});

test('open gaps cannot start after their own observation', () => {
  const first = observePriceReview(null, [qwen()], context('2026-12-01T01:00:00Z'));
  const ongoing = observePriceReview(first, [qwen()], context('2026-12-01T02:00:00Z', first));
  const future = structuredClone(ongoing);
  future.open[0].since = '2099-01-01T00:00:00Z';
  assert.throws(() => validatePriceReviewObservation(future), /open-gap|since|observation/i);
  assert.throws(
    () => observePriceReview(future, [qwen()], context('2026-12-01T03:00:00Z', future)),
    /open-gap|since|observation/i,
  );

  for (const since of [first.observedAt, ongoing.observedAt]) {
    const valid = structuredClone(ongoing);
    valid.open[0].since = since;
    const closed = observePriceReview(
      valid,
      [qwen('deferred', 'approved-deferred-model')],
      context('2026-12-01T03:00:00Z', valid),
    );
    assert.equal(closed.summary.closed, 1);
    assert.equal(closed.closed[0].since, since);
  }
});

test('closed history requires a legal resolution and chronological timestamps', () => {
  const first = observePriceReview(null, [qwen()], context('2026-12-01T01:00:00Z'));
  const resolved = observePriceReview(
    first,
    [qwen('deferred', 'approved-deferred-model')],
    context('2026-12-01T02:00:00Z', first),
  );
  const invalidResolution = structuredClone(resolved);
  invalidResolution.closed[0].resolution = 'missing';
  assert.throws(() => validatePriceReviewObservation(invalidResolution), /resolution/i);

  const closedBeforeOpening = structuredClone(resolved);
  closedBeforeOpening.closed[0].closedAt = '2026-11-30T00:00:00Z';
  assert.throws(() => validatePriceReviewObservation(closedBeforeOpening), /closedAt|timestamp/i);

  const closedAfterObservation = structuredClone(resolved);
  closedAfterObservation.closed[0].closedAt = '2026-12-01T03:00:00Z';
  assert.throws(() => validatePriceReviewObservation(closedAfterObservation), /closedAt|observed/i);

  assert.throws(
    () =>
      observePriceReview(
        invalidResolution,
        [qwen('deferred', 'approved-deferred-model')],
        context('2026-12-01T03:00:00Z', invalidResolution),
      ),
    /resolution/i,
  );
});

test('tuple identities preserve regions and cannot collide through display slash joining', () => {
  const rows = [
    qwen(),
    { ...qwen(), endpoint: 'https://example.com/another-region' },
    { ...qwen(), providerId: 'alibaba' },
    { ...qwen(), providerId: 'a/b', modelId: 'c', endpoint: 'https://example.com' },
    { ...qwen(), providerId: 'a', modelId: 'b/c', endpoint: 'https://example.com' },
  ];
  const observed = observePriceReview(null, rows, context('2026-12-01T01:00:00Z'));
  assert.equal(observed.open.length, 5);
  assert.equal(new Set(observed.open.map((gap) => gap.id)).size, 5);
  assert.equal(observed.open.filter((gap) => gap.modelId === 'qwen4-max').length, 3);
});

test('next steps distinguish domestic CNY evidence from international non-cache models', () => {
  const international = {
    providerId: 'mistral',
    modelId: 'voxtral-mini-latest',
    status: 'missing',
    reason: 'missing-cost',
    endpoint: 'https://api.mistral.ai/v1',
    upstreamPrice: { sourceCurrency: 'EUR', endpoint: 'https://api.mistral.ai/v1' },
  };
  const observed = observePriceReview(
    null,
    [qwen(), international],
    context('2026-12-01T01:00:00Z'),
  );
  const domestic = observed.open.find((gap) => gap.modelId === 'qwen4-max');
  const foreign = observed.open.find((gap) => gap.modelId === 'voxtral-mini-latest');
  assert.match(domestic.nextStep, /原始 CNY/);
  assert.match(domestic.nextStep, /缓存计量/);
  assert.match(foreign.nextStep, /原始 EUR/);
  assert.match(foreign.nextStep, /不附加强求缓存/);
  assert.match(foreign.nextStep, /New API/);
});

test('PR projections are byte-bounded and retain omitted counts and the stable full-list URL', () => {
  const rows = Array.from({ length: 100 }, (_, index) => ({
    ...qwen(),
    modelId: 'model-' + String(index).padStart(3, '0'),
  }));
  const observed = observePriceReview(null, rows, context('2026-12-01T01:00:00Z'));
  const projected = priceReviewSummary(observed);
  assert.equal(projected.totalOpen, 100);
  assert.equal(projected.new, 100);
  assert.equal(projected.open.length + projected.omittedOpen, 100);
  assert.ok(projected.omittedOpen > 0);
  assert.ok(Buffer.byteLength(JSON.stringify(projected)) < 20_000);
  assert.match(projected.stableUrl, /cny-price-review-state\/price-review\.json/);
});
