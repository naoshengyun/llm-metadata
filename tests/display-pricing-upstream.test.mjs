import assert from 'node:assert/strict';
import test from 'node:test';
import { selectedUpstreamDisplayEntries } from '../scripts/check-display-pricing.mjs';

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
