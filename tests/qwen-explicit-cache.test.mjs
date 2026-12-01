import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  observePriceReview,
  priceReviewStateSha256,
} from '../scripts/upstream-price-review.mjs';

const flash = 'qwen3.8-flash';
const approvedModels = [
  'qwen-doc-turbo',
  'qwen-flash',
  'qwen-plus',
  'qwen3-coder-flash',
  'qwen3-vl-plus',
  'qwen3.7-flash',
  'qwen3.7-max',
  'qwen3.7-plus',
  'qwen3.8-max',
];
const selectionDocument = JSON.parse(readFileSync('data/cny/proposed-selection.json', 'utf8'));
const official = JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8'));
const policy = JSON.parse(readFileSync('data/cny/unified-policy.json', 'utf8'));
const quoteId = (modelId, mode) =>
  `dashscope--${modelId}--cn-beijing-online-original-${mode}`;

function build(t, edit, previous) {
  const directory = mkdtempSync(join(tmpdir(), 'qwen-explicit-cache-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const selection = structuredClone(selectionDocument);
  edit(selection);
  const selectionPath = join(directory, 'selection.json');
  writeFileSync(selectionPath, JSON.stringify(selection));
  const output = join(directory, 'candidate');
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    output,
    'data/cny/unified-policy.json',
    'data/cny/official-catalog.json',
    selectionPath,
    policy.upstreamDirectory,
    ...(previous ? [previous] : []),
  ]);
  const read = (name) => JSON.parse(readFileSync(join(output, name), 'utf8'));
  read.directory = output;
  return read;
}

const record = (modelId, mode) => official.records.find((quote) => quote.id === quoteId(modelId, mode));
const rates = (cost, key) =>
  cost.tiers ? [cost[key], ...cost.tiers.map((tier) => tier[key])] : [cost[key]];
const tiers = (cost) =>
  cost.tiers?.map(({ tier, input, output, cache_read }) => ({ tier, input, output, cache_read })) ?? {
    input: cost.input,
    output: cost.output,
    cache_read: cost.cache_read,
  };

function evaluateStandardCny(expression, usage) {
  const match = /^tier\("standard", ([a-z0-9 *+.]+)\)$/.exec(expression);
  assert.ok(match, expression);
  const nativeUnits = match[1].split(' + ').reduce((total, term) => {
    const part = /^([a-z][a-z0-9]*) \* (\d+(?:\.\d+)?)$/.exec(term);
    assert.ok(part, term);
    return total + (usage[part[1]] ?? 0) * Number(part[2]);
  }, 0);
  return nativeUnits / 1_000_000;
}

const expected = {
  'qwen-doc-turbo': { implicitRead: [0.12], read: [0.06], write: [0.75] },
  'qwen-flash': { implicitRead: [0.03, 0.12, 0.24], read: [0.015, 0.06, 0.12], write: [0.1875, 0.75, 1.5] },
  'qwen-plus': { implicitRead: [0.16, 0.48, 0.96], read: [0.08, 0.24, 0.48], write: [1, 3, 6] },
  'qwen3-coder-flash': { implicitRead: [0.2, 0.3, 0.5, 1], read: [0.1, 0.15, 0.25, 0.5], write: [1.25, 1.875, 3.125, 6.25] },
  'qwen3-vl-plus': { implicitRead: [0.2, 0.3, 0.6], read: [0.1, 0.15, 0.3], write: [1.25, 1.875, 3.75] },
  'qwen3.7-flash': { implicitRead: [0.04, 0.12, 0.24], read: [0.02, 0.06, 0.12], write: [0.25, 0.75, 1.5] },
  'qwen3.7-max': { implicitRead: [2.4], read: [1.2], write: [15] },
  'qwen3.7-plus': { implicitRead: [0.4, 1.2], read: [0.2, 0.6], write: [2.5, 7.5] },
  'qwen3.8-max': { implicitRead: [1.5], read: [1], write: [15] },
};

