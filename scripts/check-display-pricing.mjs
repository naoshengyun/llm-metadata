/** Browser assertions for the reviewed display contract. The caller serves a fixed candidate locally. */
import assert from 'node:assert/strict';
import { openAiOfficialRows } from './openai-official-matrix.mjs';
import { openAiBackgroundRows } from './openai-background-matrix.mjs';
import { WEEKLY_SCHEDULE_EXCEPTION_REASON } from './weekly-schedule-exceptions.mjs';

const messages = {
  en: {
    heading: 'Official tariffs',
    source: 'Source price',
    base: 'CNY base price',
    unit: 'Per million tokens',
    multi: 'Multiple billing units',
    cards: 'Card view',
    table: 'Table view',
    wholeRequest: 'Rates apply to the entire request',
  },
  zh: {
    heading: '官方价目',
    source: '源价格',
    base: 'CNY 基础价',
    unit: '每百万 Token',
    multi: '多种计费单位',
    cards: '卡片视图',
    table: '表格视图',
    wholeRequest: '整次请求按该档计费',
  },
  ja: {
    heading: '公式料金表',
    source: '元の料金',
    base: 'CNY 基準価格',
    unit: '100 万トークンあたり',
    multi: '複数の課金単位',
    cards: 'カード表示',
    table: 'テーブル表示',
    wholeRequest: 'リクエスト全体に適用',
  },
};

const corePriceTargets = [
  ['anthropic', 'claude-opus-5-6', 'us-anthropic-claude-opus-5-6-standard'],
  ['anthropic', 'claude-sonnet-5-6', 'us-anthropic-claude-sonnet-5-6-standard'],
  ['deepseek', 'deepseek-v4-pro-0813', 'upstream:deepseek:deepseek-v4-pro-0813:CNY'],
  ['deepseek', 'deepseek-v4.1-flash-1017', 'upstream:deepseek:deepseek-v4.1-flash-1017:CNY'],
  ['google', 'gemini-helium', 'us-google-gemini-helium-developer-standard'],
  ['openai', 'gpt-6.3-astra', 'us-openai-gpt-6.3-astra-global-standard'],
];

export function assertCorePriceMatrix(viewports) {
  for (const width of [1366, 375, 320]) {
    const report = viewports.find(({ viewport }) => viewport.width === width);
    for (const locale of ['en', 'zh', 'ja']) {
      const targets = report?.structured?.[locale]?.verifiedPriceTargets;
      assert.deepEqual(
        targets?.map(({ providerId, modelId, quoteId }) => [providerId, modelId, quoteId]),
        corePriceTargets,
        `Incomplete core tariff checks at ${width}px in ${locale}`,
      );
    }
  }
}

const sampleModels = [
  ['openai', 'gpt-6.1-sol'],
  ['anthropic', 'claude-haiku-5-5'],
  ['volcengine', 'doubao-seedance-2-5-260628'],
  ['alibaba-cn', 'wan3.0-video'],
  ['alibaba-cn', 'wan3.0-video-prime'],
  ['alibaba', 'wan3.0-video'],
  ['minimax-cn', 'MiniMax-H3'],
  ['minimax-cn', 'image-01-live'],
  ['mistral', 'voxtral-small-2507'],
  ['google', 'gemini-3.8-flash'],
  ['xai', 'grok-4.20-0309-non-reasoning'],
  ['zhipuai', 'glm-4.7'],
  ['zai', 'glm-5.4'],
  ['openai', 'gpt-image-2.6-flare'],
  ['openai', 'gpt-image-2.6-sunburst'],
  ['google', 'gemini-nano-banana-3'],
];
const keyFor = (providerId, modelId) => JSON.stringify([providerId, modelId]);
const quoteAt = (page, id) => page.locator(`[data-quote-id="${id}"]`);

function assertMissingOriginalCnyBinding(
  provider,
  { providerId, modelId, status = 'missing', reason = 'missing-original-CNY' },
  source,
) {
  const identity = `${source} ${providerId}/${modelId}`;
  assert.equal(provider?.id, providerId, identity + ' provider');
  const model = provider?.models?.[modelId];
  assert.ok(model, identity + ' model is missing');
  assert.equal(model.id, modelId, identity + ' model identity');
  assert.equal(model.pricing_view?.providerId, providerId, identity + ' view provider');
  assert.equal(model.pricing_view?.modelId, modelId, identity + ' view model');
  assert.equal(model.pricing_view?.status, status, identity + ' view status');
  assert.equal(model.pricing_view?.reason, reason, identity + ' view reason');
  assert.equal(model.cnyPrice?.status, status, identity + ' notice status');
  assert.equal(model.cnyPrice?.reason, reason, identity + ' notice reason');
}

export function selectMissingOriginalCnyDisplayEntry(catalog, coverage) {
  const actual = coverage.models
    .filter(
      ({ status, reason }) => status === 'missing' && reason === 'missing-original-CNY',
    )
    .sort((a, b) => keyFor(a.providerId, a.modelId).localeCompare(keyFor(b.providerId, b.modelId)));
  for (const row of actual) assertMissingOriginalCnyBinding(catalog[row.providerId], row, 'Directory');
  // An upstream CNY gap can coexist with independently verified official tariffs.
  const empty = actual.find((row) => !row.quoteIds?.length);
  if (empty) {
    const { providerId, modelId } = empty;
    return { providerId, modelId, controlled: false };
  }

  // Use the controlled public-DOM fixture only when no real empty-price sample remains.
  const providerId = Object.keys(catalog)
    .filter((id) => catalog[id]?.id === id && Object.keys(catalog[id].models ?? {}).length)
    .sort()[0];
  assert.ok(providerId, 'A provider is required for the controlled missing-price fixture');
  return { providerId, modelId: 'controlled-missing-original-cny', controlled: true };
}

function controlledMissingOriginalCnyModel(catalog, providerId, modelId) {
  const template = Object.values(catalog[providerId].models)[0];
  assert.ok(template, 'Controlled missing-price fixture requires a model template');
  return {
    ...structuredClone(template),
    id: modelId,
    name: 'Controlled missing original CNY fixture',
    cost: { currency: 'CNY' },
    sourceCost: {},
    cnyPrice: {
      status: 'missing',
      reason: 'missing-original-CNY',
      exported: false,
      outputKind: 'model',
      selectedQuoteId: null,
      quotes: [],
    },
    pricing_view: {
      schemaVersion: 1,
      providerId,
      modelId,
      status: 'missing',
      reason: 'missing-original-CNY',
      selectedQuoteId: null,
      summary: { kind: 'unavailable', status: 'missing' },
      groups: [],
    },
  };
}

export function selectedUpstreamDisplayEntries(catalog, selection) {
  const expected = Object.values(selection)
    .filter((quoteId) => quoteId.startsWith('upstream:'))
    .sort();
  const expectedSet = new Set(expected);
  const entries = Object.entries(catalog).flatMap(([providerId, provider]) =>
    Object.entries(provider.models).flatMap(([modelId, model]) =>
      model.pricing_view.groups.flatMap(({ quotes }) =>
        quotes
          .filter(
            (quote) =>
              quote.quoteId.startsWith('upstream:') &&
              (quote.selected || quote.syncable || expectedSet.has(quote.quoteId)),
          )
          .map((quote) => ({ providerId, modelId, quote })),
      ),
    ),
  );
  for (const { quote } of entries) {
    assert.equal(quote.selected, true, 'Selected upstream quote required: ' + quote.quoteId);
    assert.equal(quote.syncable, true, 'Syncable upstream quote required: ' + quote.quoteId);
    assert.equal(quote.sourceRecordId, 'upstream:' + quote.quoteId, quote.quoteId + ' sourceRecordId');
  }
  assert.deepEqual(entries.map(({ quote }) => quote.quoteId).sort(), expected);
  return entries;
}

export function regionalUpstreamDisplayEntries(catalog, selection) {
  const selectedIds = new Set(Object.values(selection));
  const entries = Object.entries(catalog).flatMap(([providerId, provider]) =>
    Object.entries(provider.models).flatMap(([modelId, model]) =>
      model.pricing_view.groups.flatMap(({ quotes }) =>
        quotes
          .filter(
            (quote) =>
              quote.quoteId.startsWith('upstream:') &&
              !quote.selected &&
              !quote.regionalDisplayBlocked,
          )
          .map((quote) => ({ providerId, modelId, model, quote })),
      ),
    ),
  );
  for (const { providerId, modelId, model, quote } of entries) {
    assert.equal(quote.selected, false, 'Regional upstream must not be selected: ' + quote.quoteId);
    assert.equal(quote.syncable, false, 'Regional upstream must not be syncable: ' + quote.quoteId);
    assert.equal(
      model.cnyPrice?.exported,
      false,
      'Regional upstream model must not be exported: ' + providerId + '/' + modelId,
    );
    assert.equal(
      model.pricing_view.selectedQuoteId,
      null,
      'Regional upstream model must have null selectedQuoteId: ' + providerId + '/' + modelId,
    );
    assert.equal(
      model.pricing_view.summary?.quoteId,
      quote.quoteId,
      'Regional upstream summary.quoteId mismatch: ' + quote.quoteId,
    );
    assert.equal(quote.sourceRecordId, 'upstream:' + quote.quoteId, quote.quoteId + ' sourceRecordId');
    assert.ok(
      typeof quote.billing_expr === 'string' && quote.billing_expr.length > 0,
      'Regional upstream requires own billing_expr: ' + quote.quoteId,
    );
    assert.ok(!selectedIds.has(quote.quoteId), 'Regional upstream must not be in selection: ' + quote.quoteId);
  }
  return entries;
}

async function assertNoPageOverflow(page) {
  const dimensions = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return { scrollWidth, clientWidth };
  });
  assert.ok(dimensions.scrollWidth <= dimensions.clientWidth + 1, JSON.stringify(dimensions));
}

const nestedConditionKeys = (value) => {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(nestedConditionKeys);
  return Object.entries(value).flatMap(([key, nested]) => {
    if (nested && typeof nested === 'object' && Object.keys(nested).length === 0) return [];
    return [key, ...nestedConditionKeys(nested)];
  });
};

const rowOnlyConditionKeys = new Set([
  'cacheHitRenewsTtl',
  'cacheTtl',
  'cacheWriteTtlSeconds',
  'cacheWrite',
  'cacheWriteIncludedInInput',
  'durationSeconds',
  'condition',
  'tierName',
  'when',
  'resolution',
  'amount',
  'currency',
  'unit',
  'referenceFee',
  'maxInput',
  'maxOutput',
  'minOutput',
  'inputBands',
  'inputOutputBands',
]);

