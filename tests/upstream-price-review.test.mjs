import assert from 'node:assert/strict';
import test from 'node:test';
import { priceReviewGaps } from '../scripts/upstream-price-review.mjs';

const ENDPOINT = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const qwen = (status = 'missing', reason = 'missing-original-CNY') => ({
  providerId: 'alibaba-cn',
  modelId: 'qwen4-max',
  status,
  reason,
  endpoint: ENDPOINT,
  selectedQuoteId: status === 'selected' ? 'official-qwen4-max' : null,
  syncable: status === 'selected',
  upstreamPrice: { endpoint: ENDPOINT },
});

test('qwen4-max and every current missing identity remain tracked until resolved', () => {
  const after = [
    qwen(),
    {
      providerId: 'openai',
      modelId: 'held',
      status: 'deferred',
      reason: 'approved-deferred-model',
    },
    { providerId: 'sarvam', modelId: 'wrong-currency', status: 'excluded', reason: 'INR' },
    { providerId: 'google', modelId: 'retired', status: 'deprecated', reason: 'model-deprecated' },
  ];
  const first = priceReviewGaps([], after);
  assert.equal(first.open.length, 1);
  assert.deepEqual(first.closed, []);
  const [gap] = first.open;
  assert.equal(gap.status, 'open');
  assert.equal(gap.providerId, 'alibaba-cn');
  assert.equal(gap.modelId, 'qwen4-max');
  assert.equal(gap.endpoint, ENDPOINT);
  assert.equal(gap.reason, 'missing-original-CNY');
  assert.equal(gap.newSincePrevious, true);
  assert.match(gap.nextStep, /官方原始 CNY 原价/);
  assert.match(gap.nextStep, /New API/);
  assert.match(gap.id, /alibaba-cn\/qwen4-max/);

  const repeated = priceReviewGaps(after, after);
  assert.equal(repeated.open.length, 1);
  assert.equal(repeated.open[0].id, gap.id);
  assert.equal(repeated.open[0].newSincePrevious, false);
  assert.deepEqual(repeated.closed, []);
  assert.deepEqual(repeated, priceReviewGaps(after, after));
});

test('resolved gaps close once and deferred or excluded identities stay independent', () => {
  const before = [qwen()];
  const selected = priceReviewGaps(before, [qwen('selected', null)]);
  assert.deepEqual(selected.open, []);
  assert.equal(selected.closed.length, 1);
  assert.equal(selected.closed[0].status, 'closed');
  assert.equal(selected.closed[0].resolution, 'selected');
  assert.equal(selected.closed[0].previousReason, 'missing-original-CNY');

  const deferred = priceReviewGaps(before, [qwen('deferred', 'approved-deferred-model')]);
  assert.deepEqual(deferred.open, []);
  assert.equal(deferred.closed[0].resolution, 'deferred');
  assert.equal(deferred.closed[0].reason, 'approved-deferred-model');

  const excluded = priceReviewGaps(before, [qwen('excluded', 'source-currency-correction')]);
  assert.equal(excluded.closed[0].resolution, 'excluded');

  const settled = priceReviewGaps(
    [qwen('deferred', 'approved-deferred-model')],
    [qwen('deferred', 'approved-deferred-model')],
  );
  assert.deepEqual(settled, { open: [], closed: [] });

  const removed = priceReviewGaps(before, []);
  assert.equal(removed.closed[0].resolution, 'catalog-removed');
});

test('duplicate provider, model and endpoint identities fail closed instead of hiding a gap', () => {
  assert.throws(() => priceReviewGaps([], [qwen(), qwen()]), /Duplicate price review identity/);
});