test('exactly nine approved Beijing native keys change to their complete explicit tariffs', (t) => {
  const before = build(t, (selection) => {
    for (const modelId of approvedModels) selection.selection[modelId] = quoteId(modelId, 'implicit');
  });
  const after = build(t, () => {}, before.directory);
  const oldConfig = before('api/newapi/ratio_config.json').data;
  const newConfig = after('api/newapi/ratio_config.json').data;
  assert.deepEqual(Object.keys(newConfig.billing_expr).sort(), Object.keys(oldConfig.billing_expr).sort());
  assert.deepEqual(Object.keys(newConfig.billing_mode).sort(), Object.keys(oldConfig.billing_mode).sort());
  for (const key of Object.keys(oldConfig.billing_expr)) {
    if (approvedModels.includes(key)) continue;
    assert.equal(newConfig.billing_expr[key], oldConfig.billing_expr[key], key + ' expression');
    assert.equal(newConfig.billing_mode[key], oldConfig.billing_mode[key], key + ' mode');
  }
  for (const modelId of approvedModels) {
    assert.equal(newConfig.billing_mode[modelId], oldConfig.billing_mode[modelId], modelId + ' mode');
    assert.match(newConfig.billing_expr[modelId], /\bcc \*/, modelId + ' cache-write expression');
  }
  assert.equal(
    newConfig.billing_expr[flash],
    'tier("standard", p * 0.8 + cr * 0.1 + cc * 1.25 + c * 2.7)',
    'the previously approved Flash expression remains unchanged',
  );
  const diff = after('price-diff.json').changes;
  assert.equal(diff.length, 9);
  assert.deepEqual(new Set(diff.map((change) => change.nativeKey)), new Set(approvedModels));
  for (const change of diff) {
    assert.equal(change.type, 'changed');
    assert.equal(change.before.quoteId, quoteId(change.nativeKey, 'implicit'));
    assert.equal(change.after.quoteId, quoteId(change.nativeKey, 'explicit'));
    assert.deepEqual(change.after.sourcePrice, record(change.nativeKey, 'explicit').cost);
    assert.deepEqual(change.after.conditions, record(change.nativeKey, 'explicit').conditions);
    assert.equal(change.after.conditions.region, 'China mainland, Beijing');
    assert.equal(change.after.conditions.cacheMode, 'explicit');
    assert.equal(change.after.conditions.cacheMinimumInputTokens, 1024);
    assert.equal(change.after.conditions.cacheWriteTtlSeconds, 300);
    assert.equal(change.after.conditions.cacheHitRenewsTtl, true);
  }
  assert.equal(after('selection.json')[flash], quoteId(flash, 'explicit'));
});

test('all nine approved explicit selections preserve official tiers, CNY evidence and TTL', (t) => {
  const read = build(t, () => {});
  const coverage = read('coverage.json');
  for (const [modelId, amounts] of Object.entries(expected)) {
    const implicit = record(modelId, 'implicit');
    const explicit = record(modelId, 'explicit');
    assert.ok(implicit && explicit, modelId);
    const implicitShape = tiers(implicit.cost);
    const explicitShape = tiers(explicit.cost);
    if (Array.isArray(implicitShape)) {
      assert.deepEqual(
        explicitShape.map(({ tier, input, output }) => ({ tier, input, output })),
        implicitShape.map(({ tier, input, output }) => ({ tier, input, output })),
        modelId + ' thresholds/input/output',
      );
    } else {
      assert.equal(explicitShape.input, implicitShape.input, modelId + ' input');
      assert.equal(explicitShape.output, implicitShape.output, modelId + ' output');
    }
    assert.deepEqual(rates(explicit.cost, 'cache_read'), amounts.read, modelId + ' explicit read');
    assert.deepEqual(rates(explicit.cost, 'cache_write'), amounts.write, modelId + ' explicit write');
    assert.deepEqual(rates(implicit.cost, 'cache_read'), amounts.implicitRead, modelId + ' audit read');
    assert.equal(read('selection.json')[modelId], explicit.id, modelId + ' approved explicit selection');
    assert.ok(
      !selectionDocument.notProposed.some((quote) => quote.id === explicit.id),
      modelId + ' selected quote must not remain notProposed',
    );
    const selected = coverage.quotes.find((quote) => quote.quoteId === explicit.id);
    assert.equal(selected.status, 'ready', modelId + ' explicit selection compiles');
    assert.equal(selected.selected, true, modelId + ' is selected');
    assert.equal(selected.syncable, true, modelId + ' is the synchronization candidate');
    assert.deepEqual(rates(selected.cnyCost, 'cache_write'), amounts.write, modelId + ' compiled write');
    const audit = coverage.quotes.find((quote) => quote.quoteId === implicit.id);
    assert.equal(audit.selected, false, modelId + ' implicit evidence is not selected');
    assert.equal(audit.syncable, false, modelId + ' implicit evidence is not a second candidate');
  }
  for (const modelId of ['qwen3.5-flash', 'qwen3.5-plus', 'qwen3.6-flash', 'qwen3.6-plus'])
    assert.equal(read('selection.json')[modelId], quoteId(modelId, 'explicit'), modelId + ' existing explicit');
  for (const modelId of ['qwen-max', 'qwen3.8-omni-flash', 'qwen-plus-character']) {
    assert.equal(read('selection.json')[modelId], quoteId(modelId, 'implicit'), modelId + ' incomplete evidence');
    assert.equal(record(modelId, 'explicit'), undefined, modelId + ' must not invent explicit prices');
  }
});