async function compareVisibleQuotes(page, view, labels, locale) {
  const expected = view.groups.flatMap(({ groupId, quotes }) =>
    quotes.map((quote) => ({ groupId, quote })),
  );
  if (expected.length)
    await page.getByRole('heading', { name: labels.heading, exact: true }).waitFor();
  for (const audit of await page.locator('[data-cache-mode-audit]').all()) {
    if ((await audit.getAttribute('open')) === null)
      await audit.locator('summary').first().click();
  }
  const actual = page.locator('[data-quote-id]');
  const actualQuoteIds = await actual.evaluateAll(
    (entries) => [...new Set(entries.map((entry) => entry.dataset.quoteId))].sort(),
  );
  assert.deepEqual(actualQuoteIds, expected.map(({ quote }) => quote.quoteId).sort());
  const primaryQuoteId = 'quoteId' in view.summary ? view.summary.quoteId : view.selectedQuoteId;
  if (primaryQuoteId) {
    const primary = quoteAt(page, primaryQuoteId).first();
    const scope = await primary.getAttribute('data-pricing-scope');
    assert.ok(scope);
    assert.equal(
      await page.locator(`[data-pricing-scope="${scope}"][data-quote-id]`).first().getAttribute('data-quote-id'),
      primaryQuoteId,
    );
  }
  let count = 0;
  for (const { groupId, quote } of expected) {
    const cards = quoteAt(page, quote.quoteId);
    assert.ok((await cards.count()) >= 1, quote.quoteId);
    for (const card of await cards.all()) {
      assert.equal(await card.getAttribute('data-pricing-group'), groupId);
      assert.equal(await card.getAttribute('data-syncable'), String(quote.syncable));
      assert.equal(await card.getAttribute('data-quote-status'), quote.status);
      assert.ok(await card.getAttribute('data-service-entry'), quote.quoteId);
      const disclosure = card.locator('details').first();
      assert.equal((await disclosure.getAttribute('open')) !== null, true, quote.quoteId);
    }
    const rendered = await cards.locator('[data-pricing-row]').evaluateAll((entries) =>
      entries.map((element) => [
        element.dataset.pricingRow,
        {
          amount: element.dataset.sourceAmount,
          currency: element.dataset.sourceCurrency,
          unit: element.dataset.unit,
          bandUnit: element.closest('[data-rate-band]')?.dataset.unit,
          cny: element.dataset.cnyAmount,
          text: element.innerText,
          entry: element.closest('article')?.dataset.serviceEntry,
          rowConditions: [...element.querySelectorAll('[data-condition]')].map(
            (condition) => condition.dataset.condition,
          ),
          rowConditionValues: [...element.querySelectorAll('[data-condition]')].reduce(
            (values, condition) => {
              const key = condition.dataset.condition;
              (values[key] ??= []).push(condition.dataset.conditionValue ?? null);
              return values;
            },
            {},
          ),
          commonConditionValues: [
            ...element
              .closest('article')
              .querySelectorAll('[data-common-conditions] [data-condition]'),
          ].reduce((values, condition) => {
            const key = condition.dataset.condition;
            (values[key] ??= []).push(condition.dataset.conditionValue ?? null);
            return values;
          }, {}),
          commonConditions: [
            ...element
              .closest('article')
              .querySelectorAll('[data-common-conditions] [data-condition]'),
          ].map((condition) => condition.dataset.condition),
          commonDescriptionCount: element
            .closest('article')
            .querySelectorAll('[data-common-conditions] [data-price-description]').length,
          cells: [...element.cells].slice(0, 3).map((cell) => cell.innerText),
          visible: element.getClientRects().length > 0,
        },
      ]),
    );
    const rows = Object.fromEntries(rendered);
    assert.equal(rendered.length, Object.keys(rows).length, quote.quoteId + ' duplicate rows');
    const visibleRows = quote.displayRows.filter((row) => {
      if (!row.rowId.split(':').includes('context_over_200k')) return true;
      const prefix = row.rowId.split(':context_over_200k:')[0];
      return !quote.displayRows.some(
        (other) =>
          other.rowId.startsWith(prefix + ':tier-') &&
          other.tier?.size &&
          other.unit === row.unit &&
          other.conditions.serviceTier === row.conditions.serviceTier,
      );
    });
    assert.equal(Object.keys(rows).length, visibleRows.length, quote.quoteId);
    const meteredConditions = new Set(
      quote.displayRows
        .filter(({ rowId }) => rowId.startsWith('condition-fee:'))
        .map(({ usageKey }) => usageKey),
    );
    const details = quote.originalQuote?.conditions ?? quote.conditions;
    const originalConditionKeys = new Set([
      ...(details && typeof details === 'object' ? Object.keys(details) : []),
      ...(typeof details === 'string' ? ['officialCondition'] : []),
      ...(quote.originalQuote?.effectiveAt ? ['effectiveAt'] : []),
    ]);
    const commonRowConditionKeys = ['minimumUsage', 'draft', 'rounding'];
    for (const { rowId, usageKey, amount, sourceValue, currency, unit, cnyAmount, conditions } of visibleRows) {
      const row = rows[rowId];
      assert.ok(row?.visible, quote.quoteId + ' ' + rowId);
      assert.equal(row.amount, String(amount ?? ''), rowId);
      assert.equal(row.currency, currency ?? '', rowId);
      assert.equal(row.unit, unit ?? '', rowId);
      assert.equal(row.bandUnit, unit ?? '', rowId);
      assert.equal(row.cny, String(cnyAmount ?? ''), rowId);
      if (amount !== null || sourceValue)
        assert.ok(row.cells[1].includes(String(amount ?? sourceValue)), rowId);
      if (currency) assert.ok(row.cells[1].includes(currency), rowId);
      if (cnyAmount !== null) assert.ok(row.cells[2].includes('¥' + cnyAmount), rowId);
      const term = quote.displayFeeTerms?.find((candidate) => candidate.usageKey === usageKey);
      if (term?.retentionMinutes !== undefined && !/^cache_write_\d+[hm]$/.test(usageKey)) {
        const minutes = { en: 'min', zh: '分钟', ja: '分' }[locale];
        assert.ok(
          row.text.includes(`${term.retentionMinutes} ${minutes}`),
          `${quote.quoteId} ${rowId} missing TTL ${term.retentionMinutes}`,
        );
      }
      if (term?.condition) assert.ok(row.text.includes(term.condition), rowId + ' missing fee term');
      const expectedRowConditions = Object.entries(conditions).filter(
        ([key, value]) =>
          !['tier', 'serviceTier', 'above'].includes(key) &&
          !meteredConditions.has(key) &&
          value !== undefined &&
          !(value && typeof value === 'object' && Object.keys(value).length === 0),
      );
      for (const [key, value] of expectedRowConditions) {
        const entryRows = visibleRows.filter((candidate) => rows[candidate.rowId].entry === row.entry);
        const canBeCommon =
          !rowOnlyConditionKeys.has(key) &&
          (commonRowConditionKeys.includes(key) || originalConditionKeys.has(key)) &&
          entryRows.every(
            (candidate) =>
              key in candidate.conditions &&
              JSON.stringify(candidate.conditions[key]) === JSON.stringify(value),
          );
        const serialized = JSON.stringify(value);
        if (canBeCommon) {
          assert.ok(
            row.commonConditionValues[key]?.includes(serialized),
            `${quote.quoteId} ${row.entry} lost common condition value ${key}`,
          );
        } else {
          assert.ok(
            row.rowConditionValues[key]?.includes(serialized),
            `${quote.quoteId} ${rowId} lost row condition value ${key}`,
          );
          assert.ok(
            !row.commonConditions.includes(key),
            `${quote.quoteId} ${rowId} incorrectly hoisted ${key}`,
          );
        }
      }
      for (const key of meteredConditions)
        assert.ok(
          !row.commonConditions.includes(key),
          `${quote.quoteId} ${row.entry} invented common metered condition ${key}`,
        );
      count += 1;
    }
    const originalCommonEntries = details && typeof details === 'object'
      ? Object.entries(details).filter(
          ([key, value]) =>
            !meteredConditions.has(key) &&
            !rowOnlyConditionKeys.has(key) &&
            value !== undefined &&
            !(value && typeof value === 'object' && Object.keys(value).length === 0),
        )
      : [];
    if (quote.originalQuote?.effectiveAt && !rowOnlyConditionKeys.has('effectiveAt'))
      originalCommonEntries.push(['effectiveAt', quote.originalQuote.effectiveAt]);
    for (const entry of new Set(Object.values(rows).map((row) => row.entry))) {
      const entryRows = visibleRows.filter(({ rowId }) => rows[rowId].entry === entry);
      const commonEntries = originalCommonEntries.flatMap(([key, value]) => {
        const rowsWithCondition = entryRows.filter((row) => key in row.conditions);
        if (!rowsWithCondition.length) return [[key, value]];
        const first = rowsWithCondition[0].conditions[key];
        return rowsWithCondition.length === entryRows.length &&
          rowsWithCondition.every(
            (row) => JSON.stringify(row.conditions[key]) === JSON.stringify(first),
          )
          ? [[key, first]]
          : [];
      });
      for (const key of commonRowConditionKeys) {
        const value = entryRows[0]?.conditions[key];
        if (
          typeof value === 'string' &&
          entryRows.every((row) => row.conditions[key] === value) &&
          !commonEntries.some(([existing]) => existing === key)
        )
          commonEntries.push([key, value]);
      }
      const commonKeys = new Set(entryRows.flatMap(({ rowId }) => rows[rowId].commonConditions));
      const commonValues = entryRows[0] ? rows[entryRows[0].rowId].commonConditionValues : {};
      const allowedCommonKeys = new Set(
        commonEntries.flatMap(([key, value]) => [key, ...nestedConditionKeys(value)]),
      );
      if (typeof details === 'string') allowedCommonKeys.add('officialCondition');
      if (quote.originalQuote?.contextNote) allowedCommonKeys.add('contextNote');
      if (quote.originalQuote?.cache?.reason) allowedCommonKeys.add('cacheAvailability');
      for (const key of commonKeys)
        assert.ok(
          allowedCommonKeys.has(key),
          `${quote.quoteId} ${entry} incorrectly hoisted ${key}`,
        );
      for (const [key, value] of commonEntries)
        assert.ok(
          commonValues[key]?.includes(JSON.stringify(value)),
          `${quote.quoteId} ${entry} lost common condition value ${key}`,
        );
      if (typeof details === 'string')
        assert.ok(commonKeys.has('officialCondition'), `${quote.quoteId} ${entry} lost condition text`);
      for (const { rowId } of entryRows)
        assert.equal(
          rows[rowId].commonDescriptionCount,
          quote.originalQuote?.description ? 1 : 0,
          `${quote.quoteId} ${entry} description placement`,
        );
    }
    if (quote.displayRows.length) {
      await cards
        .getByRole('columnheader', { name: labels.source, exact: true, includeHidden: true })
        .first()
        .waitFor({ state: 'attached' });
      await cards
        .getByRole('columnheader', { name: labels.base, exact: true, includeHidden: true })
        .first()
        .waitFor({ state: 'attached' });
    }
  }
  return count;
}

const bandText = (row) => row.evaluate((element) => element.closest('[data-rate-band]').innerText);
const sourceText = (row) => row.locator('[data-price-source]:visible').innerText();
const cnyText = (row) => row.locator('[data-price-cny]:visible').innerText();

const imageMoney = (quote, field) => '¥' + Number((quote.sourcePrice[field] * 7).toPrecision(4));

async function exactRepresentativePrices(page, locale, providerId, modelId, view, config) {
  if (modelId === 'gemini-nano-banana-3' || modelId.startsWith('gpt-image-2.6-')) {
    const quote = view.groups.flatMap((group) => group.quotes).find((entry) => entry.selected);
    assert.ok(quote?.syncable && quote.providerId === providerId, modelId);
    const expected = config.billing_expr[modelId];
    assert.equal(config.billing_mode[modelId], 'tiered_expr');
    assert.equal(quote.billing_expr, expected);
    const summary = page
      .locator(
        `[data-pricing-summary][data-pricing-provider="${providerId}"][data-pricing-model="${modelId}"]`,
      )
      .first();
    const summaryText = await summary.innerText();
    const imageOutput = providerId === 'google' ? 'output_image' : 'output';
    const label = { en: 'Image output', zh: '图片输出', ja: '画像出力' }[locale];
    assert.ok(summaryText.includes(label + ' ' + imageMoney(quote, imageOutput)), summaryText);
    if (providerId === 'google') assert.ok(summaryText.includes(imageMoney(quote, 'output')));
    else assert.ok(summaryText.includes(imageMoney(quote, 'input_image')));
    const formula = page
      .locator(`[data-expr-scope="unified-selected"][data-expr-quote-id="${quote.quoteId}"]`)
      .first();
    assert.ok(await formula.isVisible(), modelId + ' missing New API formula');
    assert.equal(await formula.locator('code').innerText(), expected);
    await formula.locator('button').first().click();
    await page.waitForFunction(
      (text) => navigator.clipboard.readText().then((value) => value === text),
      expected,
      { timeout: 4000 },
    );
    const standard = quoteAt(page, quote.quoteId);
    for (const [field, usd] of Object.entries(quote.sourcePrice))
      assert.equal(
        await standard
          .locator(`[data-pricing-row="cost:${field}"]`)
          .getAttribute('data-cny-amount'),
        String(Number((usd * 7).toPrecision(15))),
      );
    if (providerId === 'google') return;
  }
  if (
    providerId === 'openai' &&
    ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'].includes(modelId)
  ) {
    const detail = page.locator('main').filter({
      has: page.locator(`[data-pricing-provider="openai"][data-pricing-model="${modelId}"]`),
    });
    const standard = detail.locator('article[data-service-tier="standard"]');
    const batch = detail.locator('article[data-service-tier="batch"]');
    const text = await detail.innerText();
    assert.doesNotMatch(
      text,
      /missing-cost|selected_author_model_token_rates|reviewed-reference:|partial_images|svg_usage/,
    );
    if (locale !== 'en')
      assert.doesNotMatch(
        text,
        /Published rate|Streaming partial|SVG requires|SVG authoring|image-token price list|Batch image prices/i,
      );
    const labels = {
      en: ['Text input', 'Cached text input', 'Image input', 'Cached image input', 'Image output'],
      zh: ['文本输入', '文本缓存读取', '图片输入', '图片缓存读取', '图片输出'],
      ja: [
        'テキスト入力',
        'キャッシュ済みテキスト入力',
        '画像入力',
        'キャッシュ済み画像入力',
        '画像出力',
      ],
    };
    for (const card of [standard, batch]) {
      const rates = card.locator('[data-pricing-row][data-unit="per_million_tokens"] th');
      assert.deepEqual(await rates.allInnerTexts(), labels[locale], modelId);
    }
    assert.equal(await standard.locator('[data-pricing-row]').count(), 7);
    assert.equal(await batch.locator('[data-pricing-row]').count(), 5);
    for (const usage of ['cache_read', 'cache_read_image']) {
      const cache = standard.locator(
        `[data-pricing-row="cost:${usage}"] [data-condition="condition"]`,
      );
      assert.match(
        await cache.innerText(),
        { en: /unconfirmed/, zh: /尚未确认/, ja: /未確認/ }[locale],
      );
    }
    const preview = standard.locator(
      '[data-unit="additional_image_output_tokens_per_partial_image"] [data-condition="condition"]',
    );
    assert.match(
      await preview.innerText(),
      { en: /100 tokens/, zh: /100 个图片输出/, ja: /100 トークン/ }[locale],
    );
    const svg = standard.locator(
      '[data-unit="selected_author_model_token_rates"] [data-condition="condition"]',
    );
    assert.match(
      await svg.innerText(),
      { en: /separate token charge/, zh: /另按所选文本模型/, ja: /別途課金/ }[locale],
    );
    assert.match(
      await batch.locator('[data-price-explanation]').innerText(),
      { en: /unsupported/, zh: /不支持/, ja: /非対応/ }[locale],
    );
    assert.equal(await standard.getAttribute('data-syncable'), 'true');
    assert.equal(await batch.getAttribute('data-syncable'), 'false');
    assert.match(
      await standard.locator('[data-price-description]').innerText(),
      { en: /excludes SVG/, zh: /公式不含 SVG/, ja: /対象外/ }[locale],
    );
    assert.match(
      await standard.locator('[data-price-audit] pre').textContent(),
      /selected_author_model_token_rates/,
    );
    return;
  }
  const selected = view.selectedQuoteId ? quoteAt(page, view.selectedQuoteId) : null;
  const viewSummary = page.locator('[data-pricing-summary]').first();
  if (modelId === 'gpt-6.1-sol') {
    for (const name of ['Batch', 'Flex', 'Fast', 'Ultrafast']) {
      const reference = view.groups
        .flatMap(({ quotes }) => quotes)
        .find(({ priceList }) => priceList === name);
      const card = quoteAt(page, reference.quoteId);
      const rows = card.locator('[data-pricing-row]');
      assert.equal(await rows.count(), 10, name);
      assert.match(await card.innerText(), /Responses API/);
      assert.match(
        await card.locator('[data-pricing-row="cost:cache_write"]').innerText(),
        /30\s*(?:min|分钟|分)/,
      );
      assert.match(await bandText(rows.first()), /272000/);
    }
    assert.match(
      await selected.locator('[data-pricing-row="cost:input"]').innerText(),
      /\$2[\s\S]*¥14/,
    );
    assert.match(await bandText(selected.locator('[data-pricing-row="cost:input"]')), /272000/);
    assert.match(
      await selected.locator('[data-pricing-row="cost:output"]').innerText(),
      /\$10[\s\S]*¥70/,
    );
    assert.match(
      await bandText(selected.locator('[data-pricing-row="cost:tier-0:input"]')),
      /272001/,
    );
  } else if (modelId === 'grok-4.20-0309-non-reasoning') {
    const low = await bandText(selected.locator('[data-pricing-row="cost:input"]'));
    const high = await bandText(selected.locator('[data-pricing-row="cost:tier-0:input"]'));
    assert.match(low, /199999/);
    assert.match(high, /200000/);
    assert.doesNotMatch(high, /200001/);
  } else if (modelId === 'claude-haiku-5-5') {
    assert.match(await bandText(selected.locator('[data-pricing-row="cost:input"]')), /100000/);
    assert.match(
      await bandText(selected.locator('[data-pricing-row="cost:tier-0:input"]')),
      /100001/,
    );
    assert.match(
      await selected.locator('[data-price-description]').innerText(),
      {
        en: /100,000 prompt tokens, including cache reads and writes/,
        zh: /100,000 Token（含缓存读写）/,
        ja: /キャッシュ読書込を含むプロンプトが100,000トークン/,
      }[locale],
    );
    const all = view.groups.flatMap(({ quotes }) => quotes);
    const batch = quoteAt(page, all.find(({ priceList }) => priceList.startsWith('Batch')).quoteId);
    await batch.locator('[data-pricing-row="cost:cache_read"]').waitFor();
    await batch.locator('[data-pricing-row="cost:cache_write_1h"]').waitFor();
    assert.match(
      await batch.locator('[data-pricing-row="cost:cache_write"]').innerText(),
      /5\s*(?:min|分钟|分)/,
    );
    assert.match(
      await quoteAt(
        page,
        all.find(({ priceList }) => priceList.includes('inference_geo=us')).quoteId,
      )
        .locator('[data-price-list]')
        .innerText(),
      /inference_geo=us/,
    );
  } else if (modelId === 'doubao-seedance-2-5-260628') {
    assert.match(await viewSummary.innerText(), /¥42–¥77/);
    assert.doesNotMatch(await viewSummary.innerText(), /4K/);
    assert.deepEqual(
      await selected
        .locator('[data-pricing-row]')
        .evaluateAll((rows) => rows.map((row) => Number(row.dataset.cnyAmount))),
      [70, 42, 70, 42, 77, 46],
    );
    const held = page.locator('[data-quote-status="validation-held"]');
    const rows = held.locator('[data-pricing-row]');
    assert.deepEqual(
      await rows.evaluateAll((entries) =>
        entries.map((row) => [Number(row.dataset.sourceAmount), row.innerText.includes('4K')]),
      ),
      [
        [31, true],
        [19, true],
      ],
    );
    assert.match(
      await held.locator('[data-condition="minimumUsage"]').innerText(),
      {
        en: /output token count reported by the API/,
        zh: /接口返回的输出 Token 数/,
        ja: /APIが返す出力トークン数/,
      }[locale],
    );
    assert.match(await held.innerText(), /Draft and final are two separately charged tasks/);
  } else if (modelId === 'wan3.0-video') {
    const card = page
      .locator('[data-quote-id]')
      .filter({
        hasText:
          providerId === 'alibaba-cn'
            ? 'cn-beijing-task-online-original'
            : 'sg-international-task-online-original',
      })
      .first();
    const row = card.locator('[data-pricing-row*="720P"]');
    assert.equal(await row.getAttribute('data-unit'), 'per_second');
    if (providerId === 'alibaba-cn') {
      assert.equal(await row.getAttribute('data-source-currency'), 'CNY');
      assert.equal(await row.getAttribute('data-source-amount'), '0.6');
      assert.match(await card.locator('[data-price-example="720P"]').innerText(), /¥9(?:\D|$)/);
    } else {
      assert.equal(await row.getAttribute('data-source-currency'), 'USD');
      assert.equal(await row.getAttribute('data-cny-amount'), '0.7');
    }
    await card.locator('[data-condition="failedTasksFree"]').waitFor();
  } else if (modelId === 'glm-4.7') {
    assert.equal(await quoteAt(page, 'upstream:zhipuai:glm-4.7:CNY').count(), 0);
    assert.equal(await selected.locator('[data-pricing-row="cost:cache_write"]').count(), 0);
    assert.match(await bandText(selected.locator('[data-pricing-row="cost:input"]')), /31999/);
  } else if (modelId === 'gemini-3.8-flash') {
    // Announced rates only exist while the official page publishes a dated future price cut.
    const quote = view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ quoteId }) => quoteId === view.selectedQuoteId);
    const conditions = ['starts', 'through', 'announcedPrices'];
    if (quote.originalQuote.conditions.announcedPrices) {
      const labels = {
        en: ['Effective from', 'Valid through', 'Announced rates', 'Cache read'],
        zh: ['生效时间', '有效期截至', '已公布费率', '缓存读取'],
        ja: ['適用開始', '有効期限', '発表済み料金', 'キャッシュ読み取り'],
      };
      for (const [index, key] of [...conditions, 'cache_read'].entries()) {
        const node = selected.locator(`[data-condition="${key}"]`).first();
        assert.equal(await node.locator('span').first().innerText(), labels[locale][index]);
      }
    } else {
      for (const key of conditions)
        assert.equal(await selected.locator(`[data-condition="${key}"]`).count(), 0, key);
    }
  } else if (modelId === 'MiniMax-H3') {
    assert.match(await viewSummary.innerText(), new RegExp(messages[locale].multi));
    await selected.locator('[data-condition="freeQuantity"]').first().waitFor();
  } else if (modelId === 'image-01-live') {
    assert.equal(await viewSummary.getAttribute('data-pricing-summary'), 'fixed');
    assert.match(await viewSummary.innerText(), /¥0.025/);
  }
}

