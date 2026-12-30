import assert from 'node:assert/strict';
import test from 'node:test';
import {
  regionalUpstreamDisplayEntries,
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

const missingRow = (providerId, modelId, reason = 'missing-original-CNY') => ({
  providerId,
  modelId,
  status: 'missing',
  reason,
});
const missingCatalog = () => {
  const current = catalog();
  current.openai.models['gpt-current'] = {
    id: 'gpt-current',
    cnyPrice: { status: 'missing', reason: 'missing-original-CNY' },
    pricing_view: {
      providerId: 'openai',
      modelId: 'gpt-current',
      status: 'missing',
      reason: 'missing-original-CNY',
    },
  };
  return current;
};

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
  const current = missingCatalog();
  const coverage = {
    models: [
      missingRow('openai', 'gpt-deferred', 'approved-deferred-evidence'),
      missingRow('openai', 'gpt-current'),
    ],
  };
  assert.deepEqual(selectMissingOriginalCnyDisplayEntry(current, coverage), {
    providerId: 'openai',
    modelId: 'gpt-current',
    controlled: false,
  });
});

test('an independent official tariff is not an empty-price browser sample', () => {
  const current = missingCatalog();
  const coverage = {
    models: [{ ...missingRow('openai', 'gpt-current'), quoteIds: ['reviewed-official'] }],
  };
  assert.equal(selectMissingOriginalCnyDisplayEntry(current, coverage).controlled, true);
});

test('all real missing-original-CNY rows must bind to the localized directory', () => {
  const current = missingCatalog();
  const coverage = {
    models: Array.from({ length: 42 }, (_, index) => {
      const modelId = `gpt-${index}`;
      current.openai.models[modelId] = {
        ...structuredClone(current.openai.models['gpt-current']),
        id: modelId,
      };
      current.openai.models[modelId].pricing_view.modelId = modelId;
      return missingRow('openai', modelId);
    }),
  };
  for (const { modelId } of coverage.models) delete current.openai.models[modelId];
  assert.throws(
    () => selectMissingOriginalCnyDisplayEntry(current, coverage),
    /openai.*gpt-0.*model/,
  );
});

test('a real directory identity cannot change its missing-price reason', () => {
  const current = missingCatalog();
  current.openai.models['gpt-current'].cnyPrice.reason = 'missing-source-price';
  current.openai.models['gpt-current'].pricing_view.reason = 'missing-source-price';
  assert.throws(
    () =>
      selectMissingOriginalCnyDisplayEntry(current, {
        models: [missingRow('openai', 'gpt-current')],
      }),
    /openai.*gpt-current.*reason/,
  );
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

test('regional upstream display entries stay separate from unified selection and fail closed on bad identity', () => {
  const regionalId = 'upstream:minimax:MiniMax-M4:USD';
  const makeRegional = () => ({
    minimax: {
      id: 'minimax',
      models: {
        'MiniMax-M4': {
          cnyPrice: { exported: false },
          pricing_view: {
            selectedQuoteId: null,
            summary: { kind: 'single-token', quoteId: regionalId },
            groups: [
              {
                quotes: [
                  {
                    quoteId: regionalId,
                    sourceRecordId: 'upstream:' + regionalId,
                    selected: false,
                    syncable: false,
                    billing_expr: 'tier("standard", p * 5.6 + cr * 0.35 + c * 21.7)',
                  },
                ],
              },
            ],
          },
        },
      },
    },
  });
  const ok = regionalUpstreamDisplayEntries(makeRegional(), {});
  assert.equal(ok.length, 1);
  assert.equal(ok[0].quote.quoteId, regionalId);

  const exported = makeRegional();
  exported.minimax.models['MiniMax-M4'].cnyPrice.exported = true;
  assert.throws(() => regionalUpstreamDisplayEntries(exported, {}), /exported/);

  const wrongSummary = makeRegional();
  wrongSummary.minimax.models['MiniMax-M4'].pricing_view.summary.quoteId = 'upstream:other:x:USD';
  assert.throws(() => regionalUpstreamDisplayEntries(wrongSummary, {}), /summary\.quoteId/);

  const missingExpr = makeRegional();
  delete missingExpr.minimax.models['MiniMax-M4'].pricing_view.groups[0].quotes[0].billing_expr;
  assert.throws(() => regionalUpstreamDisplayEntries(missingExpr, {}), /billing_expr/);

  assert.throws(
    () => regionalUpstreamDisplayEntries(makeRegional(), { 'MiniMax-M4': regionalId }),
    /selection/,
  );

  const blocked = makeRegional();
  const blockedQuote = blocked.minimax.models['MiniMax-M4'].pricing_view.groups[0].quotes[0];
  blockedQuote.regionalDisplayBlocked = true;
  blocked.minimax.models['MiniMax-M4'].pricing_view.groups[0].kind = 'status';
  blocked.minimax.models['MiniMax-M4'].pricing_view.summary = { kind: 'unavailable' };
  assert.deepEqual(regionalUpstreamDisplayEntries(blocked, {}), []);
});