test('all approved explicit tariffs expose complete selected evidence in every locale', (t) => {
  const read = build(t, () => {});
  for (const path of ['api/all.json', 'api/i18n/zh/all.json', 'api/i18n/ja/all.json']) {
    const catalog = read(path);
    for (const modelId of [flash, ...approvedModels]) {
      const view = catalog['alibaba-cn'].models[modelId].pricing_view;
      const quote = view.groups.flatMap((group) => group.quotes).find((row) => row.selected);
      assert.equal(view.selectedQuoteId, quoteId(modelId, 'explicit'), path + ' ' + modelId);
      assert.equal(quote.quoteId, quoteId(modelId, 'explicit'), path + ' ' + modelId);
      assert.equal(quote.syncable, true, path + ' ' + modelId);
      assert.equal(quote.sourceCurrency, 'CNY', path + ' ' + modelId);
      assert.deepEqual(quote.sourcePrice, record(modelId, 'explicit').cost, path + ' ' + modelId);
      assert.equal(quote.originalQuote.conditions.cacheMode, 'explicit', path + ' ' + modelId);
      assert.equal(quote.originalQuote.conditions.cacheMinimumInputTokens, 1024, path + ' ' + modelId);
      assert.equal(quote.originalQuote.conditions.cacheWriteTtlSeconds, 300, path + ' ' + modelId);
      assert.equal(quote.originalQuote.conditions.cacheHitRenewsTtl, true, path + ' ' + modelId);
      assert.equal(
        quote.displayFeeTerms.find((term) => term.usageKey === 'cache_write').retentionMinutes,
        5,
        path + ' ' + modelId,
      );
      const implicit = view.groups.flatMap((group) => group.quotes).find((row) => row.quoteId === quoteId(modelId, 'implicit'));
      if (implicit) {
        assert.equal(implicit.selected, false, path + ' ' + modelId + ' implicit is audit only');
        assert.equal(implicit.syncable, false, path + ' ' + modelId + ' implicit is not default');
      }
    }
  }
});