export async function checkDisplayPricing({
  page,
  config,
  goto,
  select,
  snapshot,
  catalog,
  coverage,
  locale,
  readCopy,
}) {
  const labels = messages[locale];
  const models = (provider, model) => catalog[provider].models[model];
  const allCategories = new Set(coverage.models.flatMap(({ categories }) => categories));
  const samples = new Map();
  const include = (row) => samples.set(keyFor(row.providerId, row.modelId), row);
  for (const [providerId, modelId] of sampleModels) {
    const entry = coverage.models.find(
      (row) => row.providerId === providerId && row.modelId === modelId,
    );
    if (entry) include(entry);
  }
  for (const category of allCategories) {
    if ([...samples.values()].some((entry) => entry.categories.includes(category))) continue;
    const eligible = coverage.models.filter((entry) => entry.categories.includes(category));
    include(
      eligible.find((entry) =>
        models(entry.providerId, entry.modelId).pricing_view.groups.some(({ quotes }) =>
          quotes.some(({ displayRows }) => displayRows.length),
        ),
      ) ?? eligible[0],
    );
  }
  for (const { providerId, modelId } of samples.values()) {
    assert.ok(models(providerId, modelId).pricing_view);
  }

  // The focused list model exercises cards, expansion and navigation without a long initial grid.
  const seedance = 'doubao-seedance-2-5-260628';
  await goto(select('volcengine'));
  await page.getByRole('button', { name: labels.cards, exact: true }).click();
  const card = page
    .locator('article')
    .filter({ has: page.locator('[data-pricing-summary="range"]') })
    .filter({ hasText: seedance });
  assert.match(await card.locator('[data-pricing-summary]').first().innerText(), /¥42–¥77/);
  await assertNoPageOverflow(page);
  await snapshot(page, locale + '-structured-card');
  await page.getByRole('button', { name: labels.table, exact: true }).click();
  const row = page
    .getByRole('row')
    .filter({ has: page.locator('[data-pricing-summary="range"]') })
    .filter({ hasText: seedance })
    .first();
  assert.match(await row.locator('[data-pricing-summary]').innerText(), /¥42–¥77/);
  await row.locator('button[aria-expanded="false"]').click();
  const expanded = quoteAt(page, models('volcengine', seedance).pricing_view.selectedQuoteId);
  await expanded.waitFor();
  await assertNoPageOverflow(page);
  await expanded
    .locator('[data-pricing-row]')
    .first()
    .evaluate((row) =>
      row.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }),
    );
  await snapshot(page, locale + '-structured-table');

  await goto(select('openai'));
  await page.getByRole('button', { name: labels.table, exact: true }).click();
  const [textCache, imageCache] = {
    en: ['Cached text input', 'Cached image input'],
    zh: ['文本缓存读取', '图片缓存读取'],
    ja: ['キャッシュ済みテキスト入力', 'キャッシュ済み画像入力'],
  }[locale];
  for (const model of ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst']) {
    const view = models('openai', model).pricing_view;
    const quote = view.groups.flatMap((group) => group.quotes).find((entry) => entry.selected);
    const cell = page
      .getByRole('row')
      .filter({
        has: page.locator(`[data-pricing-provider="openai"][data-pricing-model="${model}"]`),
      })
      .locator('td')
      .nth(4);
    await cell.scrollIntoViewIfNeeded();
    assert.ok(await cell.isVisible(), model);
    assert.deepEqual(
      (await cell.innerText()).split('\n'),
      [
        textCache + ' ' + imageMoney(quote, 'cache_read'),
        imageCache + ' ' + imageMoney(quote, 'cache_read_image'),
      ],
      model,
    );
  }
  await assertNoPageOverflow(page);
  await snapshot(page, locale + '-image-cache-table');

  const evidence = {};
  let visibleRows = 0;
  for (const { providerId, modelId, categories } of samples.values()) {
    await goto(select(providerId, modelId));
    const view = models(providerId, modelId).pricing_view;
    await page
      .locator(`[data-pricing-provider="${providerId}"][data-pricing-model="${modelId}"]`)
      .first()
      .waitFor();
    const renderedRows = await compareVisibleQuotes(page, view, labels, locale);
    visibleRows += renderedRows;
    await exactRepresentativePrices(page, locale, providerId, modelId, view, config);
    await assertNoPageOverflow(page);
    for (const category of categories)
      evidence[category] ??= {
        providerId,
        modelId,
        groups: view.groups.map(({ groupId }) => groupId),
        renderedRows,
      };
    if (
      sampleModels
        .slice(0, 4)
        .some(([provider, model]) => provider === providerId && model === modelId) ||
      (providerId === 'zai' && modelId === 'glm-5.4') ||
      (providerId === 'openai' && modelId.startsWith('gpt-image-2.6-')) ||
      modelId === 'gemini-nano-banana-3'
    ) {
      await page
        .getByRole('heading', { name: labels.heading, exact: true })
        .scrollIntoViewIfNeeded();
      await snapshot(page, locale + '-' + modelId);
    }
  }
  const verifiedPriceTargets = [];
  const [inputLabel, outputLabel] = {
    en: ['Input', 'Output'],
    zh: ['输入', '输出'],
    ja: ['入力', '出力'],
  }[locale];
  for (const [providerId, modelId, quoteId] of corePriceTargets) {
    const view = models(providerId, modelId).pricing_view;
    assert.equal(view.selectedQuoteId, quoteId);
    assert.equal(view.summary.quoteId, quoteId);
    const quote = view.groups
      .flatMap((group) => group.quotes)
      .find((entry) => entry.quoteId === quoteId);
    assert.ok(quote?.selected && quote.syncable, quoteId + ' selected syncable tariff');
    assert.equal(config.billing_mode[modelId], 'tiered_expr', quoteId);
    assert.equal(quote.billing_expr, config.billing_expr[modelId], quoteId + ' New API formula');

    await goto(select(providerId, modelId));
    const summary = page
      .locator(
        `[data-pricing-summary][data-pricing-provider="${providerId}"][data-pricing-model="${modelId}"]`,
      )
      .first();
    await summary.waitFor();
    const summaryText = (await summary.innerText()).replace(/\s+/g, ' ').trim();
    const { input, output } = view.summary;
    const expected = `${inputLabel} ¥${input} · ${outputLabel} ¥${output} · ${labels.unit}`;
    assert.ok(summaryText.includes(expected), quoteId + ' ' + summaryText);
    await compareVisibleQuotes(page, view, labels, locale);
    const card = quoteAt(page, quoteId);
    assert.equal(await card.count(), 1, quoteId);
    if (modelId === 'gemini-helium') {
      const cacheMode = card.locator('[data-condition="cacheMode"]');
      assert.ok(await cacheMode.isVisible(), quoteId + ' cache mode');
      assert.equal(
        await cacheMode.innerText(),
        {
          en: 'Cache mode · Implicit caching only',
          zh: '缓存模式 · 仅支持隐式缓存',
          ja: 'キャッシュ方式 · 暗黙キャッシュのみ',
        }[locale],
      );
    }
    assert.equal(
      await card.locator(`a[href="${quote.source.url}"]`).count(),
      1,
      quoteId + ' official source link',
    );
    const renderedRows = await card.locator('[data-pricing-row]').count();
    assert.ok(renderedRows > 0, quoteId + ' missing tariff rows');
    const formula = page.locator(
      `[data-expr-scope="unified-selected"][data-expr-quote-id="${quoteId}"]`,
    );
    await formula.waitFor();
    const billingExpr = await formula.locator('code').innerText();
    assert.equal(billingExpr, quote.billing_expr, quoteId);
    assert.equal(await readCopy(formula.locator('button')), billingExpr, quoteId + ' copy');
    await formula.scrollIntoViewIfNeeded();
    await snapshot(page, locale + '-target-' + providerId + '-' + modelId);
    await assertNoPageOverflow(page);
    verifiedPriceTargets.push({
      providerId, modelId, quoteId, renderedRows, summaryText, billingExpr,
    });
  }
  assert.deepEqual(Object.keys(evidence).sort(), [...allCategories].sort());
  return { visibleRows, evidence, verifiedPriceTargets };
}

