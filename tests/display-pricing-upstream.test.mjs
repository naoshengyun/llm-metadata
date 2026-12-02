import assert from 'node:assert/strict';
import test from 'node:test';
import {
  selectMissingOriginalCnyDisplayEntry,
  selectedUpstreamDisplayEntries,
} from '../scripts/check-display-pricing.mjs';

const quoteId = 'upstream:openai:gpt-test:USD';
const replacementId = 'upstream:openai:gpt-wrong:USD';
const entry = (id = quoteId) => ({
  quoteId: id,
  sourceRecordId: 'upstream:' + id,
  selected: true,
  syncable: true,
});
const catalog = () => ({
  openai: {
    id: 'openai',
    models: {
      'gpt-test': {
        pricing_view: { groups: [{ quotes: [entry()] }] },
      },
    },
  },
});

test('selected upstream browser expectations reject omissions and wrong replacements', () => {
  const selected = { 'gpt-test': quoteId };
  assert.deepEqual(
    selectedUpstreamDisplayEntries(catalog(), selected).map(({ providerId, modelId, quote }) => ({
      providerId,
      modelId,
      quoteId: quote.quoteId,
    })),
    [{ providerId: 'openai', modelId: 'gpt-test', quoteId }],
  );

  const missing = catalog();
  missing.openai.models['gpt-test'].pricing_view.groups = [];
  assert.throws(() => selectedUpstreamDisplayEntries(missing, selected), /gpt-test/);

  const wrong = catalog();
  wrong.openai.models['gpt-test'].pricing_view.groups[0].quotes = [entry(replacementId)];
  assert.throws(() => selectedUpstreamDisplayEntries(wrong, selected), /gpt-test|gpt-wrong/);

  const wrongSource = catalog();
  wrongSource.openai.models['gpt-test'].pricing_view.groups[0].quotes[0].sourceRecordId =
    'upstream:' + replacementId;
  assert.throws(() => selectedUpstreamDisplayEntries(wrongSource, selected), /sourceRecordId/);

  const unselected = catalog();
  unselected.openai.models['gpt-test'].pricing_view.groups[0].quotes[0].selected = false;
  assert.throws(() => selectedUpstreamDisplayEntries(unselected, selected), /Selected|Syncable/);
});

test('missing-original-CNY browser selection uses independent coverage and current directory identity', () => {
  const current = catalog();
  current.alibaba = { id: 'alibaba', models: {} };
  current.openai.models['gpt-current'] = { id: 'gpt-current' };
  const row = (providerId, modelId, reason = 'missing-original-CNY') => ({
    providerId,
    modelId,
    status: 'missing',
    reason,
  });
  const coverage = {
    models: [
      row('openai', 'gpt-removed'),
      row('openai', 'gpt-current', 'approved-deferred-evidence'),
      row('openai', 'gpt-current'),
    ],
  };
  assert.deepEqual(selectMissingOriginalCnyDisplayEntry(current, coverage), {
    providerId: 'openai',
    modelId: 'gpt-current',
    controlled: false,
  });
});

test('missing-original-CNY browser selection supplies a controlled fixture when the real catalog has none', () => {
  const current = catalog();
  const coverage = {
    models: [
      {
        providerId: 'openai',
        modelId: 'gpt-test',
        status: 'missing',
        reason: 'approved-deferred-evidence',
      },
    ],
  };
  assert.deepEqual(selectMissingOriginalCnyDisplayEntry(current, coverage), {
    providerId: 'openai',
    modelId: 'controlled-missing-original-cny',
    controlled: true,
  });
});