test('qwen4-max Beijing standard tariff exports one complete formula and closes its price gap', (t) => {
  const id = quoteId('qwen4-max', 'explicit');
  const expectedCost = {
    input: 10,
    output: 30,
    cache_read: 0.5,
    cache_write: 12.5,
    cache_write_1h: 20,
  };
  const before = build(t, (selection) => {
    delete selection.selection['qwen4-max'];
  });
  const after = build(t, () => {}, before.directory);
  const quote = record('qwen4-max', 'explicit');
  assert.ok(quote, 'exact official quote is present');
  assert.deepEqual(quote.cost, expectedCost);
  assert.deepEqual(quote.required, [
    'input',
    'output',
    'cache_read',
    'cache_write',
    'cache_write_1h',
  ]);
  assert.equal(quote.provider, 'alibaba-cn');
  assert.equal(quote.endpoint, 'https://dashscope.aliyuncs.com/compatible-mode/v1');
  assert.equal(quote.source.sha256, 'f9ab98219a8bb55faa5765e9675fd0907d1ab881d6fe6ab56d90652dc946e696');
  assert.equal(quote.conditions.region, 'China mainland, Beijing');
  assert.equal(quote.conditions.cacheMode, 'explicit');
  assert.equal(quote.conditions.cacheMinimumInputTokens, 1024);
  assert.deepEqual(quote.conditions.cacheWriteTtlSeconds, {
    cache_write: 300,
    cache_write_1h: 3600,
  });
  assert.equal(quote.conditions.cacheHitRenewsTtl, true);
  assert.match(quote.description, /Compatibility note:/);
  assert.match(quote.description, /Chat Completions\/Responses/);
  assert.match(quote.description, /cc1h/);

  assert.equal(after('selection.json')['qwen4-max'], id);
  const config = after('api/newapi/ratio_config.json').data;
  const expression = config.billing_expr['qwen4-max'];
  assert.equal(
    expression,
    'tier("standard", p * 10 + cr * 0.5 + cc * 12.5 + cc1h * 20 + c * 30)',
  );
  assert.equal(config.billing_mode['qwen4-max'], 'tiered_expr');
  assert.deepEqual(
    Object.keys(config.billing_expr).filter((key) => key.includes('qwen4-max')),
    ['qwen4-max'],
  );
  const million = 1_000_000;
  assert.equal(evaluateStandardCny(expression, { p: million, c: million }), 40);
  assert.equal(evaluateStandardCny(expression, { cr: million }), 0.5);
  assert.equal(evaluateStandardCny(expression, { cc: million }), 12.5);
  assert.equal(evaluateStandardCny(expression, { cc1h: million }), 20);
  assert.equal(
    evaluateStandardCny(expression, {
      p: million,
      c: million,
      cr: million,
      cc: million,
      cc1h: million,
    }),
    73,
  );

  const coverage = after('coverage.json');
  const selectedRows = coverage.models.filter(
    (row) => row.providerId === 'alibaba-cn' && row.modelId === 'qwen4-max',
  );
  assert.equal(selectedRows.length, 1);
  assert.equal(selectedRows[0].status, 'selected');
  assert.equal(selectedRows[0].syncable, true);
  assert.equal(selectedRows[0].reason, null);
  const selectedQuote = coverage.quotes.find((row) => row.quoteId === id);
  assert.equal(selectedQuote.status, 'ready');
  assert.equal(selectedQuote.selected, true);
  assert.equal(selectedQuote.syncable, true);

  for (const path of ['api/all.json', 'api/i18n/zh/all.json', 'api/i18n/ja/all.json']) {
    const model = after(path)['alibaba-cn'].models['qwen4-max'];
    assert.equal(model.cnyPrice.status, 'eligible', path);
    assert.equal(model.cnyPrice.exported, true, path);
    assert.equal(model.pricing_view.selectedQuoteId, id, path);
    const selected = model.pricing_view.groups
      .flatMap((group) => group.quotes)
      .filter((row) => row.selected);
    assert.equal(selected.length, 1, path);
    assert.deepEqual(selected[0].sourcePrice, expectedCost, path);
    assert.deepEqual(
      Object.fromEntries(
        selected[0].displayRows.map((row) => [row.usageKey, row.cnyAmount]),
      ),
      expectedCost,
      path,
    );
    assert.deepEqual(selected[0].displayFeeTerms, [
      { usageKey: 'cache_write', retentionMinutes: 5 },
      { usageKey: 'cache_write_1h', retentionMinutes: 60 },
    ]);
    assert.match(selected[0].originalQuote.description, /Compatibility note:/, path);
  }

  const oldConfig = before('api/newapi/ratio_config.json').data;
  assert.equal(Object.hasOwn(oldConfig.billing_expr, 'qwen4-max'), false);
  for (const [key, value] of Object.entries(oldConfig.billing_expr))
    assert.equal(config.billing_expr[key], value, key + ' remains unchanged');
  const changes = after('price-diff.json').changes;
  assert.equal(changes.length, 1);
  assert.equal(changes[0].nativeKey, 'qwen4-max');
  assert.equal(changes[0].type, 'added');
  assert.equal(changes[0].after.quoteId, id);

  const observationContext = (read, observedAt, previous) => {
    const manifest = read('manifest.json');
    return {
      observedAt,
      source: {
        candidateId: manifest.candidateId,
        sourceSha: manifest.sourceSha,
        upstreamSha: manifest.upstreamSha,
        coverageSha256: manifest.files['coverage.json'].sha256,
      },
      runtime: {
        url: 'https://github.com/naoshengyun/llm-metadata/actions/runs/61',
        runId: '61',
        attempt: '1',
      },
      ledger: previous
        ? { revision: '1'.repeat(40), stateSha256: priceReviewStateSha256(previous) }
        : { revision: null, stateSha256: null },
      artifact: { name: 'cny-upstream-check-61-1' },
    };
  };
  const previous = observePriceReview(
    null,
    before('coverage.json').models,
    observationContext(before, '2026-12-02T01:00:00Z'),
  );
  const next = observePriceReview(
    previous,
    coverage.models,
    observationContext(after, '2026-12-02T02:00:00Z', previous),
  );
  const gapId = JSON.stringify([
    'alibaba-cn',
    'qwen4-max',
    'https://dashscope.aliyuncs.com/compatible-mode/v1',
  ]);
  assert.ok(previous.open.some((gap) => gap.id === gapId));
  assert.ok(!next.open.some((gap) => gap.id === gapId));
  assert.equal(next.summary.closed, 1);
  assert.deepEqual(next.changes.closed.map((gap) => [gap.id, gap.resolution]), [
    [gapId, 'selected'],
  ]);
});