export async function checkPricingReviewFindings({
  page,
  goto,
  select,
  current,
  catalog,
  coverage,
  selection,
  locale,
  mobile,
  respond,
}) {
  const models = (provider, model) => catalog[provider].models[model];
  const visit = async (provider, model) => {
    await goto(select(provider, model));
    await page
      .locator(`[data-pricing-provider="${provider}"][data-pricing-model="${model}"]`)
      .first()
      .waitFor();
  };
  const row = (quote, id) => quote.locator(`[data-pricing-row="${id}"]`);
  const prepareChecks = async (attemptedAt, results) => {
    // Hash navigation reuses the document. Start the next visit with a fresh status
    // request, since a visibility event during a pending read is intentionally ignored.
    await page.goto('about:blank');
    respond({
      schemaVersion: 1,
      publishedVersion: { candidateId: current.releaseId, sourceSha: current.sourceSha },
      attemptedAt,
      runtime: { url: 'https://github.com/naoshengyun/llm-metadata/actions/runs/1' },
      results,
    });
  };
  const findings = [];
  const missingOriginalCny = selectMissingOriginalCnyDisplayEntry(catalog, coverage);
  let checks = 0;
  const verify = async (name, check) => {
    checks++;
    try {
      await check();
    } catch (error) {
      findings.push(name + ' – ' + error.message);
    }
  };

  await verify('OpenAI structured tiers replace legacy rows in the price table', async () => {
    await visit('openai', 'gpt-6.2-astra');
    const selected = page.locator('[data-syncable="true"]');
    assert.equal(await selected.locator('[data-pricing-row*="context_over_200k"]').count(), 0);
    assert.equal(await row(selected, 'cost:input').getAttribute('data-source-amount'), '8');
    assert.equal(await row(selected, 'cost:tier-0:input').getAttribute('data-source-amount'), '16');
    assert.equal(
      await row(selected, 'cost:tier-0:output').getAttribute('data-source-amount'),
      '60',
    );
    assert.match(await bandText(row(selected, 'cost:input')), /272000/);
    assert.match(await bandText(row(selected, 'cost:tier-0:input')), /272001/);
    assert.match(await selected.locator('pre').textContent(), /context_over_200k/);
    for (const id of ['cost:cache_write', 'cost:tier-0:cache_write'])
      assert.match(
        await row(selected, id).locator('th').innerText(),
        { en: /30 min/, zh: /30 分钟/, ja: /30 分/ }[locale],
      );
    const longLabel = await row(selected, 'cost:cache_write_12h').locator('th').innerText();
    assert.equal((longLabel.match(/12/g) ?? []).length, 1);
    assert.doesNotMatch(longLabel, /720/);
  });

  if (models('openai', 'gpt-6.3-astra')) {
    await verify('Astra shows the reviewed 12-hour cache write in both input tiers', async () => {
      await visit('openai', 'gpt-6.3-astra');
      const selectedQuoteId = models('openai', 'gpt-6.3-astra').pricing_view.selectedQuoteId;
      assert.equal(selectedQuoteId, 'us-openai-gpt-6.3-astra-global-standard');
      const quote = quoteAt(page, selectedQuoteId);
      assert.equal(
        await quote.locator('a[href="https://developers.openai.com/api/docs/pricing.md"]').count(),
        1,
      );
      for (const [prefix, usd, cny, threshold] of [
        ['cost', '20', '140', /272000/],
        ['cost:tier-0', '40', '280', /272001/],
      ]) {
        const rate = row(quote, prefix + ':cache_write_12h');
        assert.equal(await rate.getAttribute('data-source-amount'), usd);
        assert.equal(await rate.getAttribute('data-cny-amount'), cny);
        assert.equal(await rate.getAttribute('data-source-currency'), 'USD');
        assert.match(await rate.locator('th').innerText(), /12/);
        assert.match(await bandText(rate), threshold);
        assert.match(
          await row(quote, prefix + ':cache_write').locator('th').innerText(),
          { en: /30 min/, zh: /30 分钟/, ja: /30 分/ }[locale],
        );
      }
      for (const [id, usd, cny, threshold] of [
        ['cost:input_audio', '8', '56', /272000/],
        ['cost:tier-0:input_audio', '16', '112', /272001/],
      ]) {
        const rate = row(quote, id);
        assert.equal(await rate.getAttribute('data-source-amount'), usd);
        assert.equal(await rate.getAttribute('data-cny-amount'), cny);
        assert.equal(await rate.getAttribute('data-source-currency'), 'USD');
        assert.match(await bandText(rate), threshold);
      }
      const formula = page.locator(
        '[data-expr-scope="unified-selected"][data-expr-quote-id="' + selectedQuoteId + '"]',
      );
      assert.equal(
        await formula.locator('code').innerText(),
        models('openai', 'gpt-6.3-astra').cost.publication_expr,
      );
      assert.match(await formula.locator('code').innerText(), /ai \* 56.*ai \* 112/);
    });
  }

  await verify('Independent OpenAI evidence reaches every applicable tariff and cache row', async () => {
    const roleLabels = {
      en: { 'official-list': 'Official list price', 'promotion-reference': 'Promotion reference' },
      zh: { 'official-list': '官网列表原价', 'promotion-reference': '促销参考' },
      ja: { 'official-list': '公式リスト基準価格', 'promotion-reference': 'プロモーション参考' },
    }[locale];
    for (const expected of openAiOfficialRows()) {
      await visit('openai', expected.model);
      const card = quoteAt(page, `reviewed-reference:${expected.id}`);
      assert.equal(await card.count(), 1, expected.id);
      assert.equal(await card.getAttribute('data-service-name'), expected.service);
      assert.equal(await card.getAttribute('data-price-role'), expected.priceRole);
      assert.equal(await card.getAttribute('data-quote-status'), 'reference-only');
      assert.equal(await card.getAttribute('data-syncable'), 'false');
      assert.ok(await card.locator('details').first().evaluate((details) => details.open));
      const summary = await card.locator('summary').first().innerText();
      assert.match(summary, new RegExp(expected.service));
      if (roleLabels[expected.priceRole]) assert.match(summary, new RegExp(roleLabels[expected.priceRole]));
      assert.doesNotMatch(await card.innerText(), /pending-effective|Awaiting effective date|等待官方价目生效|公式料金の発効待ち/);
      for (const [band, prefix] of [
        [expected.short, 'cost'],
        [expected.long, 'cost:tier-0'],
      ])
        for (const [usage, amount] of Object.entries(band))
          assert.equal(
            await row(card, `${prefix}:${usage}`).getAttribute('data-source-amount'),
            String(amount),
            `${expected.id} ${prefix}:${usage}`,
          );
      for (const id of ['cost:cache_write', 'cost:tier-0:cache_write'])
        assert.match(
          await row(card, id).locator('th').innerText(),
          { en: /30 min/, zh: /30 分钟/, ja: /30 分/ }[locale],
        );
      assert.equal(await card.locator('[data-pricing-row]').count(), 10);
      for (const prefix of ['cost', 'cost:tier-0']) {
        const band = row(card, `${prefix}:input`).locator('xpath=ancestor::*[@data-rate-band][1]');
        assert.deepEqual(
          await band.locator('[data-pricing-row]').evaluateAll((rows) =>
            rows.map((entry) => entry.dataset.pricingRow),
          ),
          ['input', 'output', 'cache_read', 'cache_write', 'cache_write_12h'].map(
            (usage) => `${prefix}:${usage}`,
          ),
        );
      }
      if (expected.priceRole === 'official-list')
        assert.equal(await card.locator('[data-condition="listChargingStarts"]').count(), 1);
      if (expected.priceRole === 'promotion-reference')
        assert.equal(await card.locator('[data-condition="promotionThrough"]').count(), 1);
      assert.equal(await card.locator('[data-condition="effectiveAt"]').count(), 0);
      assert.equal(await page.locator('[data-service-name="Flex"]').count(), 0);
      await assertNoPageOverflow(page);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-quote-id]').first().waitFor();
    assert.ok(
      await page
        .locator('[data-quote-id] > details')
        .evaluateAll((details) => details.every((entry) => entry.open)),
    );
  });

  await verify('User-hidden Standard background windows leave no cards, summaries or navigation', async () => {
    const titles = {
      en: /Background completion/,
      zh: /后台完成窗口/,
      ja: /バックグラウンド完了期間/,
    }[locale];
    for (const expected of openAiBackgroundRows()) {
      await visit('openai', expected.model);
      assert.equal(await quoteAt(page, `reviewed-reference:${expected.id}`).count(), 0, expected.id);
      assert.equal(await page.locator('[data-price-role="background-reference"]').count(), 0);
      assert.equal(await page.locator(`[data-completion-window="${expected.completionWindow}"]`).count(), 0);
      assert.equal(await page.locator('[data-base-quote-reference]').count(), 0);
      const selected = quoteAt(page, expected.baseQuoteId);
      assert.equal(await selected.count(), 1, expected.baseQuoteId);
      assert.equal(await selected.getAttribute('data-syncable'), 'true');
      const expectedBase = models('openai', expected.model).pricing_view.groups
        .flatMap(({ quotes }) => quotes)
        .find(({ quoteId }) => quoteId === expected.baseQuoteId);
      const expectedVisibleRows = expectedBase.displayRows.filter(
        (row) => !row.rowId.includes(':context_over_200k:'),
      );
      assert.equal(
        await selected.locator('[data-pricing-row]').count(),
        expectedVisibleRows.length,
      );
      const body = await page.locator('body').innerText();
      assert.ok(!body.includes(expected.id), expected.id);
      assert.doesNotMatch(body, titles);
      const emptyScopes = await page.locator('section[data-pricing-scope]').evaluateAll((scopes) =>
        scopes.filter((scope) => !scope.querySelector('article[data-quote-id]')).map((scope) => scope.id),
      );
      assert.deepEqual(emptyScopes, []);
      await assertNoPageOverflow(page);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-quote-id]').first().waitFor();
    assert.equal(await page.locator('[data-price-role="background-reference"]').count(), 0);
    assert.ok(
      await page
        .locator('[data-quote-id] > details')
        .evaluateAll((details) => details.every((entry) => entry.open)),
    );
  });

  await verify('Unselected upstream references disappear while selected upstream primary prices remain', async () => {
    await visit('openai', 'gpt-6.1-sol');
    assert.equal(await page.locator('[data-quote-id^="upstream:"]').count(), 0);
    assert.equal(await page.locator('[data-reference-kind="upstream"]').count(), 0);
    assert.doesNotMatch(
      await page.locator('body').innerText(),
      { en: /Upstream catalog reference/, zh: /上游目录参考价/, ja: /上流カタログ参考料金/ }[locale],
    );
    const positions = await page.locator('section[data-reference-kind]').evaluateAll((scopes) =>
      scopes.map((scope) => scope.dataset.referenceKind),
    );
    assert.deepEqual(positions, ['official']);
    for (const band of await page.locator('[data-rate-band]').all()) {
      const order = await band.locator('[data-pricing-row]').evaluateAll((rows) =>
        rows.map((row) => row.dataset.pricingRow.split(':').at(-1)),
      );
      const ranks = { input: 1, output: 2, cache_read: 3, cache_write: 4, cache_write_12h: 5 };
      const core = order.filter((id) => ranks[id]);
      assert.deepEqual(core, [...core].sort((a, b) => ranks[a] - ranks[b]), core.join(', '));
    }
    for (const label of await page.locator('[data-pricing-row$=":cache_write"] th').allTextContents())
      assert.match(label, new RegExp('30\\s*' + { en: 'min', zh: '分钟', ja: '分' }[locale]));

    await visit('openai', 'gpt-5.4');
    const selected = quoteAt(page, 'upstream:openai:gpt-5.4:USD');
    assert.equal(await selected.count(), 1);
    assert.equal(await selected.getAttribute('data-syncable'), 'true');
    assert.equal(await selected.locator('[data-pricing-row]').count(), 6);
    const selectedScope = selected.locator('xpath=ancestor::section[@data-pricing-scope][1]');
    assert.equal(await selectedScope.getAttribute('data-reference-kind'), 'official');
    assert.match(
      await selected.locator('summary h3').innerText(),
      { en: /Current selected tariff/, zh: /当前选中价目/, ja: /選択中の料金/ }[locale],
    );
    assert.equal(await page.locator('[data-reference-kind="upstream"]').count(), 0);
    assert.equal(await selected.locator('[data-price-list]').count(), 0);
    await selected.locator('[data-price-audit] > summary').click();
    assert.match(
      await selected.locator('[data-price-audit]').innerText(),
      /fixed upstream primary or original CNY sheet/,
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await selected.waitFor();
    assert.equal(await selected.getAttribute('data-syncable'), 'true');
    const emptyScopes = await page.locator('section[data-pricing-scope]').evaluateAll((scopes) =>
      scopes.filter((scope) => !scope.querySelector('article[data-quote-id]')).map((scope) => scope.id),
    );
    assert.deepEqual(emptyScopes, []);
    await assertNoPageOverflow(page);

    for (const [model, officialQuoteId] of [
      ['morph-glm52-744b', 'us-morph-morph-glm52-744b-standard'],
      ['morph-glm53-744b', 'us-morph-morph-glm53-744b-standard'],
      ['morph-glm53flash', 'us-morph-morph-glm53flash-standard'],
    ]) {
      assert.equal(selection[model], officialQuoteId);
      const quotes = models('morph', model).pricing_view.groups.flatMap((group) => group.quotes);
      assert.deepEqual(
        quotes.filter((quote) => quote.selected).map((quote) => quote.quoteId),
        [officialQuoteId],
      );
      assert.ok(!quotes.some((quote) => quote.quoteId.startsWith('upstream:')));
      await visit('morph', model);
      const official = quoteAt(page, officialQuoteId);
      assert.equal(await official.count(), 1, officialQuoteId);
      assert.equal(await official.getAttribute('data-syncable'), 'true', officialQuoteId);
      assert.equal(await quoteAt(page, `upstream:morph:${model}:USD`).count(), 0, model);
    }
  });

  await verify('Documented cache TTLs stay scoped to each tariff', async () => {
    for (const [provider, model, quoteId, minutes] of [
      ['moonshotai-cn', 'kimi-k3', 'cn-moonshot-kimi-k3-standard', 5],
      ['moonshotai-cn', 'kimi-k3', 'cn-moonshot-kimi-k3-batch', 5],
      ['alibaba-cn', 'qwen-flash', 'dashscope--qwen-flash--cn-beijing-online-original-explicit', 5],
      [
        'alibaba',
        'qwen-flash',
        'dashscope--qwen-flash--sg-international-online-original-explicit',
        5,
      ],
    ]) {
      await visit(provider, model);
      const card = page.locator(`[data-quote-id="${quoteId}"]`);
      const details = card.locator('details').first();
      if ((await details.getAttribute('open')) === null)
        await details.locator('summary').first().click();
      for (const label of await card
        .locator('[data-pricing-row$=":cache_write"] th')
        .allTextContents())
        assert.match(
          label,
          new RegExp(minutes + ' ' + { en: 'min', zh: '分钟', ja: '分' }[locale]),
        );
      for (const label of await card
        .locator('[data-pricing-row$=":cache_write_1h"] th')
        .allTextContents())
        assert.doesNotMatch(label, /60/);
    }
  });

  await verify('Incomplete new upstream tariffs have no public price cards', async () => {
    for (const [provider, model] of [
      ['sarvam', 'deepseekv4.1-flash-1017'],
      ['thinkingmachines', 'thinkingmachines/Inkling-2-Mini'],
      ['cohere', 'north-mini-code-1.0'],
      ['openai', 'gpt-6.2-astra-healthcare'],
      ['alibaba', 'qwen3-vl-30b-a3b'],
      ['mistral', 'ministral-14b-latest'],
    ]) {
      if (!catalog[provider]?.models[model]) {
        await goto(select(provider));
        await page.locator(`[data-pricing-provider="${provider}"]`).first().waitFor();
        assert.equal(
          await page.locator(`[data-pricing-provider="${provider}"][data-pricing-model="${model}"]`).count(),
          0,
          model,
        );
        continue;
      }
      await visit(provider, model);
      assert.equal(await page.locator('article[data-quote-id]').count(), 0, model);
      assert.doesNotMatch(
        await page.locator('body').innerText(),
        /approved-deferred-evidence|source-currency-correction/,
        model,
      );
    }
  });

  await verify('Macaron shows cache conditions for current prices and hides withdrawn prices', async () => {
    for (const [model, amounts] of Object.entries({
      'mindlab/macaron-v1-tall': [0.45, 2.6, 0.08, 0.08, 3.15, 18.2, 0.56, 0.56],
      'mindlab/macaron-v1.1-coding-venti': [1.19, 3.74, 0.22, 0.22, 8.33, 26.18, 1.54, 1.54],
      'mindlab/macaron-v1.1-venti': [1.19, 3.74, 0.22, 0.22, 8.33, 26.18, 1.54, 1.54],
      'mindlab/macaron-v1.1-venti-pro': [2, 10, 0.1, 0.1, 14, 70, 0.7, 0.7],
    })) {
      const entry = catalog.alibaba.models[model];
      if (!entry) continue;
      await visit('alibaba', model);
      const card = quoteAt(page, `upstream:alibaba:${model}:USD`);
      if (entry.cnyPrice.status === 'withdrawn') {
        assert.equal(await card.count(), 0, model);
        continue;
      }
      assert.equal(await card.count(), 1, model);
      assert.equal(await card.getAttribute('data-syncable'), 'true', model);
      for (const [index, usage] of ['input', 'output', 'cache_read', 'cache_write'].entries()) {
        const rate = row(card, `cost:${usage}`);
        assert.equal(await rate.getAttribute('data-source-amount'), String(amounts[index]), model);
        assert.equal(await rate.getAttribute('data-cny-amount'), String(amounts[index + 4]), model);
        assert.equal(await rate.getAttribute('data-source-currency'), 'USD', model);
      }
      const write = row(card, 'cost:cache_write');
      assert.match(
        await write.locator('th').innerText(),
        { en: /5 min/, zh: /5 分钟/, ja: /5 分/ }[locale],
        model,
      );
      for (const [key, value] of [
        ['cacheMinimumInputTokens', '1024'],
        ['cacheWriteTtlSeconds', '300'],
        ['cacheHitRenewsTtl', 'true'],
        ['cacheWriteIncludedInInput', 'false'],
      ])
        assert.equal(
          await card.locator(`[data-condition="${key}"]`).first().getAttribute('data-condition-value'),
          value,
          `${model} ${key}`,
        );
      await assertNoPageOverflow(page);
    }
  });

  await verify(
    'Price explanations are readable and technical originals stay in audit details',
    async () => {
      const { providerId, modelId, controlled } = missingOriginalCny;
      const providerPath = `api/${locale === 'en' ? '' : `i18n/${locale}/`}providers/${providerId}.json`;
      const routePattern = `**/${providerPath}`;
      const fixtureRoute = async (route) => {
        const response = await route.fetch();
        const provider = await response.json();
        provider.models[modelId] = controlledMissingOriginalCnyModel(
          catalog,
          providerId,
          modelId,
        );
        await route.fulfill({ response, json: provider });
      };
      if (controlled) await page.route(routePattern, fixtureRoute);
      const serviceResponse = page.waitForResponse(
        (response) => new URL(response.url()).pathname.endsWith('/' + providerPath),
      ).then((response) => ({ response }), (error) => ({ error }));
      // Reset the locale's provider cache and capture the actual localized service response.
      await page.reload({ waitUntil: 'domcontentloaded' });
      try {
        await visit(providerId, modelId);
        const service = await serviceResponse;
        assert.ok(
          service.response,
          `${providerId}/${modelId} service response: ${service.error?.message}`,
        );
        assert.ok(service.response.ok(), `${providerId}/${modelId} service response status`);
        assertMissingOriginalCnyBinding(
          await service.response.json(),
          missingOriginalCny,
          'Service response',
        );
        assert.equal(await page.locator('article[data-quote-id]').count(), 0, modelId);
        const summary = page.locator(
          `[data-pricing-summary="unavailable"][data-pricing-provider="${providerId}"][data-pricing-model="${modelId}"]`,
        );
        assert.equal(await summary.count(), 1, modelId + ' summary identity');
        assert.ok(await summary.isVisible(), modelId + ' summary visibility');
        const expected = { en: 'No current price', zh: '暂无现行价格', ja: '現在の料金なし' }[locale];
        assert.equal(await summary.innerText(), expected, modelId + ' summary translation');
        const detail = page.locator('main').filter({ has: summary });
        const notice = detail.locator('[data-price-status="missing"]');
        assert.equal(await notice.count(), 1, modelId + ' notice identity');
        assert.ok(await notice.isVisible(), modelId + ' notice visibility');
        assert.equal(await notice.innerText(), expected, modelId + ' notice translation');
        assert.doesNotMatch(
          await page.locator('body').innerText(),
          /missing-original-CNY/,
          modelId,
        );
      } finally {
        if (controlled) await page.unroute(routePattern, fixtureRoute);
      }
      await visit('inception', 'mercury-2');
      assert.equal(await page.locator('article[data-quote-id]').count(), 0);
      assert.doesNotMatch(
        await page.locator('body').innerText(),
        /approved-deferred-evidence:complete-tariff-requires-source-currency/,
      );
      const cases = [
        [
          'openai',
          'gpt-6.1-sol',
          'Different service tier',
          {
            en: 'This service tier is reference only and must be selected separately. Regional and caching conditions still apply.',
            zh: '此服务档仅供参考，需单独选定；仍须遵循区域和缓存条件。',
            ja: 'このサービス階層は参考情報で、別途選択が必要です。リージョンとキャッシュ条件も適用されます。',
          },
        ],
        [
          'google',
          'gemini-3.8-flash',
          'Explicit cache storage charges',
          {
            en: 'Cache storage is charged by duration and cannot currently be fully synchronized. See the tariff below for the published conditions.',
            zh: '缓存存储按时长另行收费，当前尚不能完整同步；已公布条件见价目明细。',
            ja: 'キャッシュ保存は時間に応じて別途課金され、現在は完全な同期に未対応です。公表済みの条件は料金明細をご確認ください。',
          },
        ],
      ];
      for (const [provider, model, original, labels] of cases) {
        await visit(provider, model);
        const card = page
          .locator('[data-quote-id]')
          .filter({ has: page.locator('[data-audit-reason]').filter({ hasText: original }) })
          .first();
        const disclosure = card.locator('details').first();
        if ((await disclosure.getAttribute('open')) === null)
          await disclosure.locator('summary').first().click();
        assert.equal(await card.locator('[data-price-explanation]').innerText(), labels[locale]);
        assert.equal(await card.locator('[data-audit-reason]').isVisible(), false);
        assert.ok(!(await card.innerText()).includes(original));
        await card.locator('[data-price-audit] > summary').click();
        assert.ok(await card.locator('[data-audit-reason]').isVisible());
        assert.ok((await card.locator('[data-audit-reason]').innerText()).includes(original));
      }
    },
  );

  await verify(
    'Technical descriptions stay in audit with readable billing conditions',
    async () => {
      for (const model of [
        'doubao-seedance-2-0-260128',
        'doubao-seedance-2-0-fast-260128',
        'doubao-seedance-2-0-mini-260615',
      ]) {
        await visit('volcengine', model);
        const card = page.locator(
          `[data-quote-id="volcengine--${model}--cn-beijing-task-online-original"]`,
        );
        const disclosure = card.locator('details').first();
        if ((await disclosure.getAttribute('open')) === null)
          await disclosure.locator('summary').first().click();
        assert.doesNotMatch(
          await card.innerText(),
          /usage[.]completion_tokens|fixed schema condition|Last unconditional fallback/,
        );
        const description = await card.locator('[data-price-description]').innerText();
        assert.match(
          description,
          { en: /reported output tokens/, zh: /返回的输出 Token/, ja: /返された出力トークン/ }[
            locale
          ],
        );
        assert.match(description, { en: /minimum/, zh: /最低/, ja: /最低/ }[locale]);
        assert.match(
          description,
          { en: /Failed generations are free/, zh: /生成失败不收费/, ja: /生成失敗は無料/ }[locale],
        );
        await card.locator('[data-price-audit] > summary').click();
        assert.match(
          await card.locator('[data-audit-description]').innerText(),
          /Last unconditional fallback/,
        );
      }
      await visit('volcengine', 'doubao-seedance-2-5-260628');
      const minimum = page.locator('[data-condition="minimumUsage"]').first();
      await minimum.evaluate((node) => {
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          if (parent.tagName === 'DETAILS') parent.open = true;
        }
      });
      assert.doesNotMatch(await minimum.innerText(), /usage[.]completion_tokens/);
      assert.match(
        await minimum.innerText(),
        { en: /aspect ratio and duration/, zh: /宽高比和时长/, ja: /縦横比・時間/ }[locale],
      );
      await visit('openai', 'gpt-image-2.5-sunburst');
      const image = page.locator(
        '[data-quote-id="us-openai-gpt-image-2.5-sunburst-direct-images-standard"]',
      );
      const details = image.locator('details').first();
      if ((await details.getAttribute('open')) === null)
        await details.locator('summary').first().click();
      assert.doesNotMatch(await image.innerText(), /usage[.]output_tokens|img_o|ordinary c meter/);
      const summary = await image.locator('[data-price-description]').innerText();
      assert.match(summary, /100/);
      assert.match(
        summary,
        { en: /No cached rate applies/, zh: /不适用缓存价/, ja: /キャッシュ料金は適用されません/ }[
          locale
        ],
      );
      await image.locator('[data-price-audit] > summary').click();
      assert.match(
        await image.locator('[data-audit-description]').innerText(),
        /usage[.]output_tokens/,
      );
    },
  );

  await verify('Service scopes, anchors and disclosures preserve the selected quote', async () => {
    await visit('openai', 'gpt-6.1-sol');
    const view = models('openai', 'gpt-6.1-sol').pricing_view;
    const selected = page.locator('[data-syncable="true"]');
    const summary = await selected.locator('summary').first().innerText();
    assert.match(summary, /Standard/);
    assert.doesNotMatch(summary, /OpenAI API \/ Standard \/ global/);
    const selectedScope = await selected.getAttribute('data-pricing-scope');
    const scope = selected.locator('xpath=ancestor::section[@data-pricing-scope][1]');
    assert.match(await scope.locator('[data-scope-title]').innerText(), /OpenAI API/);
    assert.match(await scope.locator('[data-scope-title]').innerText(), /global/);
    assert.ok(await selected.locator('[data-common-conditions]').count());
    const batchView = view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ priceList }) => priceList === 'Batch');
    const batch = quoteAt(page, batchView.quoteId);
    assert.equal(await batch.getAttribute('data-pricing-scope'), selectedScope);
    assert.equal(await batch.getAttribute('data-syncable'), 'false');
    assert.equal(await batch.getAttribute('data-quote-status'), 'reference-only');
    assert.ok(
      await page
        .locator('[data-quote-id] > details')
        .first()
        .evaluate((details) => details.open),
    );
    const batchEntry = await batch.getAttribute('data-service-entry');
    const routeHash = await page.evaluate(() => location.hash);
    await scope.locator(`[data-price-anchor-target="${batchEntry}"]`).click();
    assert.equal(await page.evaluate(() => location.hash), routeHash);
    assert.ok(await batch.evaluate((article) => document.activeElement === article));
    await batch.locator('summary').first().click();
    assert.equal(await batch.locator('details').first().getAttribute('open'), null);
    assert.equal(await selected.getAttribute('data-syncable'), 'true');
    assert.equal(await selected.getAttribute('data-quote-id'), view.selectedQuoteId);
    await batch.locator('summary').first().click();
    assert.ok(
      await page
        .locator('[data-quote-id] > details')
        .evaluateAll((details) => details.every((entry) => entry.open)),
    );

    const input = row(selected, 'cost:input');
    const source = input.locator('[data-price-source]:visible');
    const cny = input.locator('[data-price-cny]:visible');
    const usageBox = await input.locator('th').boundingBox();
    const sourceBox = await source.boundingBox();
    const cnyBox = await cny.boundingBox();
    assert.ok(usageBox && sourceBox && cnyBox);
    const sourceCell = source.locator('xpath=ancestor::td[1]');
    const cnyCell = cny.locator('xpath=ancestor::td[1]');
    const sharesPriceCell = await sourceCell.evaluate(
      (cell, other) => cell === other,
      await cnyCell.elementHandle(),
    );
    assert.equal(sharesPriceCell, mobile);
    if (mobile) {
      assert.ok(cnyBox.y > sourceBox.y, JSON.stringify({ sourceBox, cnyBox }));
      assert.ok(Math.abs(sourceBox.x + sourceBox.width - (cnyBox.x + cnyBox.width)) < 2);
    } else {
      assert.ok(Math.abs(sourceBox.y - cnyBox.y) < 2, JSON.stringify({ sourceBox, cnyBox }));
      assert.ok(cnyBox.x > sourceBox.x, JSON.stringify({ sourceBox, cnyBox }));
    }

    await visit('anthropic', 'claude-haiku-5-5');
    const anthropic = models('anthropic', 'claude-haiku-5-5').pricing_view;
    const globalScope = await page
      .locator('[data-syncable="true"]')
      .getAttribute('data-pricing-scope');
    const inference = anthropic.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ priceList }) => priceList === 'Standard / inference_geo=us');
    const otherScope = quoteAt(page, inference.quoteId);
    assert.notEqual(await otherScope.getAttribute('data-pricing-scope'), globalScope);
    assert.match(await otherScope.locator('[data-price-list]').innerText(), /inference_geo=us/);
    await assertNoPageOverflow(page);
  });

  await verify('One source record can expose independent service entries without losing rows', async () => {
    await visit('google', 'gemini-3.8-flash');
    const reference = models('google', 'gemini-3.8-flash').pricing_view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ quoteId }) => quoteId.startsWith('reviewed-reference:'));
    const entries = quoteAt(page, reference.quoteId);
    assert.deepEqual(
      (await entries.evaluateAll((nodes) => nodes.map((node) => node.dataset.serviceName))).sort(),
      ['Batch', 'Flex', 'Priority', 'Standard'],
    );
    assert.equal(await entries.locator('[data-pricing-row]').count(), reference.displayRows.length);
    assert.ok(
      await entries
        .locator('details')
        .first()
        .evaluateAll((details) => details.every((entry) => entry.open)),
    );
    const scope = entries.first().locator('xpath=ancestor::section[@data-pricing-scope][1]');
    for (const service of ['Standard', 'Batch', 'Flex', 'Priority'])
      assert.ok(await scope.locator(`[data-service-name="${service}"]`).count(), service);
    await assertNoPageOverflow(page);
  });

  await verify('Two-band, multi-band and partially tiered rates keep exact group semantics', async () => {
    await visit('openai', 'gpt-6.2-astra');
    const selected = page.locator('[data-syncable="true"]');
    const bands = selected.locator('[data-rate-band][data-unit="per_million_tokens"]');
    assert.equal(await bands.count(), 2);
    assert.match(await bandText(row(selected, 'cost:input')), /272000/);
    assert.match(await bandText(row(selected, 'cost:tier-0:input')), /272001/);
    for (const id of ['cost:input', 'cost:tier-0:input']) {
      const charge = row(selected, id);
      assert.match(await bandText(charge), new RegExp(messages[locale].wholeRequest));
      assert.equal(await charge.locator('[data-tier-condition]').count(), 0);
    }

    await visit('alibaba', 'qwen3-coder-flash');
    const multi = quoteAt(
      page,
      'dashscope--qwen3-coder-flash--sg-international-online-original-explicit',
    );
    assert.equal(await multi.locator('[data-rate-band]').count(), 4);
    for (const [id, bound] of [
      ['cost:input', /32000/],
      ['cost:tier-0:input', /32001.*128000/],
      ['cost:tier-1:input', /128001.*256000/],
      ['cost:tier-2:input', /256001/],
    ])
      assert.match(await bandText(row(multi, id)), bound);
    await assertNoPageOverflow(page);

    await visit('alibaba', 'qwen3.5-plus');
    const partial = quoteAt(
      page,
      'dashscope--qwen3.5-plus--sg-international-online-original-explicit',
    );
    const lowBand = row(partial, 'cost:input').locator('xpath=ancestor::*[@data-rate-band][1]');
    const highBand = row(partial, 'cost:tier-0:input').locator(
      'xpath=ancestor::*[@data-rate-band][1]',
    );
    assert.equal(await highBand.locator('[data-pricing-row]').count(), 4);
    assert.notEqual(await highBand.getAttribute('data-rate-band'), await lowBand.getAttribute('data-rate-band'));
    assert.equal(await row(partial, 'cost:reasoning').count(), 0);
    for (const usage of ['cache_read', 'cache_write'])
      assert.equal(
        await row(partial, `cost:tier-0:${usage}`)
          .locator('xpath=ancestor::*[@data-rate-band][1]')
          .getAttribute('data-rate-band'),
        await highBand.getAttribute('data-rate-band'),
      );
    await assertNoPageOverflow(page);
  });

  await verify('Mixed billing units retain their own group labels', async () => {
    await visit('minimax-cn', 'MiniMax-H3');
    const selected = page.locator('[data-syncable="true"]');
    const labels = {
      en: { per_second: 'Per second', per_count: 'Per item' },
      zh: { per_second: '每秒', per_count: '每个用量单位' },
      ja: { per_second: '1 秒あたり', per_count: '1 件あたり' },
    }[locale];
    assert.deepEqual(
      (await selected
        .locator('[data-rate-band]')
        .evaluateAll((bands) => [...new Set(bands.map((band) => band.dataset.unit))])).sort(),
      ['per_count', 'per_second'],
    );
    for (const [unit, label] of Object.entries(labels)) {
      const band = selected.locator(`[data-rate-band][data-unit="${unit}"]`).first();
      assert.ok((await band.innerText()).includes(label), unit);
    }
    await assertNoPageOverflow(page);
  });

  await verify('Zhipu short-output rate exclusivity', async () => {
    for (const model of ['glm-4.7', 'glm-4.5-air']) {
      await visit('zhipuai', model);
      const selected = page.locator('[data-syncable="true"]');
      for (const meter of ['input', 'output', 'cache_read']) {
        const ordinary = row(selected, 'cost:' + meter);
        const short = row(selected, 'cost:short_output:' + meter);
        const high = row(selected, 'cost:tier-0:' + meter);
        const outputFloor = ordinary.locator('[data-condition="minOutput"]');
        assert.equal(
          await outputFloor.count(),
          1,
          model + ' ordinary ' + meter + ' must exclude the short-output request',
        );
        assert.match(await outputFloor.innerText(), /200/);
        assert.match(await bandText(ordinary), /31999/);
        assert.match(await short.locator('[data-condition="maxOutput"]').innerText(), /199/);
        assert.match(await short.locator('[data-condition="maxInput"]').innerText(), /31999/);
        assert.match(await bandText(high), /32000/);
        assert.equal(await high.locator('[data-condition="minOutput"]').count(), 0);
      }
      if (model === 'glm-4.7') {
        assert.equal(
          await row(selected, 'cost:short_output:input').getAttribute('data-cny-amount'),
          '2',
        );
        assert.equal(
          await row(selected, 'cost:short_output:output').getAttribute('data-cny-amount'),
          '8',
        );
      }
    }
  });
  await verify('Volcengine raw token tariff bands', async () => {
    for (const model of ['doubao-seed-2-0-pro-260215', 'doubao-seed-2-0-code-preview-260215']) {
      await visit('volcengine', model);
      const reference = page.locator('[data-quote-status="reference-only"]');
      for (const [id, amount, bounds] of [
        ['input', '3.2', /32000/],
        ['tier-0:input', '4.8', /32001.*128000/],
        ['tier-1:input', '9.6', /128001/],
      ]) {
        const charge = row(reference, 'raw-fees:token:' + id);
        assert.equal(await charge.getAttribute('data-cny-amount'), amount);
        const condition = charge.locator('[data-tier-condition]');
        assert.equal(await condition.count(), 0, model + ' ' + id + ' repeats the band on the row');
        assert.match(await bandText(charge), bounds);
      }
    }
  });
  await verify('Seedance 4K daily status identity', async () => {
    const modelId = 'doubao-seedance-2-5-260628';
    const attemptedAt = '2026-11-21T01:47:00.000Z';
    const lastSuccess = '2026-11-20T01:47:00.000Z';
    const quoteId = 'volcengine:' + modelId + ':official-reference';
    await prepareChecks(attemptedAt, [
      {
        quoteId,
        identity: { providerId: 'volcengine', modelId },
        status: 'failed',
        latestAttemptedAt: attemptedAt,
        latestSuccessfulAt: lastSuccess,
      },
    ]);
    await visit('volcengine', modelId);
    const held = page.locator('[data-quote-status="validation-held"]');
    assert.equal(await held.getAttribute('data-quote-id'), quoteId);
    const status = held.locator('[data-official-check="failed"]');
    await status.waitFor({ timeout: 3500 });
    assert.deepEqual(
      await status.locator('time').evaluateAll((nodes) => nodes.map((node) => node.dateTime)),
      [attemptedAt, lastSuccess],
    );
    assert.deepEqual(
      await held
        .locator('[data-pricing-row]')
        .evaluateAll((rows) => rows.map((rate) => rate.dataset.sourceAmount)),
      ['31', '19'],
    );
    assert.equal(
      await page.locator('[data-syncable="true"] [data-official-check="failed"]').count(),
      0,
    );
  });
  await verify('MiniMax official service tier titles', async () => {
    await visit('minimax-cn', 'MiniMax-M3');
    const references = page.locator('[data-quote-status="incomplete"]');
    for (const [title, amount] of [
      ['Standard', '2.1'],
      ['Priority', '3.15'],
    ]) {
      const quote = references.filter({
        has: page.locator(`[data-pricing-row="raw-fees:0:input"][data-cny-amount="${amount}"]`),
      });
      assert.match(await quote.locator('summary h3').first().innerText(), new RegExp(title, 'i'));
    }
  });
  await verify('No reference price when there are no monetary rows', async () => {
    await visit('alibaba-cn', 'qwen3-asr-flash');
    assert.equal(await page.locator('[data-pricing-row]').count(), 0);
    assert.equal(
      await page
        .locator('[data-pricing-provider="alibaba-cn"][data-pricing-model="qwen3-asr-flash"]')
        .getAttribute('data-pricing-summary'),
      'unavailable',
    );
  });
  await verify('Perplexity unselected upstream reference leaves no empty pricing region', async () => {
    await visit('perplexity', 'sonar-deep-research');
    assert.equal(await page.locator('article[data-quote-id]').count(), 0);
    assert.equal(await page.locator('section[data-pricing-scope]').count(), 0);
    assert.equal(await page.locator('[data-quote-id="upstream:perplexity:sonar-deep-research:USD"]').count(), 0);
    assert.equal(
      await page
        .locator('[data-pricing-provider="perplexity"][data-pricing-model="sonar-deep-research"]')
        .getAttribute('data-pricing-summary'),
      'unavailable',
    );
    await assertNoPageOverflow(page);
  });
  await verify('Gemini per-image equivalents, resolution and token counts', async () => {
    for (const [model, expected] of [
      [
        'gemini-3-pro-image',
        [
          [0.134, '1K/2K', 1120],
          [0.24, '4K', 2000],
        ],
      ],
      [
        'gemini-3.1-flash-image',
        [
          [0.045, '0.5K', 747],
          [0.067, '1K', 1120],
          [0.101, '2K', 1680],
          [0.151, '4K', 2520],
        ],
      ],
      ['gemini-3.1-flash-lite-image', [[0.0336, '1K', 1120]]],
    ]) {
      await visit('google', model);
      const rates = page.locator('[data-pricing-row^="image-output-equivalent:"]');
      assert.equal(await rates.count(), expected.length, model);
      for (const [index, [amount, resolution, tokens]] of expected.entries()) {
        const rate = rates.nth(index);
        assert.equal(await rate.getAttribute('data-source-amount'), String(amount));
        assert.equal(await rate.getAttribute('data-source-currency'), 'USD');
        assert.equal(await rate.getAttribute('data-unit'), 'per_image');
        assert.match(await rate.innerText(), /≈/);
        assert.ok(
          (await rate.locator('[data-condition="resolution"]').innerText()).includes(resolution),
        );
        assert.ok(
          (await rate.locator('[data-condition="outputTokens"]').innerText()).includes(
            String(tokens),
          ),
        );
      }
    }
  });
  await verify('Gemini per-input-image equivalent', async () => {
    await visit('google', 'gemini-3-pro-image');
    const rate = page.locator('[data-pricing-row="image-input-equivalent"]');
    assert.equal(
      await rate.count(),
      1,
      'Expected one input image equivalent in the visible tariff',
    );
    assert.ok(await rate.isVisible());
    assert.equal(
      await rate.locator('xpath=ancestor::article').getAttribute('data-syncable'),
      'false',
    );
    assert.equal(await rate.getAttribute('data-unit'), 'per_image');
    assert.equal(await rate.getAttribute('data-source-currency'), 'USD');
    const direction = { en: 'Input tokens', zh: '输入 Token', ja: '入力トークン' };
    const units = { en: 'Per image', zh: '每张图片', ja: '画像 1 枚あたり' };
    const label = await rate.getByRole('rowheader').innerText();
    assert.ok(label.toLowerCase().includes(direction[locale].toLowerCase()));
    assert.ok((await bandText(rate)).includes(units[locale]));
    const tokens = await rate.locator('[data-condition="inputTokens"]').innerText();
    assert.ok(tokens.includes(direction[locale]));
    assert.match(tokens, /\b560\b/);
    assert.match(await sourceText(rate), /≈\$0\.0011\b/);
    assert.equal(await cnyText(rate), '≈¥0.0077');
  });
  await verify('Gemini Maps service tier restrictions', async () => {
    await visit('google', 'gemini-2.5-flash-lite');
    const maps = page.locator('[data-pricing-row^="tools:"][data-source-amount="25"]');
    assert.equal(await maps.count(), 1);
    const quote = maps.locator('xpath=ancestor::article');
    assert.equal(await quote.locator('details').nth(1).getAttribute('open'), null);
    assert.equal(await maps.getAttribute('data-unit'), 'per_thousand_grounded_prompts');
    assert.match(await sourceText(maps), /\$25\b/);
    assert.equal(await cnyText(maps), '¥175');
    const scope = maps.locator('xpath=ancestor::section[@data-pricing-scope][1]');
    for (const tier of ['Batch', 'Flex'])
      assert.ok(await scope.locator(`[data-service-name="${tier}"]`).count());
    const note = maps
      .locator('xpath=ancestor::table/../..')
      .locator('[data-condition="toolCondition"]');
    assert.equal(await note.count(), 1, 'Maps restriction must be beside the tool rate table');
    assert.ok(await note.isVisible());
    assert.match(await note.innerText(), /2\.5 Batch\/Flex Maps unavailable/);
  });
  await verify('Gemini image resolution restrictions', async () => {
    await visit('google', 'gemini-3.1-flash-lite-image');
    const image = page.locator('[data-pricing-row="image-output-equivalent:0"]');
    assert.equal(await image.count(), 1);
    const quote = image.locator('xpath=ancestor::article');
    assert.equal(await quote.locator('details').nth(1).getAttribute('open'), null);
    const note = image
      .locator('xpath=ancestor::table/../..')
      .locator('[data-condition="resolutionNote"]');
    assert.equal(
      await note.count(),
      1,
      'Resolution restriction must be beside the image rate table',
    );
    assert.ok(await note.isVisible());
    assert.match(await note.innerText(), /Only1K is supported;2K\/4K explicitly unsupported/);
  });
  await verify('Gemini Standard reference has exclusive input bands', async () => {
    await visit('google', 'gemini-3.1-pro-preview');
    const reference = page.locator(
      'article[data-quote-id^="reviewed-reference:"][data-service-name="Standard"]',
    );
    const upper = { en: 'up to 200000', zh: '不超过 200000', ja: '200000 以下' };
    const lower = { en: 'from 200001', zh: '从 200001 起', ja: '200001 以上' };
    for (const [usage, low, high] of [
      ['input', '14', '28'],
      ['output', '84', '126'],
      ['cache_read', '1.4', '2.8'],
    ]) {
      const standard = row(reference, `raw:${usage}`);
      const above = row(reference, `raw:tier-0:${usage}`);
      assert.equal(await standard.getAttribute('data-cny-amount'), low);
      assert.equal(await above.getAttribute('data-cny-amount'), high);
      const lowCondition = await bandText(standard);
      const highCondition = await bandText(above);
      assert.match(lowCondition, /\b200000\b/);
      assert.match(highCondition, /\b200001\b/);
      assert.ok(lowCondition.toLowerCase().includes(upper[locale]), lowCondition);
      assert.ok(highCondition.toLowerCase().includes(lower[locale]), highCondition);
    }
    assert.equal(await reference.locator('[data-pricing-row^="fees:"]').count(), 0);
  });
  await verify('Approved Beijing Qwen models show one explicit tariff and fold implicit evidence into audit', async () => {
    const tariffs = {
      'qwen-doc-turbo': ['0.6', '1', '0.06', '0.75'],
      'qwen-flash': ['0.15', '1.5', '0.015', '0.1875'],
      'qwen-plus': ['0.8', '2', '0.08', '1'],
      'qwen3-coder-flash': ['1', '4', '0.1', '1.25'],
      'qwen3-vl-plus': ['1', '10', '0.1', '1.25'],
      'qwen3.7-flash': ['0.2', '0.8', '0.02', '0.25'],
      'qwen3.7-max': ['12', '36', '1.2', '15'],
      'qwen3.7-plus': ['2', '8', '0.2', '2.5'],
      'qwen3.8-max': ['12', '36', '1', '15'],
      'qwen3.8-flash': ['0.8', '2.7', '0.1', '1.25'],
    };
    for (const [model, amounts] of Object.entries(tariffs)) {
      await visit('alibaba-cn', model);
      const explicitId = `dashscope--${model}--cn-beijing-online-original-explicit`;
      const implicitId = `dashscope--${model}--cn-beijing-online-original-implicit`;
      const card = quoteAt(page, explicitId);
      assert.equal(await card.count(), 1, model);
      assert.equal(await card.getAttribute('data-syncable'), 'true', model);
      assert.equal(await card.isVisible(), true, model + ' selected explicit card');
      assert.match(
        await card.locator('summary h3').innerText(),
        {
          en: /Online price · Explicit cache/,
          zh: /在线报价 · 显式缓存/,
          ja: /オンライン料金 · 明示キャッシュ/,
        }[locale],
      );
      for (const [usage, amount] of Object.entries(
        Object.fromEntries(
          ['input', 'output', 'cache_read', 'cache_write'].map((usage, index) => [usage, amounts[index]]),
        ),
      )) {
        const rate = row(card, `cost:${usage}`);
        assert.equal(await rate.getAttribute('data-source-amount'), amount, model + ' ' + usage);
        assert.equal(await rate.getAttribute('data-cny-amount'), amount, model + ' ' + usage);
        assert.equal(await rate.getAttribute('data-source-currency'), 'CNY', model + ' ' + usage);
      }
      assert.match(
        await card.locator('[data-condition="cacheMode"]').innerText(),
        { en: /Explicit cache/, zh: /显式缓存/, ja: /明示キャッシュ/ }[locale],
      );
      assert.match(await card.locator('[data-condition="cacheMinimumInputTokens"]').innerText(), /1024/);
      assert.match(await card.locator('[data-condition="cacheWriteTtlSeconds"]').first().innerText(), /300/);
      assert.match(await card.locator('[data-condition="cacheHitRenewsTtl"]').first().innerText(), /true|Yes|是|はい/i);
      const implicit = quoteAt(page, implicitId);
      assert.equal(await implicit.count(), 1, model + ' implicit evidence remains available');
      assert.equal(await implicit.isVisible(), false, model + ' implicit is not a parallel default');
      const audit = page.locator('[data-cache-mode-audit]');
      assert.equal(await audit.count(), 1, model + ' cache audit disclosure');
      assert.equal(await audit.getAttribute('open'), null, model + ' audit starts collapsed');
      assert.match(
        await audit.locator('summary').first().innerText(),
        { en: /Implicit cache rates/, zh: /隐式缓存费率/, ja: /暗黙キャッシュの料金/ }[locale],
      );
      await audit.locator('summary').first().click();
      assert.equal(await implicit.isVisible(), true, model + ' implicit evidence opens on demand');
      assert.equal(await audit.locator('[data-expr-scope], button').count(), 0);
      assert.match(
        await implicit.locator('[data-condition="cacheMode"]').innerText(),
        { en: /Implicit cache/, zh: /隐式缓存/, ja: /暗黙キャッシュ/ }[locale],
      );
      await goto(select('alibaba-cn'));
      await page.getByRole('button', {
        name: { en: 'Table view', zh: '表格视图', ja: 'テーブル表示' }[locale],
        exact: true,
      }).click();
      const mainRow = page
        .getByRole('row')
        .filter({ has: page.locator('[data-pricing-summary]') })
        .filter({ hasText: model })
        .first();
      const mainCells = await mainRow.locator('td').allTextContents();
      assert.equal(mainCells.length, 7, model + ' main table row ' + JSON.stringify(mainCells));
      for (const [cellIndex, amount] of [amounts[0], amounts[2], amounts[3], amounts[1]].entries())
        assert.ok(mainCells[cellIndex + 3].includes('¥' + amount), model + ' main table cell ' + cellIndex);
      await assertNoPageOverflow(page);
    }
    await visit('alibaba-cn', 'qwen3.7-max');
    assert.equal(await page.locator('[data-cache-mode-audit]').count(), 1, 'only the selected OpenAI scope folds');
    for (const mode of ['implicit', 'explicit']) {
      const anthropic = quoteAt(
        page,
        `dashscope-anthropic--qwen3.7-max--cn-beijing-online-original-${mode}`,
      );
      assert.equal(await anthropic.isVisible(), true, 'Anthropic endpoint ' + mode + ' remains visible');
      assert.ok((await anthropic.getAttribute('data-pricing-scope')).length > 0);
    }
  });
  await verify(
    'Singapore uses its own default tariff and formula, including single-mode models',
    async () => {
      for (const [model, mode, hit] of [
        ['qwen-plus', 'explicit', '0.04'],
        ['qwen3.8-max', 'explicit', '0.17'],
        ['qwen-max', 'implicit', '0.32'],
        ['qwen3.5-flash', 'explicit', null],
      ]) {
        await visit('alibaba', model);
        const id = `dashscope--${model}--sg-international-online-original-${mode}`;
        const card = quoteAt(page, id);
        assert.equal(await card.isVisible(), true, id);
        assert.equal(await card.getAttribute('data-syncable'), 'false');
        const accounting = mode === 'explicit'
          ? { en: /Ordinary input excludes/, zh: /普通输入不含/, ja: /通常の入力には/ }
          : { en: /Only misses/, zh: /仅未命中/, ja: /未ヒット分/ };
        assert.match(await card.locator('[data-cache-accounting]').innerText(), accounting[locale]);
        const read = row(card, 'cost:cache_read');
        assert.equal(await read.getAttribute('data-source-currency'), 'USD');
        if (hit) assert.equal(await read.getAttribute('data-source-amount'), hit);
        const formula = page.locator('[data-expr-scope="regional-reference"]').first();
        assert.equal(await formula.getAttribute('data-expr-quote-id'), id);
        assert.equal(
          await formula.locator('[data-expr-cache-mode]').getAttribute('data-expr-cache-mode'),
          mode,
        );
        const text = await formula.locator('code').innerText();
        const foreign = models('alibaba', model);
        assert.equal(foreign.pricing_view.summary.quoteId, id);
        assert.equal(foreign.pricing_view.selectedQuoteId, null);
        assert.equal(foreign.cnyPrice.exported, false);
        assert.equal(
          text,
          foreign.pricing_view.groups.flatMap((g) => g.quotes).find((q) => q.quoteId === id)
            .billing_expr,
        );
        assert.notEqual(text, models('alibaba-cn', model).cost.publication_expr);
        await formula.locator('button').first().click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), text);
        const audit = page.locator('[data-cache-mode-audit]');
        if (model === 'qwen-plus' || model === 'qwen3.8-max') {
          const implicit = quoteAt(page, id.replace(/explicit$/, 'implicit'));
          assert.equal(await audit.getAttribute('open'), null);
          assert.equal(await implicit.isVisible(), false);
          await audit.locator('summary').first().click();
          assert.equal(await implicit.isVisible(), true);
          assert.equal(await audit.locator('[data-expr-scope], button').count(), 0);
          const evidence = foreign.pricing_view.groups
            .flatMap((g) => g.quotes)
            .find((q) => q.originalQuote.conditions.cacheMode === 'implicit');
          assert.equal(evidence.billing_expr, undefined);
          assert.match(
            await implicit.locator('[data-condition="cacheTtl"]').first().innerText(),
            { en: /No fixed TTL/, zh: /有效期不固定/, ja: /有効期間は固定されていません/ }[locale],
          );
          assert.ok(
            await implicit
              .locator('a')
              .evaluateAll(
                (links, url) => links.some((link) => link.href === url),
                evidence.source.url,
              ),
          );
          if (model === 'qwen-plus') {
            assert.equal(
              await row(implicit, 'cost:cache_read').getAttribute('data-source-amount'),
              '0.08',
            );
            assert.equal(
              await row(card, 'cost:cache_write').getAttribute('data-source-amount'),
              '0.5',
            );
            await visit('alibaba-cn', model);
            const sibling = page.locator('tr').filter({
              has: page.locator(
                '[data-pricing-provider="alibaba"][data-pricing-model="qwen-plus"]',
              ),
            });
            assert.match(
              await sibling.locator('[data-price-status]').innerText(),
              {
                en: /International price · not in pricing API/,
                zh: /国外报价 · 未纳入价格 API/,
                ja: /海外料金 · 価格 API 対象外/,
              }[locale],
            );
          }
        } else assert.equal(await audit.count(), 0);
        await assertNoPageOverflow(page);
      }
    },
  );
  await verify('Approved DeepSeek weekly exceptions keep exact CNY rates and visible applicability', async () => {
    const rates = (pro) => ({
      input: pro ? 4.5 : 1,
      output: pro ? 13.5 : 4,
      cache_read: pro ? 0.15 : 0.02,
      peakInput: pro ? 9 : 2,
      peakOutput: pro ? 27 : 8,
      peakCache: pro ? 0.3 : 0.04,
    });
    const weeklyModels = [
      'deepseek-flash',
      'deepseek-v4-flash',
      'deepseek-v4-flash-vision-exp',
      'deepseek-v4-pro',
      'deepseek-v4-pro-0813',
      'deepseek-v4.1-flash-1017',
    ];
    const attemptedAt = '2026-11-21T01:47:00.000Z';
    const weeklyChecks = weeklyModels.map((modelId) => ({
      quoteId: `upstream:deepseek:${modelId}:CNY`,
      identity: { providerId: 'deepseek', modelId },
      status: 'unchanged',
      reason: WEEKLY_SCHEDULE_EXCEPTION_REASON,
      latestAttemptedAt: attemptedAt,
      latestSuccessfulAt: attemptedAt,
    }));
    const applicability = {
      en: /Chinese statutory holidays and adjusted workdays are ignored/,
      zh: /忽略中国法定节假日和调休/,
      ja: /法定休日・振替勤務は考慮しない/,
    }[locale];
    await prepareChecks(attemptedAt, weeklyChecks);
    for (const officialModel of weeklyModels) {
      const model = officialModel === 'deepseek-flash' ? 'deepseek-v4.1-flash' : officialModel;
      await visit('deepseek', model);
      const expected = rates(
        officialModel === 'deepseek-v4-pro' || officialModel === 'deepseek-v4-pro-0813',
      );
      const card = quoteAt(page, `upstream:deepseek:${officialModel}:CNY`);
      const status = card.locator('[data-official-check="unchanged"]');
      await status.waitFor({ timeout: 3500 });
      assert.equal(await card.count(), 1, model);
      assert.equal(await card.getAttribute('data-syncable'), 'true');
      assert.match(
        await card.locator('summary h3').innerText(),
        { en: /Current selected tariff/, zh: /当前选中价目/, ja: /選択中の料金/ }[locale],
      );
      for (const [usage, low, high] of [
        ['input', expected.input, expected.peakInput],
        ['output', expected.output, expected.peakOutput],
        ['cache_read', expected.cache_read, expected.peakCache],
      ]) {
        const ordinary = row(card, `cost:${usage}`);
        const peak = row(card, `cost:schedule:windows:0:${usage}`);
        assert.equal(await ordinary.getAttribute('data-source-amount'), String(low), model + ' ' + usage);
        assert.equal(await ordinary.getAttribute('data-cny-amount'), String(low), model + ' ' + usage);
        assert.equal(await ordinary.getAttribute('data-source-currency'), 'CNY');
        assert.equal(await peak.getAttribute('data-source-amount'), String(high), model + ' peak ' + usage);
        assert.equal(await peak.getAttribute('data-cny-amount'), String(high), model + ' peak ' + usage);
        assert.equal(await peak.getAttribute('data-source-currency'), 'CNY');
      }
      const condition = card.locator('[data-condition="scheduleApplicability"]');
      assert.match(await condition.innerText(), applicability);
      const message = await status.innerText();
      assert.deepEqual(
        await status.locator('time').evaluateAll((nodes) => nodes.map((node) => node.dateTime)),
        [attemptedAt, attemptedAt],
      );
      assert.match(message, applicability, model + ' check status');
      assert.ok(!message.includes(WEEKLY_SCHEDULE_EXCEPTION_REASON), model + ' exposes reason code');
      assert.match(
        await card.locator('[data-condition="chineseLegalHolidays"]').innerText(),
        { en: /Off-peak rate/, zh: /非高峰价/, ja: /オフピーク料金/ }[locale],
      );
      assert.match(await card.innerText(), /09:00-12:00/);
      assert.match(await card.innerText(), /14:00-18:00/);
      assert.match(await card.innerText(), /Asia\/Shanghai/);
      assert.equal(await page.locator('[data-reference-kind="upstream"]').count(), 0);
      await assertNoPageOverflow(page);
    }
  });
  await verify('MiniMax tariffs do not borrow a model endpoint', async () => {
    await visit('minimax-cn', 'MiniMax-M3');
    for (const [tier, amount] of [
      ['Standard', '2.1'],
      ['Priority', '3.15'],
    ]) {
      const quote = page.locator('article[data-quote-id^="reviewed-reference:"]').filter({
        has: page.getByRole('heading', { name: tier, exact: true }),
      });
      assert.equal(await row(quote, 'raw-fees:0:input').getAttribute('data-cny-amount'), amount);
      assert.doesNotMatch(await quote.innerText(), /api\.minimax\.cn\/anthropic\/v1/);
    }
    for (const model of ['MiniMax-M3', 'MiniMax-M3.1-Flash']) {
      await visit('minimax-cn', model);
      const selected = page.locator('[data-syncable="true"]');
      assert.equal(await selected.count(), 1);
      assert.doesNotMatch(await selected.innerText(), /api\.minimax\.cn\/anthropic\/v1/);
    }
  });
  await verify('Gemini cache storage rates remain outside the native expression', async () => {
    await visit('google', 'gemini-3.1-pro-preview');
    const selected = page.locator('[data-syncable="true"]');
    const fee = row(selected, 'condition-fee:explicitCacheStorage');
    assert.equal(await fee.getAttribute('data-unit'), 'per_million_tokens_per_hour');
    assert.equal(await fee.getAttribute('data-source-currency'), 'USD');
    assert.match(await sourceText(fee), /\$4\.5\b/);
    assert.equal(await cnyText(fee), '¥31.5');
    assert.ok(await fee.locator('[data-condition="referenceFee"]').isVisible());
    assert.match(await selected.innerText(), /https:\/\/generativelanguage\.googleapis\.com/);

    await visit('google', 'gemini-3.8-flash');
    const flash = page.locator('[data-syncable="true"]');
    const flashView = models('google', 'gemini-3.8-flash').pricing_view;
    const storage = flashView.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ quoteId }) => quoteId === flashView.selectedQuoteId)
      .originalQuote.conditions.explicitCacheStorage;
    const currentFee = row(flash, 'condition-fee:explicitCacheStorage');
    const announcedFee = row(flash, 'condition-fee:explicitCacheStorage:next');
    assert.equal(await currentFee.getAttribute('data-cny-amount'), String(storage.amount * 7));
    if (storage.announcedPrice) {
      assert.match(
        await currentFee.locator('[data-condition="validThrough"]').innerText(),
        new RegExp(storage.announcedPrice.through),
      );
      assert.equal(
        await announcedFee.getAttribute('data-cny-amount'),
        String(storage.announcedPrice.amount * 7),
      );
      assert.match(
        await announcedFee.locator('[data-condition="effectiveAt"]').innerText(),
        new RegExp(storage.announcedPrice.starts),
      );
    } else {
      // The undiscounted storage rate is a single fee with no validity window.
      assert.equal(await announcedFee.count(), 0);
      assert.equal(await currentFee.locator('[data-condition="validThrough"]').count(), 0);
    }
  });
  await verify(
    'Gemini image context and cache limits remain visible with audit closed',
    async () => {
      await visit('google', 'gemini-3-pro-image');
      const quote = page
        .locator('[data-pricing-row="image-input-equivalent"]')
        .locator('xpath=ancestor::article');
      assert.equal(await quote.locator('details').nth(1).getAttribute('open'), null);
      const context = quote.locator('[data-condition="contextNote"]');
      const cache = quote.locator('[data-condition="cacheAvailability"]');
      assert.ok(await context.isVisible());
      assert.match(await context.innerText(), /65,536.*>200K.*unreachable/);
      assert.ok(await cache.isVisible());
      assert.match(await cache.innerText(), /Context caching not supported/);
    },
  );
  await verify('Highest input tiers stop at their published upper bounds', async () => {
    for (const [provider, model, id, expected] of [
      ['volcengine', 'doubao-seed-2-0-pro-260215', 'cost:tier-1:input', /128001.*256000/],
      ['alibaba-cn', 'qwen3.7-plus', 'cost:tier-0:input', /256001.*1000000/],
      ['zhipuai', 'glm-4.7', 'cost:tier-0:input', /32000.*199999/],
    ]) {
      await visit(provider, model);
      const rate = row(page.locator('[data-syncable="true"]'), id);
      assert.match(await bandText(rate), expected);
    }
  });
  await verify('StepFun legacy cache eligibility label is localized', async () => {
    await visit('stepfun', 'step-5-preview');
    const fee = row(page.locator('[data-syncable="true"]'), 'condition-fee:legacyCacheHit');
    assert.equal(await fee.getAttribute('data-cny-amount'), '0.35');
    assert.equal(await fee.getAttribute('data-unit'), 'per_million_tokens');
    assert.equal(await cnyText(fee), '¥0.35');
    const condition = fee.locator('[data-condition="eligibility"]');
    assert.ok(await condition.isVisible());
    const label = { en: 'Eligibility', zh: '适用条件', ja: '適用条件' }[locale];
    assert.equal(await condition.locator('span').innerText(), label);
    assert.match(
      await condition.innerText(),
      /Used Step 5 Preview through the pay-as-you-go API before the effective time/,
    );
  });
  await verify('Foreign MiniMax-M4 shows own regional price and expression without exporting', async () => {
    const regionalNotice = {
      en: 'International price · not in pricing API',
      zh: '国外报价 · 未纳入价格 API',
      ja: '海外料金 · 価格 API 対象外',
    }[locale];
    const regionalExprLabel = {
      en: 'Reference formula · not in unified pricing API',
      zh: '参考公式 · 未纳入统一价格 API',
      ja: '参考計算式・統一価格 API 対象外',
    }[locale];
    const expectedExpr = 'tier("standard", p * 5.6 + cr * 0.35 + c * 21.7)';
    await visit('minimax', 'MiniMax-M4');
    const notice = page.locator('[data-price-status="not-selected"]').first();
    assert.equal(await notice.innerText(), regionalNotice);
    assert.doesNotMatch(await page.locator('body').innerText(), /domestic-price-identity-preferred/);
    const card = quoteAt(page, 'upstream:minimax:MiniMax-M4:USD');
    assert.equal(await card.count(), 1);
    assert.equal(await card.getAttribute('data-syncable'), 'false');
    assert.equal(await row(card, 'cost:input').getAttribute('data-source-amount'), '0.8');
    assert.equal(await row(card, 'cost:input').getAttribute('data-cny-amount'), '5.6');
    assert.equal(await row(card, 'cost:output').getAttribute('data-source-amount'), '3.1');
    assert.equal(await row(card, 'cost:output').getAttribute('data-cny-amount'), '21.7');
    assert.equal(await row(card, 'cost:cache_read').getAttribute('data-source-amount'), '0.05');
    assert.equal(await row(card, 'cost:cache_read').getAttribute('data-cny-amount'), '0.35');
    const exprBlock = page.locator('[data-expr-scope="regional-reference"]').first();
    await exprBlock.waitFor();
    assert.equal(await exprBlock.getAttribute('data-expr-quote-id'), 'upstream:minimax:MiniMax-M4:USD');
    assert.equal(await exprBlock.locator('[data-regional-expr-label]').innerText(), regionalExprLabel);
    assert.equal(await exprBlock.locator('code').innerText(), expectedExpr);
    const copyBtn = exprBlock.locator('button').first();
    await copyBtn.click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expectedExpr);
    await assertNoPageOverflow(page);

    await visit('minimax-cn', 'MiniMax-M4');
    if (!Object.hasOwn(selection, 'MiniMax-M4')) {
      assert.equal(await page.locator('[data-quote-id]').count(), 0);
      assert.equal(await page.locator('[data-expr-scope]').count(), 0);
    } else {
      const cnCard = quoteAt(page, selection['MiniMax-M4']);
      assert.equal(await cnCard.count(), 1);
      assert.equal(await cnCard.getAttribute('data-syncable'), 'true');
      const cnExpr = page.locator('[data-expr-scope="unified-selected"]').first();
      await cnExpr.waitFor();
      assert.equal(await cnExpr.getAttribute('data-expr-quote-id'), selection['MiniMax-M4']);
      assert.equal(await cnExpr.locator('code').innerText(), 'tier("standard", p * 5 + cr * 0.3 + c * 20)');
    }
    await assertNoPageOverflow(page);
  });
  await verify('Dual-region models each display and copy their own primary quote expression', async () => {
    await visit('minimax-cn', 'MiniMax-M3.1-Flash');
    const cnExpr = page.locator('[data-expr-scope="unified-selected"]').first();
    await cnExpr.waitFor();
    const cnModel = catalog['minimax-cn'].models['MiniMax-M3.1-Flash'];
    const cnQuote = cnModel.pricing_view.groups
      .flatMap((g) => g.quotes)
      .find((q) => q.quoteId === cnModel.pricing_view.summary.quoteId);
    assert.equal(await cnExpr.getAttribute('data-expr-quote-id'), cnQuote.quoteId);
    assert.equal(await cnExpr.locator('code').innerText(), cnQuote.billing_expr);

    await visit('minimax', 'MiniMax-M3.1-Flash');
    const intlExpr = page.locator('[data-expr-scope="regional-reference"]').first();
    await intlExpr.waitFor();
    const intlModel = catalog.minimax.models['MiniMax-M3.1-Flash'];
    const intlQuote = intlModel.pricing_view.groups
      .flatMap((g) => g.quotes)
      .find((q) => q.quoteId === intlModel.pricing_view.summary.quoteId);
    assert.equal(await intlExpr.getAttribute('data-expr-quote-id'), intlQuote.quoteId);
    assert.equal(await intlExpr.locator('code').innerText(), intlQuote.billing_expr);
    await intlExpr.locator('button').first().click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), intlQuote.billing_expr);
  });
  await verify('Z.AI international Chat tariffs show only verified rates and independent formulas', async () => {
    const regionalNotice = {
      en: 'International price · not in pricing API',
      zh: '国外报价 · 未纳入价格 API',
      ja: '海外料金 · 価格 API 対象外',
    }[locale];
    const regionalExprLabel = {
      en: 'Reference formula · not in unified pricing API',
      zh: '参考公式 · 未纳入统一价格 API',
      ja: '参考計算式・統一価格 API 対象外',
    }[locale];
    const implicitUsage = {
      en: 'Cache hits use the read rate. Only misses are charged at the ordinary input rate.',
      zh: '命中部分按缓存读取价计费，仅未命中部分按普通输入价计费。',
      ja: 'ヒット分にはキャッシュ読み取り料金を適用し、未ヒット分にのみ通常の入力料金を適用します。',
    }[locale];
    const zaiModels = Object.entries(catalog.zai.models).filter(([, model]) =>
      model.pricing_view.summary.quoteId?.startsWith('us-zai-'),
    );
    assert.equal(zaiModels.length, 12);
    for (const [modelId, model] of zaiModels) {
      await visit('zai', modelId);
      const id = model.pricing_view.summary.quoteId;
      const quote = model.pricing_view.groups
        .flatMap((group) => group.quotes)
        .find((entry) => entry.quoteId === id);
      assert.ok(quote, modelId);
      assert.equal((await page.locator('[data-price-status="not-selected"]').first().innerText()), regionalNotice);
      const card = quoteAt(page, id);
      assert.equal(await card.count(), 1, modelId);
      assert.equal(await card.getAttribute('data-syncable'), 'false');
      for (const usage of ['input', 'output', 'cache_read']) {
        const rate = row(card, `cost:${usage}`);
        assert.equal(await rate.getAttribute('data-source-amount'), String(quote.sourcePrice[usage]), modelId);
        assert.equal(await rate.getAttribute('data-cny-amount'), String(quote.cnyCost[usage]), modelId);
      }
      assert.equal(await row(card, 'cost:cache_write').count(), 0, modelId);
      for (const condition of ['cacheMinimumInputTokens', 'cacheTtl', 'cacheStorage', 'cachedInputStorage'])
        assert.equal(await card.locator(`[data-condition="${condition}"]`).count(), 0, modelId);
      assert.ok(await card.locator('[data-condition="cacheWriteIncludedInInput"]').count(), modelId);
      assert.match(await page.locator('body').innerText(), new RegExp(implicitUsage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.doesNotMatch(await page.locator('body').innerText(), /Limited-time Free/);
      const exprBlock = page.locator('[data-expr-scope="regional-reference"]').first();
      await exprBlock.waitFor();
      assert.equal(await exprBlock.getAttribute('data-expr-quote-id'), id);
      assert.equal(await exprBlock.locator('[data-expr-cache-mode]').getAttribute('data-expr-cache-mode'), 'implicit');
      assert.equal(await exprBlock.locator('[data-regional-expr-label]').innerText(), regionalExprLabel);
      assert.equal(await exprBlock.locator('code').innerText(), quote.billing_expr);
      assert.doesNotMatch(quote.billing_expr, /\bcc\s*\*/);
      await exprBlock.locator('button').first().click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), quote.billing_expr);
      await assertNoPageOverflow(page);
    }
    await visit('zai', 'glm-5v-turbo');
    assert.equal(await page.locator('[data-quote-id]').count(), 0);
    assert.equal(await page.locator('[data-expr-scope]').count(), 0);
  });
  await verify('Deferred zai/glm-5.3-flashx-legal shows localized deferred notice with no zero price or formula', async () => {
    const deferredText = {
      en: 'Review deferred',
      zh: '核价已获准延期',
      ja: '料金確認を延期',
    }[locale];
    await visit('zai', 'glm-5.3-flashx-legal');
    const notice = page.locator('[data-price-status="deferred"]').first();
    await notice.waitFor();
    assert.equal(await notice.innerText(), deferredText);
    assert.equal(await page.locator('[data-quote-id]').count(), 0);
    assert.equal(await page.locator('[data-expr-scope]').count(), 0);
    const bodyText = await page.locator('body').innerText();
    assert.doesNotMatch(bodyText, /cc \* 0/);
    await assertNoPageOverflow(page);
  });
  const allViewQuotes = Object.values(catalog).flatMap((provider) =>
    Object.values(provider.models).flatMap((model) =>
      model.pricing_view.groups.flatMap((group) => group.quotes),
    ),
  );
  assert.equal(
    allViewQuotes.filter((quote) => quote.originalQuote?.priceRole === 'background-reference').length,
    0,
  );
  const selectedUpstream = selectedUpstreamDisplayEntries(catalog, selection);
  for (const { providerId, modelId, quote } of selectedUpstream) {
    await visit(providerId, modelId);
    const rendered = quoteAt(page, quote.quoteId);
    assert.equal(await rendered.count(), 1, quote.quoteId);
    assert.equal(await rendered.getAttribute('data-syncable'), 'true', quote.quoteId);
  }
  const regionalUpstream = regionalUpstreamDisplayEntries(catalog, selection);
  assert.ok(
    regionalUpstream.some(
      ({ providerId, modelId }) => providerId === 'minimax' && modelId === 'MiniMax-M4',
    ),
  );
  assert.deepEqual(findings, [], findings.join('\n'));
  return { findings: checks, passed: true, missingOriginalCny };
}
