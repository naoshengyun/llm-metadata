/** Exercise the final built site in real desktop and mobile Chromium. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { sha } from './upstream-cny.mjs';
import {
  assertCorePriceMatrix,
  checkDisplayPricing,
  checkPricingReviewFindings,
} from './check-display-pricing.mjs';

const [sitePath, playwrightPath, evidenceDir] = process.argv.slice(2);
assert.ok(
  sitePath && playwrightPath && evidenceDir,
  'Pass site, Playwright module and exclusive evidence directory',
);
const root = resolve(sitePath);
const { chromium } = await import(playwrightPath);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
const server = createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    assert.ok(file.startsWith(root + sep));
    const bytes = await readFile(file);
    response.writeHead(200, { 'content-type': contentTypes[extname(file)] }).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await mkdir(evidenceDir);
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ channel: 'chrome' });
const get = async (path) => {
  const response = await fetch(origin + '/' + path);
  assert.ok(response.ok, path);
  return response.text();
};
const snapshot = async (page, width, name) => {
  await page.evaluate(async () => {
    const settling = Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished),
    );
    // A paused transition must not block evidence capture; screenshots disable animations below.
    await Promise.race([settling, new Promise((resolve) => setTimeout(resolve, 1000))]);
  });
  await page.screenshot({ path: `${evidenceDir}/${width}-${name}.png`, animations: 'disabled' });
};
const results = { browser: browser.version(), viewports: [] };
const checkStatusUrl =
  'https://raw.githubusercontent.com/naoshengyun/llm-metadata/cny-official-check-state/official-check.json';

async function checkStatusDisplay(page, goto, path, current, display, respond) {
  const [firstQuote, secondQuote] = display.cnyPrice.quotes;
  assert.ok(secondQuote, 'Use multiple tariffs to check individual status');
  const selectQuote = (quote) =>
    page.locator('article').filter({ has: page.getByText(quote.quoteId, { exact: true }) });
  const firstCard = selectQuote(firstQuote);
  const secondCard = selectQuote(secondQuote);
  const state = (card, status) => card.locator(`[data-official-check="${status}"]`);
  const times = (locator) =>
    locator.locator('time').evaluateAll((nodes) => nodes.map((node) => node.dateTime));
  const publishedVersion = { candidateId: current.releaseId, sourceSha: current.sourceSha };
  const runtime = { url: 'https://github.com/naoshengyun/llm-metadata/actions/runs/1' };
  const rows = (attemptedAt, lastSuccess = attemptedAt, updates = {}) =>
    [firstQuote, secondQuote].map(({ quoteId }, index) => ({
      quoteId,
      identity: { providerId: 'moonshotai-cn', modelId: display.id },
      status: 'unchanged',
      latestAttemptedAt: attemptedAt,
      latestSuccessfulAt: index ? attemptedAt : lastSuccess,
      ...(index ? {} : updates),
    }));
  const report = (attemptedAt, results, version = publishedVersion) => ({
    schemaVersion: 1,
    publishedVersion: version,
    attemptedAt,
    runtime,
    results,
  });
  const refresh = async (snapshot) => {
    respond(snapshot);
    const next = page.waitForResponse(checkStatusUrl);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await (await next).finished();
  };

  await goto(path);
  await page.getByText('Check results are unavailable', { exact: true }).waitFor();
  const published = await firstCard.locator('pre').allTextContents();
  const evidence = await firstCard.getByText(/Evidence date/).innerText();

  const first = '2026-11-16T01:47:00.000Z';
  await refresh(report(first, rows(first)));
  await state(firstCard, 'unchanged').waitFor();
  assert.deepEqual(await times(state(firstCard, 'unchanged')), [first, first]);

  const second = '2026-11-17T01:47:00.000Z';
  const secondSnapshot = report(second, rows(second));
  await refresh(secondSnapshot);
  await state(firstCard, 'unchanged').locator(`time[datetime="${second}"]`).first().waitFor();
  assert.deepEqual(await times(state(firstCard, 'unchanged')), [second, second]);

  const third = '2026-11-18T01:47:00.000Z';
  const failure = 'Official source response could not be parsed';
  await refresh(report(third, rows(third, second, { status: 'failed', reason: failure })));
  await state(firstCard, 'failed').getByText(failure).waitFor();
  assert.deepEqual(await times(state(firstCard, 'failed')), [third, second]);
  assert.deepEqual(await times(state(secondCard, 'unchanged')), [third, third]);
  await refresh(secondSnapshot);
  // Let the older response finish its render cycle before checking the visible latest attempt.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  assert.deepEqual(await times(state(firstCard, 'failed')), [third, second]);

  const fourth = '2026-11-19T01:47:00.000Z';
  const review = 'https://github.com/naoshengyun/llm-metadata/pull/69';
  await refresh(
    report(
      fourth,
      rows(fourth, fourth, {
        status: 'changed',
        proposal: { status: 'opened', number: 69, url: review },
      }),
    ),
  );
  const pending = state(firstCard, 'changed').getByRole('link', { name: 'Awaiting review' });
  await pending.waitFor();
  assert.equal(await pending.getAttribute('href'), review);

  await refresh(null);
  await page.getByText(/Showing the last results received/).waitFor();
  assert.equal(await pending.count(), 1);
  const fifth = '2026-11-20T01:47:00.000Z';
  await refresh(report(fifth, rows(fifth), { ...publishedVersion, sourceSha: 'a'.repeat(40) }));
  const mismatch = page.getByText('No check results for this published version yet', {
    exact: true,
  });
  await mismatch.waitFor();
  assert.equal(await firstCard.locator('[data-official-check]').count(), 0);
  assert.equal(await secondCard.locator('[data-official-check]').count(), 0);
  assert.deepEqual(await firstCard.locator('pre').allTextContents(), published);
  assert.equal(await firstCard.getByText(/Evidence date/).innerText(), evidence);
  return {
    input: 'controlled status responses',
    samePrice: 2,
    failure: true,
    staleRejected: true,
    pendingReview: true,
    transportFailure: true,
    mismatchedVersion: true,
  };
}
try {
  const current = JSON.parse(await get('current.json'));
  assert.equal(current.schemaVersion, 3);
  const fixedManifest = await get(current.fixedBase + 'manifest.json');
  assert.equal(sha(fixedManifest), current.manifestSha256);
  const { sourceSha, stats, files } = JSON.parse(fixedManifest);
  results.sourceSha = sourceSha;
  results.candidateId = current.releaseId;
  results.manifestSha256 = current.manifestSha256;
  const canonical = await get('api/newapi/ratio_config.json');
  assert.equal(await get(current.modelSource), canonical);
  assert.equal(sha(canonical), current.modelSourceSha256);
  results.ratioSha256 = sha(canonical);
  const { data } = JSON.parse(canonical);
  const names = Object.keys(data.billing_expr).sort();
  assert.equal(names.length, stats.apiModels);
  assert.deepEqual(Object.keys(data.billing_mode).sort(), names);
  const seedance = 'doubao-seedance-2-5-260628';
  assert.ok(names.includes(seedance));
  const coverage = JSON.parse(await get(current.fixedBase + 'coverage.json'));
  const selection = JSON.parse(await get(current.fixedBase + 'selection.json'));
  assert.equal(
    Object.hasOwn(data.billing_expr, 'MiniMax-M4'),
    Object.hasOwn(selection, 'MiniMax-M4'),
    'MiniMax-M4 presence in ratio_config must match fixed unified selection',
  );
  assert.equal(
    Object.hasOwn(data.billing_expr, 'glm-5.3-flashx-legal'),
    Object.hasOwn(selection, 'glm-5.3-flashx-legal'),
    'glm-5.3-flashx-legal presence in ratio_config must match fixed unified selection',
  );
  const removedProviders = [...coverage.excludedProviderIds, 'dashscope-anthropic'];
  const notOffered = coverage.models.find(({ status }) => status === 'not-offered');
  const deprecated = coverage.models.find(({ status }) => status === 'deprecated');
  for (const q of coverage.quotes.filter(({ outputKind }) => outputKind === 'tool-reference'))
    assert.ok(!names.includes(q.modelId));

  // Check the complete localized public catalog contract, including exact selected owner and expression.
  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    const allPath = prefix + 'all.json';
    const text = await get(allPath);
    assert.equal(await get(current.fixedBase + allPath), text);
    assert.equal(sha(text), files[allPath].sha256);
    const all = JSON.parse(text);
    const { providers } = JSON.parse(await get(prefix + 'providers.json'));
    assert.ok(
      providers.every(({ id, subscription }) => !removedProviders.includes(id) && !subscription),
    );
    for (const id of removedProviders) {
      assert.ok(!Object.hasOwn(all, id), id);
      const response = await fetch(origin + '/' + prefix + 'providers/' + id + '.json');
      assert.equal(response.status, 404, prefix + id);
    }
    const syncable = new Map();
    const index = JSON.parse(await get(prefix + 'index.json'));
    assert.ok(index.models.every(({ providerId }) => !removedProviders.includes(providerId)));
    const indexKeys = new Set(
      index.models.map(({ providerId, id }) => JSON.stringify([providerId, id])),
    );
    assert.equal(indexKeys.size, stats.models);
    for (const [providerId, provider] of Object.entries(all)) {
      const providerPath = prefix + 'providers/' + providerId + '.json';
      const detail = await get(current.fixedBase + providerPath);
      assert.equal(sha(detail), files[providerPath].sha256);
      assert.deepEqual(JSON.parse(detail), provider);
      for (const [id, model] of Object.entries(provider.models)) {
        assert.ok(indexKeys.has(JSON.stringify([providerId, id])));
        if (model.cnyPrice.exported) {
          assert.ok(!syncable.has(id), id);
          syncable.set(id, model.cnyPrice.expr);
          assert.equal(model.cost.publication_expr, model.cnyPrice.expr, id);
          assert.equal(model.cnyPrice.quotes.filter((q) => q.syncable).length, 1, id);
          assert.equal(data.billing_mode[id], 'tiered_expr', id);
        } else assert.ok(!model.cost?.publication_expr, id);
      }
    }
    assert.deepEqual(Object.fromEntries(syncable), data.billing_expr);
  }

  const previous = JSON.parse(await get('upstream-current.json'));
  assert.ok((await get('publication.html')).includes('./' + current.modelSource));
  assert.equal(sha(await get(previous.modelSource)), previous.modelSourceSha256);
  assert.ok((await get('upstream-publication.html')).includes('./' + previous.modelSource));
  const first = JSON.parse(await get('legacy-current.json'));
  const firstSource = `versions/${first.releaseId}/ratio_config.json`;
  assert.ok((await get('legacy-publication.html')).includes('./' + firstSource));
  assert.notEqual(await get(firstSource), canonical);
  const english = JSON.parse(await get('api/all.json'));
  const modelNameOverrides = JSON.parse(
    await readFile('data/naoshengyun/model-additions.json', 'utf8'),
  ).modelNameOverrides;
  for (const { providerId, modelId, name } of modelNameOverrides) {
    assert.equal(english[providerId].models[modelId].id, modelId);
    assert.equal(english[providerId].models[modelId].name, name);
  }
  const newSeedanceModels = [
    ['doubao-seedance-2-6-261215', '2026-12'],
    ['doubao-seedance-2-6-flash-261215', '2026-12'],
    ['doubao-seedance-2-5-flash-261115', '2026-11'],
  ];
  for (const [modelId, releaseDate] of newSeedanceModels) {
    const model = english.volcengine.models[modelId];
    assert.equal(model.release_date, releaseDate);
    assert.deepEqual(model.outputDuration, { minSeconds: 4, maxSeconds: 30 });
  }
  const structuredCoverage = files['display-coverage.json']
    ? JSON.parse(await get(current.fixedBase + 'display-coverage.json'))
    : null;
  const flashName = english.deepseek.models['deepseek-v4.1-flash'].name;
  const flashDetailsLabel = 'View details for ' + flashName;
  const display = english['moonshotai-cn'].models['kimi-k3.1-pro'];
  const qwenQuote = english['alibaba-cn'].models['qwen4-max'].pricing_view.groups
    .flatMap((group) => group.quotes)
    .find((quote) => quote.selected);
  const qwenRates = qwenQuote.sourcePrice;
  const qwenMinimum = qwenQuote.originalQuote.conditions.cacheMinimumInputTokens;
  assert.equal(
    data.billing_expr['qwen4-max'],
    `tier("standard", p * ${qwenRates.input} + cr * ${qwenRates.cache_read} + cc * ${qwenRates.cache_write} + cc1h * ${qwenRates.cache_write_1h} + c * ${qwenRates.output})`,
  );
  const expectedKimiPrices = [display.cost.input, display.cost.output]
    .filter(Number.isFinite)
    .map((price) => '¥' + Number(price.toPrecision(4)));
  const select = (id, model) =>
    '/#' + new URLSearchParams({ p: id, ...(model ? { m: model } : {}) });

  for (const viewport of [
    { width: 1366, height: 900 },
    { width: 375, height: 844 },
    { width: 320, height: 844 },
  ]) {
    const mobile = viewport.width < 700;
    const context = await browser.newContext({
      viewport,
      locale: 'en-US',
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
      reducedMotion: 'reduce',
      permissions: ['clipboard-read', 'clipboard-write'],
      acceptDownloads: true,
    });
    let statusResponse = null;
    await context.route(checkStatusUrl, (route) =>
      route.fulfill({
        status: statusResponse ? 200 : 503,
        headers: { 'access-control-allow-origin': '*' },
        ...(statusResponse && { json: statusResponse }),
      }),
    );
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (
        url.origin === origin &&
        response.status() >= 400 &&
        /(?:\.(?:html|js|css|json)|\/)$/.test(url.pathname)
      )
        errors.push(`${response.status()} ${url.pathname}`);
    });
    const goto = (path) => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
    const expectVisible = (locator) => locator.waitFor({ timeout: 7000 });
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const readCopy = async (button) => {
      const target = await button.elementHandle();
      await button.click();
      await page.waitForFunction((element) => element.dataset.copied === 'true', target);
      await target.dispose();
      return clipboard();
    };
    if (viewport.width === 1366) {
      for (const { providerId, modelId, name } of modelNameOverrides) {
        await goto(select(providerId, modelId));
        await expectVisible(page.getByRole('heading', { name, exact: true }));
        await expectVisible(page.getByText(modelId, { exact: true }).first());
        assert.equal(
          await readCopy(page.getByRole('button', { name: 'Copy to clipboard', exact: true }).first()),
          modelId,
        );
      }
    }
    const qwen = {};
    async function checkQwen(locale) {
      const expected = {
        en: [
          'Official tariffs',
          'Cache write · 1 hour',
          'CNY base price · included in API',
          'Writes default to 5 minutes',
          '5m-to-1h upgrades bill the upgraded portion as 1h creation',
          'Ordinary input and cache reads/writes do not overlap',
          `implicit and explicit cache hits are both ${qwenRates.cache_read}`,
          `5-minute/1-hour writes are ${qwenRates.cache_write}/${qwenRates.cache_write_1h}`,
          `minimum cache prefix is ${qwenMinimum} tokens`,
          'actual billing remains unverified',
        ],
        zh: [
          '官方价目',
          '缓存写入 · 1 小时',
          'CNY 基础价 · 已纳入价格 API',
          '默认 5 分钟',
          '5 分钟升级为 1 小时的部分按 1 小时创建收费',
          '普通输入与缓存读写互斥',
          `隐式/显式命中同价 ${qwenRates.cache_read}`,
          `5 分钟/1 小时写入为 ${qwenRates.cache_write}/${qwenRates.cache_write_1h}`,
          `缓存前缀最少为 ${qwenMinimum} Token`,
          '实际计费仍未验证',
        ],
        ja: [
          '公式料金表',
          'キャッシュ書き込み・1 時間',
          'CNY 基準価格・API 対象',
          'TTL は既定で 5 分',
          'アップグレード部分は 1 時間の作成として課金',
          '通常入力とキャッシュ読書込は重複しません',
          `暗黙・明示のヒットはともに${qwenRates.cache_read}`,
          `5分・1時間の書込は${qwenRates.cache_write}/${qwenRates.cache_write_1h}`,
          `キャッシュのプレフィックスは最低${qwenMinimum}トークン`,
          '実課金は未検証',
        ],
      }[locale];
      await goto(select('alibaba-cn', 'qwen4-max'));
      await expectVisible(page.getByRole('heading', { name: expected[0] }));
      const text = await page.locator('body').innerText();
      for (const value of expected) assert.ok(text.includes(value), locale + ': ' + value);
      for (const amount of [
        qwenRates.input,
        qwenRates.output,
        qwenRates.cache_read,
        qwenRates.cache_write,
        qwenRates.cache_write_1h,
      ])
        assert.ok(text.includes('¥' + amount), locale + ': ¥' + amount);
      assert.equal(
        await page.locator('code').filter({ hasText: 'tier(' }).innerText(),
        data.billing_expr['qwen4-max'],
      );
      await snapshot(page, viewport.width, 'qwen4-max-' + locale);
      return {
        passed: true,
        expression: data.billing_expr['qwen4-max'],
        sourcePrice: qwenRates,
        cacheMinimumInputTokens: qwenMinimum,
      };
    }

    await goto(select('moonshotai-cn'));
    await page.getByRole('button', { name: 'Card view' }).click();
    const kimi = page.locator('article').filter({
      has: page.getByRole('button', { name: 'View details for Kimi K3.1 Pro', exact: true }),
    });
    if (display.cnyPrice.exported)
      await expectVisible(kimi.getByText('CNY base price · included in API'));
    for (const price of expectedKimiPrices) assert.ok((await kimi.innerText()).includes(price));
    await snapshot(page, viewport.width, 'cards');
    await page.getByRole('button', { name: 'Table view' }).click();
    const row = page.getByRole('row').filter({
      has: page.getByRole('button', { name: 'View details for Kimi K3.1 Pro', exact: true }),
    });
    if (display.cnyPrice.exported)
      await expectVisible(row.getByText('CNY base price · included in API'));
    for (const price of expectedKimiPrices) assert.ok((await row.innerText()).includes(price));
    await snapshot(page, viewport.width, 'table');
    await page.getByRole('textbox', { name: 'Search models…', exact: true }).fill('kimi-k3.1-pro');
    await page.getByRole('button', { name: 'View details for Kimi K3.1 Pro', exact: true }).click();
    await expectVisible(page.getByRole('heading', { name: 'Official tariffs' }));
    if (display.cnyPrice.exported)
      assert.equal(
        await page.locator('code').filter({ hasText: 'tier(' }).innerText(),
        data.billing_expr['kimi-k3.1-pro'],
      );
    await page.getByRole('heading', { name: 'Official tariffs' }).scrollIntoViewIfNeeded();
    await snapshot(page, viewport.width, 'detail');
    if (display.cnyPrice.exported) {
      await expectVisible(page.getByText('Eligible for the native expression').first());
      await expectVisible(
        page.getByText('Save and read-back awaiting verification for this candidate').first(),
      );
      await expectVisible(page.getByText('Actual billing awaiting verification').first());
    }
    qwen.en = await checkQwen('en');
    await goto(select('moonshotai-cn', 'kimi-k3.1-pro'));

    await page.getByRole('button', { name: 'View details for Moonshot AI', exact: true }).click();
    assert.doesNotMatch(
      await page.locator('body').innerText(),
      /explicit-official-price-selected/,
    );
    assert.equal(new URL(page.url()).hash, select('moonshotai', 'kimi-k3.1-pro').split('/')[1]);

    if (mobile) await page.getByText('Search providers / all models', { exact: true }).click();
    await page
      .getByRole('textbox', { name: 'Filter providers or models…' })
      .fill('gpt-image-2.5-sunburst');
    await page.getByRole('button', { name: /gpt-image-2\.5-sunburst/i }).click();
    assert.equal(
      new URL(page.url()).hash,
      select('openai', 'gpt-image-2.5-sunburst').split('/')[1],
    );
    if (english.openai.models['gpt-image-2.5-sunburst'].cnyPrice.exported)
      await expectVisible(page.getByText('Current selection · sync candidate', { exact: true }).first());
    if (mobile)
      assert.ok(
        !(await page.getByRole('textbox', { name: 'Filter providers or models…' }).isVisible()),
      );

    await goto(select('deepseek'));
    await page.getByRole('button', { name: 'Card view' }).click();
    const flashCard = page.locator('article').filter({
      has: page.getByRole('button', {
        name: flashDetailsLabel,
        exact: true,
      }),
    });
    await expectVisible(flashCard.getByText('deepseek-v4.1-flash', { exact: true }));
    assert.equal(await flashCard.getByText('deepseek-flash', { exact: true }).count(), 0);
    assert.equal(
      await readCopy(flashCard.getByRole('button', { name: 'Copy to clipboard', exact: true })),
      'deepseek-v4.1-flash',
    );
    await page
      .getByRole('button', { name: flashDetailsLabel, exact: true })
      .click();
    await expectVisible(
      page.locator('[data-pricing-provider="deepseek"][data-pricing-model="deepseek-v4.1-flash"]'),
    );
    assert.equal(
      new URL(page.url()).hash,
      select('deepseek', 'deepseek-v4.1-flash').split('/')[1],
    );
    assert.equal(
      await readCopy(page.getByRole('button', { name: 'Copy to clipboard', exact: true }).first()),
      'deepseek-v4.1-flash',
    );
    await snapshot(page, viewport.width, 'deepseek-v4.1-flash');
    if (mobile) await page.getByText('Search providers / all models', { exact: true }).click();
    await page
      .getByRole('textbox', { name: 'Filter providers or models…' })
      .fill('deepseek-v4.1-flash');
    await page
      .getByRole('button', {
        name: flashName + ' DeepSeek · deepseek-v4.1-flash',
        exact: true,
      })
      .click();
    assert.equal(
      new URL(page.url()).hash,
      select('deepseek', 'deepseek-v4.1-flash').split('/')[1],
    );
    await goto(select('deepseek', 'deepseek-flash'));
    await expectVisible(
      page.locator('[data-pricing-provider="deepseek"][data-pricing-model="deepseek-v4.1-flash"]'),
    );
    assert.equal(
      new URL(page.url()).hash,
      select('deepseek', 'deepseek-v4.1-flash').split('/')[1],
    );
    await goto(select('deepseek'));
    await page.getByRole('button', { name: 'Table view' }).click();
    const flashRow = page.getByRole('row').filter({
      has: page.getByRole('button', {
        name: flashDetailsLabel,
        exact: true,
      }),
    });
    await expectVisible(flashRow.getByText('deepseek-v4.1-flash', { exact: true }));
    assert.equal(await flashRow.getByText('deepseek-flash', { exact: true }).count(), 0);

    const glm = english.zhipuai.models['glm-4.5-air'];
    const glmConditions = glm.cnyPrice.quotes.find(({ originalQuote }) => originalQuote?.conditions)
      ?.originalQuote.conditions;
    if (glmConditions) {
      await goto(select('zhipuai', 'glm-4.5-air'));
      await expectVisible(page.locator('[data-pricing-row]').first());
      if (structuredCoverage) {
        const key = Object.keys(glmConditions)[0];
        await expectVisible(page.locator(`[data-condition="${key}"]`).first());
      } else {
        await expectVisible(
          page
            .locator('pre')
            .filter({ hasText: JSON.stringify(glmConditions, null, 2) })
            .first(),
        );
      }
    }

    if (deprecated) {
      await goto(select(deprecated.providerId, deprecated.modelId));
      await expectVisible(page.getByText('Model deprecated', { exact: true }).first());
    }
    if (notOffered) {
      await goto(select(notOffered.providerId, notOffered.modelId));
      await expectVisible(page.getByText('Not offered by Naoshengyun', { exact: true }));
      assert.equal(await page.getByRole('heading', { name: 'Official tariffs' }).count(), 0);
    }

    if (english['minimax-cn'].models['MiniMax-H3'].cnyPrice.exported) {
      await goto(select('minimax-cn'));
      await page.getByRole('button', { name: 'Card view' }).click();
      const h3 = page.locator('article').filter({
        has: page.getByRole('button', { name: 'View details for MiniMax-H3', exact: true }),
      });
      if (structuredCoverage) {
        await expectVisible(h3.getByText('Multiple billing units', { exact: true }));
      } else {
        await expectVisible(h3.getByText(/input_images.*First 5 images free/).first());
      }
    }

    await goto(select('volcengine', seedance));
    for (const [modelId] of newSeedanceModels) {
      await goto(select('volcengine', modelId));
      await expectVisible(page.getByText('4–30 seconds', { exact: true }).first());
    }
    await goto(select('volcengine', seedance));
    for (const name of [
      structuredCoverage
        ? '4K prices are reference only; actual billing verification is still pending.'
        : 'seedance-4k-two-target-billing-cases-unverified',
      'Official price documented',
      'Model expression import evidence',
      'Target deployment billing still pending for both 4K cases',
    ])
      await expectVisible(page.getByText(name, { exact: false }).first());
    let fullTariff;
    if (structuredCoverage) {
      fullTariff = page.locator('[data-quote-status="validation-held"]');
      const rows = fullTariff.locator('[data-pricing-row]');
      assert.deepEqual(
        await rows.evaluateAll((entries) => entries.map((row) => Number(row.dataset.sourceAmount))),
        [31, 19],
      );
      for (const name of ['Without input video', 'With input video'])
        await expectVisible(rows.getByRole('rowheader', { name, exact: false }));
    } else {
      fullTariff = page.getByRole('table', { name: 'CNY per million billable video tokens' });
      const rows = fullTariff.locator('tbody tr');
      assert.deepEqual(
        await rows.evaluateAll((entries) =>
          entries.map((row) => [...row.cells].map((cell) => cell.textContent)),
        ),
        english.volcengine.models[seedance].cnyPrice.quotes
          .find(({ sourcePrice }) => sourcePrice?.rows)
          .sourcePrice.rows.map((row) => row.map(String)),
      );
      assert.equal(await rows.count(), 1);
      await expectVisible(rows.getByRole('rowheader', { name: '4K', exact: true }));
    }
    const syncQuote = english.volcengine.models[seedance].cnyPrice.quotes.find(
      ({ syncable }) => syncable,
    );
    const syncCard = page.locator('article').filter({
      has: page.getByText(syncQuote.quoteId, { exact: true }),
    });
    await expectVisible(syncCard.getByText('Current selection · sync candidate', { exact: true }));
    assert.deepEqual(syncQuote.originalQuote.conditions.syncableResolutions, [
      '480p',
      '720p',
      '1080p',
    ]);
    assert.deepEqual(
      syncQuote.sourcePrice.map((tier) => tier.charges[0].amount),
      [70, 42, 70, 42, 77, 46],
    );
    await expectVisible(
      page
        .getByText('output token count reported by the API', { exact: false })
        .first(),
    );
    await expectVisible(
      page.getByText('Draft and final are two separately charged tasks', { exact: false }).first(),
    );
    await fullTariff.scrollIntoViewIfNeeded();
    await snapshot(page, viewport.width, 'seedance');

    // Actually use every provider clipboard that contributes at least one native key.
    const selectedProviders = [
      ...new Set(
        coverage.models.filter(({ syncable }) => syncable).map(({ providerId }) => providerId),
      ),
    ];
    const merged = { billing_expr: {}, billing_mode: {} };
    for (const provider of selectedProviders) {
      await goto(select(provider));
      const { data: subset } = JSON.parse(
        await readCopy(page.getByRole('button', { name: 'Copy ratio_config' })),
      );
      for (const field of ['billing_expr', 'billing_mode']) {
        for (const [key, value] of Object.entries(subset[field])) {
          assert.ok(!Object.hasOwn(merged[field], key), key);
          merged[field][key] = value;
        }
      }
    }
    assert.deepEqual(merged, data);

    await page.getByRole('button', { name: 'new-api' }).click();
    const dialog = page.getByRole('dialog');
    await expectVisible(
      dialog.getByText('A plugin-specific override takes precedence.', { exact: false }),
    );
    await expectVisible(dialog.getByText('tool calls are free', { exact: false }));
    await dialog.getByText('Official tool tariff references').click();
    await expectVisible(dialog.getByText(/search_std · CNY [0-9.]+ \/ per_call/));
    await dialog.getByText('Official tool tariff references').click();
    assert.equal(
      await readCopy(dialog.getByRole('button', { name: 'Copy full configuration' })),
      canonical,
    );
    const download = page.waitForEvent('download');
    await dialog.getByRole('link', { name: 'Download configuration' }).click();
    const downloaded = await download;
    assert.equal(downloaded.suggestedFilename(), 'ratio_config.json');
    assert.equal(await readFile(await downloaded.path(), 'utf8'), canonical);
    assert.equal(
      new URL(
        await dialog.getByRole('link', { name: 'Download configuration' }).getAttribute('href'),
        origin + '/',
      ).pathname,
      '/' + current.modelSource,
    );
    await snapshot(page, viewport.width, 'export');
    await page.keyboard.press('Escape');

    const officialChecks = await checkStatusDisplay(
      page,
      goto,
      select('moonshotai-cn', display.id),
      current,
      display,
      (response) => {
        statusResponse = response;
      },
    );
    assert.equal(await get(current.modelSource), canonical);
    assert.equal(await get('api/newapi/ratio_config.json'), canonical);
    assert.equal(await get(current.fixedBase + 'manifest.json'), fixedManifest);
    await goto(select('moonshotai-cn'));

    const structured = {};
    const checkStructured = async (locale) => {
      const catalog =
        locale === 'en' ? english : JSON.parse(await get(`api/i18n/${locale}/all.json`));
      structured[locale] = await checkDisplayPricing({
        page,
        config: data,
        goto,
        select,
        catalog,
        locale,
        coverage: structuredCoverage,
        readCopy,
        snapshot: (page, name) => snapshot(page, viewport.width, name),
      });
      structured[locale].reviewFindings = await checkPricingReviewFindings({
        page,
        goto,
        select,
        current,
        catalog,
        coverage,
        selection,
        locale,
        mobile,
        checkStatusUrl,
        respond: (response) => {
          statusResponse = response;
        },
      });
    };
    if (structuredCoverage) {
      await checkStructured('en');
      await goto(select('moonshotai-cn'));
    }
    await page.getByRole('button', { name: 'Change language' }).click();
    await page.getByRole('menuitemradio', { name: '中文' }).click();
    await expectVisible(page.getByRole('button', { name: '表格视图' }));
    if (structuredCoverage) {
      await checkStructured('zh');
      await goto(select('moonshotai-cn'));
    }
    qwen.zh = await checkQwen('zh');
    await goto(select('moonshotai-cn'));
    await page.getByRole('button', { name: '切换语言' }).click();
    await page.getByRole('menuitemradio', { name: '日本語' }).click();
    await expectVisible(page.getByRole('button', { name: 'テーブル表示' }));
    if (structuredCoverage) await checkStructured('ja');
    qwen.ja = await checkQwen('ja');
    await goto(select('moonshotai-cn', 'kimi-k3.1-pro'));
    await expectVisible(page.getByRole('heading', { name: '公式料金表' }));
    assert.deepEqual(errors, []);
    results.viewports.push({
      viewport,
      mobile,
      providersCopied: selectedProviders.length,
      modelsCompared: names.length,
      languages: ['en', 'zh', 'ja'],
      qwen,
      officialChecks,
      structured,
      errors,
    });
    await context.close();
  }
  if (structuredCoverage) assertCorePriceMatrix(results.viewports);
  results.passed = true;
} catch (error) {
  results.failed = error.message;
  throw error;
} finally {
  await browser.close();
  server.close();
  await writeFile(
    resolve(evidenceDir, 'browser-report.json'),
    JSON.stringify(results, null, 2) + '\n',
  );
}
console.log(JSON.stringify(results, null, 2));
