import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';
import { readHistoricalOfficialInputs } from './fixtures/november-2026-cny.mjs';

const directory = mkdtempSync(join(tmpdir(), 'official-domestic-'));
const baseline = join(directory, 'baseline');
after(() => rmSync(directory, { recursive: true, force: true }));
execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', baseline]);
const attemptedAt = '2026-11-18T13:00:00Z';

test('Ark release evidence covers Seedance release dates and output durations', () => {
  const additions = JSON.parse(readFileSync('data/naoshengyun/model-additions.json', 'utf8'));
  const guide = gunzipSync(
    readFileSync(
      new URL('./fixtures/official-check/domestic/volcengine-seedance-guide-2026-12-24.gz', import.meta.url),
    ),
  );
  const release = gunzipSync(
    readFileSync(
      new URL('./fixtures/official-check/domestic/volcengine-release-2026-12-24.gz', import.meta.url),
    ),
  );
  assert.equal(createHash('sha256').update(guide).digest('hex'), additions.source.sha256);
  assert.equal(
    createHash('sha256').update(release).digest('hex'),
    additions.source.supplemental[0].sha256,
  );
  for (const modelId of ['doubao-seedance-2-6-261215', 'doubao-seedance-2-6-flash-261215', 'doubao-seedance-2-5-flash-261115']) {
    assert.ok(guide.includes(Buffer.from(modelId)));
    assert.ok(release.includes(Buffer.from(modelId)));
  }
  assert.match(guide.toString(), /最长为 30 秒/);
  assert.match(release.toString(), /202612/);
  assert.match(release.toString(), /202611/);
});

test('Ark model detail titles provide undated display names for every priced Seedance ID', () => {
  const additions = JSON.parse(readFileSync('data/naoshengyun/model-additions.json', 'utf8'));
  const expectedModelIds = currentCatalog.records
    .filter(
      ({ provider, model }) =>
        provider === 'volcengine' && model.startsWith('doubao-seedance-'),
    )
    .map(({ model }) => model)
    .sort();
  assert.deepEqual(
    additions.modelNameOverrides.map(({ modelId }) => modelId).sort(),
    expectedModelIds,
  );
  for (const override of additions.modelNameOverrides) {
    const body = gunzipSync(readFileSync(override.source.fixture));
    assert.equal(
      createHash('sha256').update(body).digest('hex'),
      override.source.sha256,
      override.modelId,
    );
    const title = /<title[^>]*>([^<]+)<\/title>/.exec(body.toString())?.[1];
    assert.equal(title, override.name + ' - 火山方舟', override.modelId);
  }
});

const bailianExplicitReference = 'dashscope--qwen3.7-plus--cn-beijing-online-original-explicit';
const kimiProBatchReference = 'cn-moonshot-kimi-k3.1-pro-batch';
const historicalReferenceBaseline = join(directory, 'historical-reference-baseline');
const currentCatalog = JSON.parse(readFileSync('data/cny/official-catalog.json'));
const historicalReferences = new Map(
  readHistoricalOfficialInputs()
    .catalog.records.filter(({ id }) =>
      [bailianExplicitReference, kimiProBatchReference].includes(id),
    )
    .map((record) => [record.id, record]),
);
assert.equal(historicalReferences.size, 2);
const historicalReferenceCatalog = join(directory, 'historical-reference-catalog.json');
writeFileSync(
  historicalReferenceCatalog,
  JSON.stringify({
    ...currentCatalog,
    records: currentCatalog.records.map((record) => historicalReferences.get(record.id) ?? record),
  }),
);
execFileSync(process.execPath, [
  'scripts/build-unified-cny.mjs',
  historicalReferenceBaseline,
  'data/cny/unified-policy.json',
  historicalReferenceCatalog,
]);

function check(
  sourceName,
  transform = (body) => body,
  status = 200,
  supplementalStatus = 200,
  captureAt = attemptedAt,
  { sourceFixtures = {}, comparison = baseline } = {},
) {
  const captureDate = captureAt.slice(0, 10);
  const body = gunzipSync(
    readFileSync(
      new URL(
        `./fixtures/official-check/domestic/${sourceName}-${captureDate}.gz`,
        import.meta.url,
      ),
    ),
  );
  return checkOfficialPrices({
    baseline: comparison,
    attemptedAt: captureAt,
    getResponse: async ({ id, url }) => {
      const supplementNames = {
        'tencent-cn--migration': 'tencent-migration',
        'alibaba-cn--cache': 'alibaba-cache',
        'alibaba-cn--thinking': 'alibaba-thinking',
        'alibaba-cn--omni': 'alibaba-omni',
        'alibaba-cn--character': 'alibaba-character',
        'volcengine-cn--model-list': 'volcengine-models',
        'minimax-cn--cache': 'minimax-cache',
        'minimax-cn--video': 'minimax-video',
      };
      const stepfunAudio =
        sourceName === 'stepfun' &&
        url === 'https://platform.stepfun.com/docs/zh/guides/models/audio.md';
      const supplement = stepfunAudio
        ? 'stepfun-audio'
        : id.startsWith(sourceName + '-cn--') && supplementNames[id];
      if (supplement) {
        const supplementDate = supplement === 'volcengine-models' ? captureDate : '2026-11-18';
        const fixture = sourceFixtures[id] ?? supplement + '-' + supplementDate;
        return {
          body: gunzipSync(
            readFileSync(
              new URL(`./fixtures/official-check/domestic/${fixture}.gz`, import.meta.url),
            ),
          ),
          url,
          obtainedAt: captureAt,
          status: supplementalStatus,
        };
      }
      const stepfunPricing =
        sourceName === 'stepfun' &&
        url === 'https://platform.stepfun.com/docs/zh/guides/pricing/details.md';
      if (!stepfunPricing && id !== `${sourceName}-cn`)
        throw Error('Response outside fixture scope');
      return { body: transform(body), url, obtainedAt: captureAt, status };
    },
  });
}

// Fixed pages are snapshots: whether a list price they show is a change depends on the catalog.
const listedStatus = ({ quoteId, observed }) =>
  isDeepStrictEqual(
    currentCatalog.records.find((record) => record.id === quoteId).cost,
    observed.sourcePrice,
  )
    ? 'unchanged'
    : 'changed';

// Limited-time-free cache charges are no longer recorded; a catalog still holding one is a change.
const freeCacheStatus = ({ quoteId }) => {
  const { conditions = {} } = currentCatalog.records.find((record) => record.id === quoteId);
  return conditions.cacheWrite === 'limited-time-free' ||
    conditions.cacheStorage === 'limited-time-free'
    ? 'changed'
    : 'unchanged';
};

const xiaomiId = 'cn-xiaomi-mimo-v2.6-pro-standard';
const resultFor = (report, id = xiaomiId) => report.results.find(({ quoteId }) => quoteId === id);

test('Xiaomi uses the domestic real-time tariff and records no free cache-write term', async () => {
  const result = resultFor(await check('xiaomi'));
  assert.equal(result?.status, freeCacheStatus(result), result?.reason);
  assert.deepEqual(result.observed.sourcePrice, { input: 3, output: 6, cache_read: 0.025 });
  assert.deepEqual(result.observed.conditions, {});
  const { data } = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.equal(data.billing_expr['mimo-v2.6-pro'], 'tier("standard", p * 3 + cr * 0.025 + c * 6)');
});

test('Bailing and LongCat take the undiscounted RMB list price from the exact first-party tables', async () => {
  const bailing = resultFor(await check('bailing'), 'cn-bailing-Ling-3.1-flash-standard');
  const longcat = resultFor(await check('longcat'), 'cn-longcat-LongCat-2.0-standard');
  assert.equal(bailing?.status, listedStatus(bailing), bailing?.reason);
  assert.equal(longcat?.status, listedStatus(longcat), longcat?.reason);
  // Bailing's crossed-out amounts and LongCat's "原价" column are the list prices.
  assert.deepEqual(bailing.observed.sourcePrice, { input: 2, output: 6, cache_read: 0.4 });
  assert.deepEqual(longcat.observed.sourcePrice, { input: 5, output: 20, cache_read: 0.1 });
});

test('BigModel China reads model modalities as conditions and records no free cache storage', async () => {
  for (const captureAt of [attemptedAt, '2026-11-19T11:18:39.857Z']) {
    const report = await check('zhipu', undefined, 200, 200, captureAt);
    const result = resultFor(report, 'cn-zhipu-glm-5.3-flash-standard');
    assert.equal(result.status, freeCacheStatus(result), result.reason);
    assert.deepEqual(result.observed.sourcePrice, { input: 0.8, output: 2.8, cache_read: 0.23 });
    assert.equal(result.observed.conditions.cacheStorage, undefined);
    assert.equal(result.observed.conditions.cacheStorageUnit, undefined);
    assert.deepEqual(result.observed.conditions.inputModalities, ['图片', '视频', '文件', '文本']);
  }
});

test('BigModel China verifies GLM-5.4 list rates and exports the selected price', async () => {
  const captureAt = '2026-12-03T13:40:00Z';
  const quoteId = 'cn-zhipu-glm-5.4-standard';
  const fixedBaseline = join(directory, 'zhipu-glm-5.4-2026-12-03');
  const fixedCatalog = fixedBaseline + '-catalog.json';
  const rates = { input: 8, output: 28, cache_read: 2 };
  const conditions = {
    context: '1M',
    inputModalities: ['图片', '视频', '文件', '文本'],
  };
  const sha256 = 'd50b6fd5ea615f8d1a819e647d36066576bb01d0ad9a0e08812c5affd16559fa';
  writeFileSync(
    fixedCatalog,
    JSON.stringify({
      ...currentCatalog,
      records: currentCatalog.records.map((record) =>
        record.id === quoteId
          ? {
              ...record,
              cost: rates,
              conditions,
              source: { ...record.source, sha256, checkedAt: '2026-12-03' },
              effectiveAt: undefined,
            }
          : record,
      ),
    }),
  );
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    fixedBaseline,
    'data/cny/unified-policy.json',
    fixedCatalog,
  ]);
  const report = await check('zhipu', undefined, 200, 200, captureAt, { comparison: fixedBaseline });
  const result = resultFor(report, quoteId);
  assert.equal(result?.status, 'unchanged', result?.reason);
  assert.deepEqual(result.observed.sourcePrice, rates);
  assert.equal(result.observed.effectiveAt, undefined);
  assert.deepEqual(result.observed.conditions, conditions);
  assert.equal(result.observed.conditions.cacheStorage, undefined);
  assert.equal(result.observed.conditions.cacheStorageUnit, undefined);

  const quote = currentCatalog.records.find((record) => record.id === quoteId);
  assert.equal(result.evidence.sha256, sha256);
  assert.equal(Object.hasOwn(quote, 'feeDeclarations'), false);
  assert.doesNotMatch(quote.description, /cache storage|temporarily free/i);

  const coverage = JSON.parse(readFileSync(join(fixedBaseline, 'coverage.json')));
  const model = coverage.models.find(
    (row) => row.providerId === 'zhipuai' && row.modelId === 'glm-5.4',
  );
  assert.equal(model?.status, 'selected');
  assert.equal(model.selected, true);
  assert.equal(model.syncable, true);
  const { data } = JSON.parse(readFileSync(join(fixedBaseline, 'api/newapi/ratio_config.json')));
  assert.equal(data.billing_expr['glm-5.4'], 'tier("standard", p * 8 + cr * 2 + c * 28)');
  assert.equal(data.billing_mode['glm-5.4'], 'tiered_expr');

  const charged = resultFor(
    await check(
      'zhipu',
      (body) => Buffer.from(body.toString().replaceAll('限时免费', '¥1')),
      200,
      200,
      captureAt,
      { comparison: fixedBaseline },
    ),
    quoteId,
  );
  assert.equal(charged.status, 'failed');
  assert.match(charged.reason, /Unrecognized BigModel cache-storage condition/);
});

test('Zhipu and Xiaomi fail once cache storage or writes are no longer limited-time free', async () => {
  const zhipu = resultFor(
    await check('zhipu', (body) => Buffer.from(body.toString().replaceAll('限时免费', '¥1'))),
    'cn-zhipu-glm-5.3-flash-standard',
  );
  assert.equal(zhipu.status, 'failed');
  assert.match(zhipu.reason, /Unrecognized BigModel cache-storage condition/);
  const xiaomi = resultFor(
    await check('xiaomi', (body) =>
      Buffer.from(
        body.toString().replace('Cache Write: Limited-time Free', 'Cache Write: ¥1 / M tokens'),
      ),
    ),
  );
  assert.equal(xiaomi.status, 'failed');
  assert.match(xiaomi.reason, /cache-write condition/);
});

test('Ark keeps implicit token tiers and image task charges distinct', async () => {
  const report = await check('volcengine');
  const text = report.results.find(({ quoteId }) =>
    quoteId?.startsWith('volcengine--doubao-seed-2-0-pro-'),
  );
  assert.equal(text.status, 'unchanged', text.reason);
  assert.deepEqual(text.observed.sourcePrice.tiers[1], {
    tier: { size: 128000 },
    input: 9.6,
    output: 48,
    cache_read: 1.92,
  });
  const image = report.results.find(({ quoteId }) =>
    quoteId?.startsWith('volcengine--doubao-seedream-5-0-flash-'),
  );
  assert.equal(image.status, 'unchanged');
  assert.equal(image.observed.sourcePrice[0].charges[0].amount, 0.12);
  assert.equal(image.observed.sourcePrice[0].charges[2].amount, 0);
  assert.equal(
    resultFor(report, 'volcengine:doubao-seedance-2-5-260628:official-reference').coverageStatus,
    'validation-held',
  );
});

test('a supplemented tariff records both responses and fails closed if a required document fails', async () => {
  const { adapter } = await import('../scripts/official-sources/xiaomi-cn.mjs');
  const body = gunzipSync(
    readFileSync(
      new URL('./fixtures/official-check/domestic/xiaomi-2026-11-18.gz', import.meta.url),
    ),
  );
  const cache = 'https://mimo.mi.com/static/docs/cache-test.md';
  const source = {
    ...adapter,
    supplemental: [{ id: 'cache', url: cache }],
    parse({ supplemental, ...primary }) {
      assert.equal(supplemental.get('cache').body.toString(), 'Cache fixtures');
      return adapter.parse(primary);
    },
  };
  async function run(cacheStatus) {
    return checkOfficialPrices({
      baseline,
      attemptedAt,
      adapters: [source],
      getResponse: async ({ id, url }) =>
        id === 'xiaomi-cn'
          ? { body, url, obtainedAt: attemptedAt }
          : { body: 'Cache fixtures', url, obtainedAt: attemptedAt, status: cacheStatus },
    });
  }
  const good = await run(200);
  assert.equal(resultFor(good).status, freeCacheStatus(resultFor(good)), resultFor(good).reason);
  assert.equal(resultFor(good).evidence.supplemental.cache.finalUrl, cache);
  assert.equal(
    good.responses['xiaomi-cn--cache'].sha256,
    '37cd203d7384dcdc707225e0a53ea9c697911efb38f452ac559746308718b05c',
  );
  const bad = await run(503);
  assert.equal(resultFor(bad).status, 'failed');
  assert.match(resultFor(bad).reason, /cache.*HTTP 503/);
  assert.equal(bad.changes.length, 0);
});

test('Step 5 captures official grandfathering and Tencent distinguishes the migrated API key', async () => {
  const step = resultFor(await check('stepfun'), 'cn-stepfun-step-5-preview-standard');
  assert.equal(step?.status, 'unchanged');
  assert.deepEqual(step.observed.sourcePrice, { input: 7, output: 20, cache_read: 0.7 });
  assert.equal(step.observed.conditions.legacyCacheHit.amount, 0.35);
  const tencent = resultFor(await check('tencent'), 'cn-tencent-hy3-preview-standard');
  assert.equal(tencent?.status, 'unchanged', tencent?.reason);
  assert.deepEqual(tencent.observed.sourcePrice, { input: 1, output: 4, cache_read: 0.25 });
  assert.equal(tencent.observed.conditions.billedAsModel, 'hy3');
  assert.equal(tencent.observed.effectiveAt, '2026-08-31T00:00:00+08:00');
});

test('Ark checks Seedance 2.5 online tariffs through 1080p', async () => {
  const report = await check('volcengine');
  const id = 'volcengine--doubao-seedance-2-0-260128--cn-beijing-task-online-original';
  const result = resultFor(report, id);
  assert.equal(result.status, 'unchanged', result.reason);
  assert.deepEqual(
    result.observed.sourcePrice.slice(0, 2).map((tier) => tier.charges[0].amount),
    [16, 26],
  );
  assert.equal(result.observed.conditions.videoInputTokenMinimum, true);
  assert.equal(result.observed.conditions.billingUsage, 'usage.completion_tokens');
  const seedance25 = resultFor(
    report,
    'volcengine--doubao-seedance-2-5-260628--cn-beijing-task-online-original',
  );
  assert.equal(seedance25.status, 'unchanged', seedance25.reason);
  assert.deepEqual(seedance25.observed.conditions.syncableResolutions, ['480p', '720p', '1080p']);
  assert.deepEqual(
    seedance25.observed.sourcePrice.map((tier) => tier.charges[0].amount),
    [70, 42, 70, 42, 77, 46],
  );
});

test('Ark checks Seedance 2.6 and Seedance 2.5 Flash exact resolution tariffs', async () => {
  const report = await check('volcengine', undefined, 200, 200, '2026-12-23T18:00:00Z');
  const cases = [
    [
      'doubao-seedance-2-6-261215',
      '2026-12',
      [
        ['720p-none', 70],
        ['720p-video', 42],
        ['1080p-none', 77],
        ['1080p-video', 46],
        ['4k-none', 31],
        ['4k-video', 19],
      ],
    ],
    [
      'doubao-seedance-2-5-flash-261115',
      '2026-11',
      [
        ['480p-none', 46],
        ['480p-video', 28],
        ['720p-none', 46],
        ['720p-video', 28],
      ],
    ],
    [
      'doubao-seedance-2-6-flash-261215',
      '2026-12',
      [
        ['480p-none', 31],
        ['480p-video', 19],
        ['720p-none', 28],
        ['720p-video', 17],
        ['1080p-none', 25],
        ['1080p-video', 15],
      ],
    ],
  ];
  for (const [modelId, releaseDate, expected] of cases) {
    const quoteId = 'volcengine--' + modelId + '--cn-beijing-task-online-original';
    const result = resultFor(report, quoteId);
    assert.equal(result?.status, 'unchanged', result?.reason);
    assert.deepEqual(
      result.observed.sourcePrice.map(({ name, charges: [{ amount }] }) => [name, amount]),
      expected,
    );
    assert.equal(result.observed.conditions.billingUsage, 'usage.completion_tokens');
    assert.equal(result.observed.conditions.videoInputTokenMinimum, true);
    const addition = JSON.parse(
      readFileSync('data/naoshengyun/model-additions.json', 'utf8'),
    ).locales.en.volcengine[modelId];
    assert.equal(addition.release_date, releaseDate);
    assert.deepEqual(addition.outputDuration, { minSeconds: 4, maxSeconds: 30 });
    assert.deepEqual(
      result.observed.conditions.syncableResolutions,
      modelId === 'doubao-seedance-2-6-261215' ? ['720p', '1080p', '4k'] : modelId === 'doubao-seedance-2-6-flash-261215' ? ['480p', '720p', '1080p'] : ['480p', '720p'],
    );
  }
});

test('Bailian Beijing tiers use compatible-mode original CNY and distinguish cache modes', async () => {
  const report = await check('alibaba', undefined, 200, 200, attemptedAt, {
    comparison: historicalReferenceBaseline,
  });
  const implicit = resultFor(
    report,
    'dashscope--qwen3.7-plus--cn-beijing-online-original-implicit',
  );
  const explicit = resultFor(report, bailianExplicitReference);
  assert.equal(implicit.status, 'unchanged', implicit.reason);
  assert.equal(explicit.status, 'changed', explicit.reason);
  assert.equal(implicit.observed.sourcePrice.input, 2);
  assert.equal(implicit.observed.sourcePrice.tiers[0].cache_read, 1.2);
  assert.equal(explicit.observed.sourcePrice.tiers[0].cache_write, 7.5);
  assert.equal(explicit.observed.conditions.cacheWriteTtlSeconds, 300);
  assert.equal(
    explicit.evidence.supplemental.cache.finalUrl,
    'https://help.aliyun.com/zh/model-studio/context-cache',
  );
});

test('DeepSeek weekly exception preserves official holiday evidence without inventing an official change', async () => {
  const deepseek = await check('deepseek');
  const flash = resultFor(deepseek, 'upstream:deepseek:deepseek-v4-flash-vision-exp:CNY');
  assert.equal(flash.status, 'unchanged');
  assert.equal(
    flash.reason,
    'user-approved-weekday-schedule-ignores-chinese-legal-holidays-and-adjusted-workdays',
  );
  assert.equal(flash.observed.conditions.billedAsModel, 'deepseek-flash');
  assert.equal(flash.observed.conditions.chineseLegalHolidays, 'off_peak');
  assert.equal(flash.observed.conditions.scheduleApplicability, undefined);
  assert.equal(flash.observed.sourcePrice.schedule.windows[0].input, 2);
  assert.equal(
    deepseek.changes.some(({ id }) => id === flash.id),
    false,
  );

  const step = await check('stepfun');
  const asr = resultFor(step, 'upstream:stepfun:stepaudio-2.5-asr:unknown');
  assert.equal(asr.status, 'future-effective');
  assert.deepEqual(asr.observed.sourcePrice, { amount: 0.45 });
  assert.equal(asr.observed.conditions.beforeEffectiveRate.amount, 0.15);
  assert.equal(asr.observed.effectiveAt, '2026-11-23T12:00:00+08:00');
  assert.equal(step.changes.find(({ id }) => id === asr.id)?.candidate, undefined);
});

test('a real DeepSeek rate change is reported independently of the approved holiday deviation', async () => {
  const report = await check('deepseek', (body) =>
    Buffer.from(
      body
        .toString()
        .replace(
          '<td>高峰时段</td><td>2元</td><td>9.0元</td>',
          '<td>高峰时段</td><td>2.5元</td><td>9.0元</td>',
        ),
    ),
  );
  for (const modelId of ['deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp']) {
    const result = resultFor(report, `upstream:deepseek:${modelId}:CNY`);
    assert.equal(result.status, 'changed');
    assert.equal(result.observed.sourcePrice.schedule.windows[0].input, 2.5);
    assert.equal(result.observed.conditions.chineseLegalHolidays, 'off_peak');
    assert.equal(result.observed.conditions.scheduleApplicability, undefined);
    assert.equal(result.difference.chargingConditions, undefined);
    assert.equal(
      report.changes.find((change) => change.id === result.id)?.candidate.record.cost.schedule
        .windows[0].input,
      2.5,
    );
  }
  assert.equal(resultFor(report, 'upstream:deepseek:deepseek-v4-pro:CNY').status, 'unchanged');
});

test('a missing StepFun model row leaves other verified tariffs and ASR available', async () => {
  const report = await check('stepfun', (body) =>
    Buffer.from(body.toString().replace('| `step-3.7-flash` | 1.35 | 0.27 | 8.1 |', '')),
  );
  const missing = resultFor(report, 'upstream:stepfun:step-3.7-flash:CNY');
  assert.equal(missing.status, 'failed');
  assert.match(missing.reason, /step-3\.7-flash missing or ambiguous/);
  const unchanged = resultFor(report, 'upstream:stepfun:step-3.5-flash:CNY');
  assert.equal(unchanged.status, 'unchanged');
  assert.equal(unchanged.latestSuccessfulAt, attemptedAt);
  const asr = resultFor(report, 'upstream:stepfun:stepaudio-2.5-asr:unknown');
  assert.equal(asr.status, 'future-effective');
});

test('StepFun verifies text tariffs when the ASR documentation is unavailable', async () => {
  const report = await check('stepfun', (body) => body, 200, 503);
  const asr = resultFor(report, 'upstream:stepfun:stepaudio-2.5-asr:unknown');
  assert.equal(asr.status, 'failed');
  assert.match(asr.reason, /Supplemental official source audio HTTP 503/);
  const text = resultFor(report, 'upstream:stepfun:step-3.5-flash:CNY');
  assert.equal(text.status, 'unchanged', text.reason);
  assert.equal(text.latestSuccessfulAt, attemptedAt);
});

test('StepFun verifies ASR when the CNY token table is missing', async () => {
  const report = await check('stepfun', (body) =>
    Buffer.from(body.toString().replace(/^## 文本与多模态模型[^]*?(?=^## 语音模型)/m, '')),
  );
  const text = resultFor(report, 'upstream:stepfun:step-3.5-flash:CNY');
  assert.equal(text.status, 'failed');
  assert.match(text.reason, /Missing StepFun CNY token table/);
  const asr = resultFor(report, 'upstream:stepfun:stepaudio-2.5-asr:unknown');
  assert.equal(asr.status, 'future-effective', asr.reason);
  assert.equal(asr.latestSuccessfulAt, attemptedAt);
  assert.equal(asr.evidence.supplemental.audio.status, 200);
});

test('MiniMax uses the current public standard M3 bands and confirms the M3.1 prompt-cache meter', async () => {
  const report = await check('minimax');
  const m3 = resultFor(report, 'cn-minimax-MiniMax-M3-standard');
  // "永久五折 ~~4.20~~ 2.10": the struck-through amount is the undiscounted list price.
  assert.equal(m3?.status, listedStatus(m3), m3?.reason);
  assert.equal(m3.observed.sourcePrice.input, 4.2);
  assert.equal(m3.observed.sourcePrice.tiers[0].tier.size, 512000);
  assert.equal(m3.observed.sourcePrice.tiers[0].output, 33.6);
  const flash = resultFor(report, 'cn-minimax-MiniMax-M3.1-Flash-standard');
  assert.equal(flash?.status, 'unchanged', flash?.reason);
  assert.deepEqual(flash.observed.sourcePrice, { input: 1, output: 4, cache_read: 0.1 });
  assert.equal(flash.observed.conditions.cacheMinimumInputTokens, 512);
});

test('MiniMax China keeps the list price across promotion wording and reads an unlabeled tariff as the list price', async () => {
  const id = 'cn-minimax-MiniMax-M3-standard';
  const read = async (mutate) =>
    resultFor(await check('minimax', (body) => Buffer.from(mutate(body.toString()))), id);
  const deadline = await read((page) => page.replaceAll(' 永久五折', ' 优惠至 2026-12-07'));
  assert.equal(deadline.observed.sourcePrice.cache_read, 0.84);
  assert.equal(deadline.observed.sourcePrice.tiers[0].cache_read, 1.68);
  // Without a struck-through amount, the only published figure is the list price.
  const unlabeled = await read((page) =>
    page.replaceAll(' 永久五折', '').replace(/~~[^~]+~~ +/g, ''),
  );
  assert.equal(unlabeled.status, listedStatus(unlabeled), unlabeled.reason);
  assert.equal(unlabeled.observed.sourcePrice.cache_read, 0.42);
  assert.equal(unlabeled.observed.sourcePrice.tiers[0].cache_read, 0.84);
});

test('MiniMax China rejects unrecognized request conditions and formal future prices', async () => {
  const id = 'cn-minimax-MiniMax-M3-standard';
  const cases = [
    ['≤ 512k 输入 tokens 永久五折', '≤ 512k 输入 tokens 仅限批量请求', '仅限批量请求'],
    [
      '> 512k 输入 tokens\\* 永久五折',
      '> 512k 输入 tokens\\* 正式报价自 2026-12-01 00:00 UTC+8 起生效',
      '正式报价自 2026-12-01',
    ],
    ['≤ 512k 输入 tokens 永久五折', '≤ 512k 输入 tokens 永久五折 仅限批量请求', '仅限批量请求'],
  ];
  for (const [original, replacement, reason] of cases) {
    const report = await check('minimax', (body) => {
      const page = body.toString();
      assert.ok(page.includes(original));
      return Buffer.from(page.replace(original, replacement));
    });
    const result = resultFor(report, id);
    assert.equal(result.status, 'failed', result.reason);
    assert.ok(result.reason.includes(reason), result.reason);
    assert.equal(result.observed, undefined);
    assert.ok(!report.changes.some((change) => change.id === id));
    assert.equal(resultFor(report, 'cn-minimax-MiniMax-H3-video').status, 'unchanged');
  }
});

test('a missing LongCat list price cannot fall back to the discounted amount', async () => {
  const result = resultFor(
    await check('longcat', (body) => Buffer.from(body.toString().replace('¥0.10</td>', '—</td>'))),
    'cn-longcat-LongCat-2.0-standard',
  );
  assert.equal(result.status, 'failed', result.reason);
  assert.equal(result.observed, undefined);
});

test('missing official structure and HTTP errors fail through the daily checker', async () => {
  const examples = {
    alibaba: 'dashscope--qwen3.7-plus--cn-beijing-online-original-implicit',
    bailing: 'cn-bailing-Ling-3.1-flash-standard',
    deepseek: 'upstream:deepseek:deepseek-v4-pro:CNY',
    longcat: 'cn-longcat-LongCat-2.0-standard',
    minimax: 'cn-minimax-MiniMax-M3.1-Flash-standard',
    stepfun: 'cn-stepfun-step-5-preview-standard',
    tencent: 'cn-tencent-hy4-standard',
    volcengine: 'volcengine--doubao-seedream-5-0-flash-260915--cn-beijing-task-online-original',
    xiaomi: xiaomiId,
    zhipu: 'cn-zhipu-glm-5.3-flash-standard',
  };
  for (const [family, quoteId] of Object.entries(examples)) {
    const absent = await check(family, () => Buffer.from('<html>no tariff here</html>'));
    assert.equal(resultFor(absent, quoteId).status, 'failed', family);
    assert.equal(
      absent.changes.some(({ id }) => id === quoteId),
      false,
      family,
    );
    const failed = await check(family, (body) => body, 503);
    assert.equal(resultFor(failed, quoteId).reason, 'Official source HTTP 503', family);
  }
});

test('a malformed Xiaomi field rejects the tariff, while an exact change builds a CNY candidate', async () => {
  const mutate = (replacement) => (body) =>
    Buffer.from(body.toString().replace('¥0.025</span>', replacement + '</span>'));
  const given = await check('xiaomi', mutate('—'));
  assert.equal(resultFor(given).status, 'failed');
  assert.equal(resultFor(given).latestSuccessfulAt, null);
  const updated = await check('xiaomi', mutate('¥0.026'));
  const change = updated.changes.find(({ id }) => id === xiaomiId);
  assert.equal(change.difference.amounts.before.cache_read, 0.025);
  assert.equal(change.difference.amounts.after.cache_read, 0.026);
  assert.equal(change.observed.cnyCost.cache_read, 0.026);
  const { writeFileSync } = await import('node:fs');
  const rawCatalog = JSON.parse(readFileSync('data/cny/official-catalog.json'));
  rawCatalog.records = rawCatalog.records.map((record) =>
    record.id === xiaomiId ? change.candidate.record : record,
  );
  const catalogPath = join(directory, 'updated-catalog.json');
  writeFileSync(catalogPath, JSON.stringify(rawCatalog));
  const out = join(directory, 'updated-candidate');
  const { upstreamDirectory } = JSON.parse(readFileSync(join(baseline, 'policy.json')));
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    out,
    'data/cny/unified-policy.json',
    catalogPath,
    'data/cny/proposed-selection.json',
    upstreamDirectory,
    baseline,
  ]);
  const { data } = JSON.parse(readFileSync(join(out, 'api/newapi/ratio_config.json')));
  assert.equal(data.billing_expr['mimo-v2.6-pro'], 'tier("standard", p * 3 + cr * 0.026 + c * 6)');
  const before = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json'))).data;
  assert.equal(
    data.billing_expr['doubao-seedance-2-5-260628'],
    before.billing_expr['doubao-seedance-2-5-260628'],
  );
});

test('the exact DeepSeek exception enters sync while preserving official CNY and holiday evidence', async () => {
  const read = (name) => JSON.parse(readFileSync(join(baseline, name)));
  const { data } = read('api/newapi/ratio_config.json');
  const { models } = read('coverage.json');
  const keys = [
    'deepseek-flash',
    'deepseek-v4-flash',
    'deepseek-v4-flash-vision-exp',
    'deepseek-v4-pro',
  ];
  for (const officialModelId of keys) {
    const modelId = officialModelId === 'deepseek-flash' ? 'deepseek-v4.1-flash' : officialModelId;
    const model = models.find((row) => row.providerId === 'deepseek' && row.modelId === modelId);
    assert.ok(data.billing_expr[modelId], modelId);
    assert.equal(model.status, 'selected');
    assert.equal(model.upstreamPrice.selected, true);
    assert.equal(model.upstreamPrice.syncable, true);
    assert.equal(model.upstreamPrice.sourceCurrency, 'CNY');
    assert.equal(model.upstreamPrice.conditions.chineseLegalHolidays, 'off_peak');
    assert.equal(
      model.upstreamPrice.conditions.scheduleApplicability,
      'weekdays-ignore-chinese-legal-holidays-and-adjusted-workdays',
    );
    assert.equal(
      model.upstreamPrice.source.url,
      'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/',
    );
    assert.match(model.upstreamPrice.source.sha256, /^[0-9a-f]{64}$/);
  }
});

test('BigModel publishes exact current and maintained legacy bands, including a free official price', async () => {
  const report = await check('zhipu');
  const tiered = resultFor(report, 'cn-zhipu-glm-5.1-standard');
  assert.equal(tiered?.status, freeCacheStatus(tiered), tiered?.reason);
  assert.deepEqual(tiered.observed.sourcePrice.tiers, [
    { tier: { size: 31999 }, input: 8, output: 28, cache_read: 2 },
  ]);
  const free = resultFor(report, 'cn-zhipu-glm-4.6v-flash-standard');
  assert.equal(free?.status, freeCacheStatus(free), free?.reason);
  assert.deepEqual(free.observed.sourcePrice, { input: 0, output: 0, cache_read: 0 });
  assert.equal(free.observed.conditions.tokenTariff, 'official-free');
});

test('BigModel cross-conditions select the short-output rate before the native input tiers', async () => {
  const report = await check('zhipu');
  const result = resultFor(report, 'cn-zhipu-glm-4.7-standard');
  assert.equal(result?.status, freeCacheStatus(result), result?.reason);
  assert.equal(result.observed.sourcePrice.short_output.output, 8);
  assert.equal(result.observed.sourcePrice.output, 14);
  const { data } = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.match(
    data.billing_expr['glm-4.7'],
    /^len <= 31999 && c <= 199 \? tier\("short_output", p \* 2 \+ cr \* 0.4 \+ c \* 8\) : len <= 31999/,
  );
  assert.match(data.billing_expr['glm-4.5-air'], /^len <= 31999 && c <= 199/);
});

test('MiniMax H3 China charges video duration and only images above its free quota', async () => {
  const report = await check('minimax');
  const h3 = resultFor(report, 'cn-minimax-MiniMax-H3-video');
  assert.equal(h3?.status, 'unchanged', h3?.reason);
  assert.equal(h3.identity.endpoint, 'https://api.minimax.cn/v2/video_generation');
  assert.deepEqual(
    h3.observed.sourcePrice[0].charges.map(({ amount }) => amount),
    [0.8, 0.8, 0.2],
  );
  assert.equal(h3.observed.sourcePrice[0].charges[2].freeQuantity, 5);
  const { data } = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.match(data.billing_expr['MiniMax-H3'], /u\("input_images"\) > 5/);
  assert.equal(data.billing_expr['MiniMax-H3-Max'], undefined);
});

test('Bailian parses Beijing single, tiered and explicit-cache tariffs without using international rows', async () => {
  const report = await check('alibaba');
  const one = resultFor(report, 'dashscope--qwen-long--cn-beijing-online-original-token');
  assert.equal(one?.status, 'unchanged', one?.reason);
  assert.deepEqual(one.observed.sourcePrice, { input: 0.5, output: 2 });
  const tiered = resultFor(
    report,
    'dashscope--qwen3-coder-flash--cn-beijing-online-original-implicit',
  );
  assert.equal(tiered?.status, 'unchanged', tiered?.reason);
  assert.equal(tiered.observed.sourcePrice.tiers[2].output, 25);
  assert.equal(tiered.observed.sourcePrice.tiers[2].cache_read, 1);
  const explicit = resultFor(
    report,
    'dashscope--qwen3.6-plus--cn-beijing-online-original-explicit',
  );
  assert.equal(explicit?.status, 'unchanged', explicit?.reason);
  assert.equal(explicit.observed.sourcePrice.tiers[0].cache_write, 10);
  const { data } = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.equal(data.billing_expr['qwen-long'], 'tier("standard", p * 0.5 + c * 2)');
});

test('Bailian Qwen Plus keeps both price modes and native request selection', async () => {
  const report = await check('alibaba');
  const plus = resultFor(report, 'dashscope--qwen-plus--cn-beijing-online-original-implicit');
  assert.equal(plus?.status, 'unchanged', plus?.reason);
  assert.equal(plus.observed.sourcePrice.output, 2);
  assert.equal(plus.observed.sourcePrice.reasoning, 8);
  const { data } = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.match(data.billing_expr['qwen-plus'], /^param\("enable_thinking"\) == true/);
});

test('Bailian distinguishes unified multimodal tokens from non-uniform output and ASR seconds', async () => {
  const report = await check('alibaba');
  const omni = resultFor(
    report,
    'dashscope--qwen3.8-omni-flash--cn-beijing-online-original-implicit',
  );
  assert.equal(omni?.status, 'unchanged', omni?.reason);
  assert.deepEqual(omni.observed.sourcePrice, { input: 0.8, cache_read: 0.1, output: 2.7 });
  const oldOmni = resultFor(report, 'upstream:alibaba-cn:qwen3-omni-flash:USD');
  assert.equal(oldOmni?.status, 'unsupported', oldOmni?.reason);
  assert.equal(oldOmni.observed.sourcePrice.multimodal.output, 12.7);
  const asr = resultFor(report, 'upstream:alibaba-cn:qwen3-asr-flash:unknown');
  assert.equal(asr?.status, 'unsupported', asr?.reason);
  assert.equal(asr.observed.sourcePrice.amount, 0.00022);
});

test('Bailian Character preserves the native session-cache rate and header condition', async () => {
  const result = resultFor(
    await check('alibaba'),
    'dashscope--qwen-plus-character--cn-beijing-online-original-implicit',
  );
  assert.equal(result?.status, 'unchanged', result?.reason);
  assert.deepEqual(result.observed.sourcePrice, { input: 0.8, output: 2, cache_read: 0.16 });
  assert.equal(result.observed.conditions.sessionCacheRequestHeader, 'x-dashscope-aca-session');
});

test('Ark model IDs bind evolving text, character tariffs and the published Seedream alias', async () => {
  const report = await check('volcengine', undefined, 200, 200, '2026-11-19T11:30:38Z');
  const evolving = resultFor(
    report,
    'volcengine--doubao-seed-evolving--cn-beijing-online-regular-implicit-original',
  );
  assert.equal(evolving.status, 'unchanged', evolving.reason);
  assert.equal(evolving.observed.sourcePrice.input, 6);
  const character = resultFor(
    report,
    'volcengine--doubao-seed-character-260628--cn-beijing-online-regular-implicit-original',
  );
  assert.equal(character.status, 'unchanged', character.reason);
  assert.equal(character.observed.sourcePrice.tiers[0].output, 6);
  assert.equal(character.observed.sourcePrice.tiers[0].cache_read, 0.16);
  assert.equal(
    character.observed.conditions.separateExplicitCacheStorage.unit,
    'per_million_token_hours',
  );
  const { billing_expr } = JSON.parse(
    readFileSync(join(baseline, 'api/newapi/ratio_config.json')),
  ).data;
  assert.match(billing_expr['doubao-seed-character-260628'], /p \* 1\.2 \+ cr \* 0\.16 \+ c \* 6/);
  const image = resultFor(
    report,
    'volcengine--doubao-seedream-5-0-260128--cn-beijing-task-online-original',
  );
  assert.equal(image.status, 'unchanged', image.reason);
  assert.equal(image.observed.sourcePrice[0].charges[0].amount, 0.22);
  assert.equal(image.observed.conditions.publicPriceName, 'doubao-seedream-5-0-lite');
});

test('Ark uses the real model list on the client-rendered response', async () => {
  const report = await check('volcengine', undefined, 200, 200, '2026-11-19T12:13:00Z', {
    sourceFixtures: { 'volcengine-cn--model-list': 'volcengine-models-reader-2026-11-19' },
  });
  const ark = report.results.filter(
    ({ sourceId, selected }) => sourceId === 'volcengine-cn' && selected,
  );
  assert.ok(ark.some(({ nativeKey }) => nativeKey === 'doubao-seedream-5-0-260128'));
  const newerModels = new Set(['doubao-seedance-2-6-261215', 'doubao-seedance-2-6-flash-261215', 'doubao-seedance-2-5-flash-261115']);
  for (const row of ark.filter(({ id }) => ![...newerModels].some((modelId) => id.includes(modelId))))
    assert.equal(row.status, 'unchanged', row.id + ': ' + row.reason);
  const seedance26 = ark.find(({ id }) => id.includes('doubao-seedance-2-6-261215'));
  assert.equal(seedance26.status, 'failed');
  assert.match(seedance26.reason, /Missing Ark exact model ID in model list/);
  const seedance26Flash = ark.find(({ id }) => id.includes('doubao-seedance-2-6-flash-261215'));
  assert.equal(seedance26Flash.status, 'failed');
  assert.match(seedance26Flash.reason, /Missing Ark exact model ID in model list/);
  const seedance25Flash = ark.find(({ id }) => id.includes('doubao-seedance-2-5-flash-261115'));
  assert.equal(seedance25Flash.status, 'unchanged', seedance25Flash.reason);
});

test('Ark audio-cache amounts remain readable without exporting the incomplete old token expression', async () => {
  const report = await check('volcengine');
  const audio = resultFor(report, 'upstream:volcengine:doubao-seed-2-0-lite-260428:CNY');
  assert.equal(audio?.status, 'unsupported', audio?.reason);
  assert.deepEqual(audio.observed.sourcePrice.audio, { input: 9, cache_read: 1.8 });
  const { data } = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.equal(data.billing_expr['doubao-seed-2-0-lite-260428'], undefined);
  assert.equal(data.billing_expr['doubao-seed-2-0-mini-260428'], undefined);
});

test('Ark official Markdown and rendered HTML produce the same selected rates', async () => {
  const markdown = gunzipSync(
    readFileSync(
      new URL(
        './fixtures/official-check/domestic/volcengine-markdown-2026-11-18.gz',
        import.meta.url,
      ),
    ),
  );
  const json = (report) =>
    report.results
      .filter((result) => result.sourceId === 'volcengine-cn')
      .map(({ id, status, observed }) => ({ id, status, observed }));
  assert.deepEqual(
    json(await check('volcengine', () => markdown)),
    json(await check('volcengine')),
  );
});

test('Kimi China Batch reads four independent, unselected official references', async () => {
  const report = await check('kimi-batch', undefined, 200, 200, attemptedAt, {
    comparison: historicalReferenceBaseline,
  });
  const rows = report.results.filter((row) => row.sourceId === 'kimi-batch-cn');
  assert.equal(rows.length, 4);
  const pro = resultFor(report, kimiProBatchReference);
  assert.equal(pro?.status, 'changed', pro?.reason);
  assert.equal(pro.selected, false);
  assert.equal(
    pro.evidence.sha256,
    '91e1ad367a7e4d5ee19026c9347a772b412fec406db3a56ce314b3fd7ab94f9f',
  );
  assert.deepEqual(pro.observed.sourcePrice, {
    input: 7.8,
    output: 40.8,
    cache_read: 0.78,
    cache_write: 7.8,
    cache_write_1h: 15.6,
  });
  assert.equal(pro.observed.conditions.standardPricePercent, 60);
  assert.equal(pro.observed.conditions.cacheHit, 'best-effort');
  const k2 = resultFor(report, 'cn-moonshot-kimi-k2.7-code-batch');
  assert.deepEqual(k2.observed.sourcePrice, { input: 3.9, output: 16.2, cache_read: 0.78 });
  assert.equal(Object.hasOwn(k2.observed.sourcePrice, 'cache_write'), false);
  const k26 = resultFor(report, 'cn-moonshot-kimi-k2.6-batch');
  assert.equal(k26?.status, 'unchanged', k26?.reason);
  assert.equal(k26.selected, false);
  assert.deepEqual(k26.observed.sourcePrice, { input: 3.9, output: 16.2, cache_read: 0.66 });
  assert.deepEqual(k26.observed.conditions, {
    service: 'async-batch',
    standardPricePercent: 60,
    cacheHit: 'best-effort',
  });
  const realtime = resultFor(report, 'upstream:moonshotai-cn:kimi-k2.6:CNY');
  assert.equal(realtime.selected, true);
  assert.ok(
    report.changes.filter(({ id }) => id.endsWith('-batch')).every(({ selected }) => !selected),
  );
  const config = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.equal(
    config.data.billing_expr['kimi-k2.6'],
    'tier("standard", p * 6.5 + cr * 1.1 + c * 27)',
  );
  assert.equal(
    config.data.billing_expr['kimi-k3.1-pro'],
    'tier("standard", p * 13 + cr * 1.3 + cc * 13 + cc1h * 26 + c * 68)',
  );
});

test('Kimi China Batch detects a K2.6 change for review without selecting it', async () => {
  const fixture = gunzipSync(
    readFileSync(
      new URL('./fixtures/official-check/domestic/kimi-batch-2026-11-19.gz', import.meta.url),
    ),
  );
  const id = 'cn-moonshot-kimi-k2.6-batch';
  const verified = resultFor(await check('kimi-batch', () => fixture), id);
  assert.equal(verified.status, 'unchanged');
  assert.equal(
    verified.evidence.sha256,
    '05b212e197f3b9cf0bf12999efa656486d74707e2dd30825d2ff405e89bf28c6',
  );

  const report = await check('kimi-batch', () =>
    Buffer.from(fixture.toString().replace('`¥0.66 / MTok`', '`¥0.67 / MTok`')),
  );
  const change = report.changes.find((row) => row.id === id);
  assert.equal(change?.status, 'changed');
  assert.equal(change.selected, false);
  assert.equal(change.difference.amounts.before.cache_read, 0.66);
  assert.equal(change.difference.amounts.after.cache_read, 0.67);
});

test('Kimi China Batch rejects missing amount fields and an unexpected table heading', async () => {
  const id = 'cn-moonshot-kimi-k3.1-pro-batch';
  const missing = await check('kimi-batch', (body) =>
    Buffer.from(body.toString().replace('`¥15.60 / MTok`', '`—`')),
  );
  assert.match(resultFor(missing, id).reason, /Invalid Kimi Batch CNY amount/);
  const translated = await check('kimi-batch', (body) =>
    Buffer.from(
      body.toString().replace('children:`缓存写入（5min）`', 'children:`Kimi Cache Write`'),
    ),
  );
  assert.equal(resultFor(translated, id).status, 'failed');
  assert.match(resultFor(translated, id).reason, /Unexpected Kimi Batch tariff headers/);
});

test('MiniMax M2 launch evidence preserves exact original CNY without inventing cache rates', async () => {
  const id = 'upstream:minimax-cn:MiniMax-M2:CNY';
  const historicalBaseline = join(directory, 'minimax-m2-baseline');
  const policyPath = join(directory, 'minimax-m2-policy.json');
  const policy = JSON.parse(readFileSync('data/cny/unified-policy.json'));
  policy.notOfferedModels = policy.notOfferedModels.filter((model) => model !== 'MiniMax-M2');
  writeFileSync(policyPath, JSON.stringify(policy));
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', historicalBaseline, policyPath]);
  const fixture = gunzipSync(
    readFileSync(
      new URL(
        './fixtures/official-check/domestic/minimax-m2-launch-2026-11-19.gz',
        import.meta.url,
      ),
    ),
  );
  const run = (body) =>
    checkOfficialPrices({
      baseline: historicalBaseline,
      attemptedAt,
      getResponse: async ({ id, url }) => {
        if (id !== 'minimax-m2-cn-launch') throw Error('Outside MiniMax launch fixture scope');
        return { url, body, obtainedAt: attemptedAt };
      },
    });
  const report = await run(fixture);
  const price = resultFor(report, id);
  assert.equal(price.status, 'unsupported', price.reason);
  assert.equal(price.selected, true);
  assert.deepEqual(price.observed.sourcePrice, { input: 2.1, output: 8.4 });
  assert.deepEqual(price.observed.cnyCost, price.observed.sourcePrice);
  assert.equal(price.observed.conditions.cacheRatesUnverified, true);
  assert.ok(!report.changes.some((row) => row.id === id));
  const edited = await run(Buffer.from(fixture.toString().replaceAll('¥2.1 RMB', '$2.1 USD')));
  assert.equal(resultFor(edited, id).status, 'failed');
});

test('MiniMax-M4 China official tariff parses independently, rejects malformed/new charges, and isolates M3/M3.1 failures', async () => {
  const m4Id = 'cn-minimax-MiniMax-M4-standard';
  const m3Id = 'cn-minimax-MiniMax-M3-standard';
  const flashId = 'cn-minimax-MiniMax-M3.1-Flash-standard';
  const overview20261204 = gunzipSync(
    readFileSync(
      new URL('./fixtures/official-check/domestic/minimax-2026-12-04.gz', import.meta.url),
    ),
  );
  const cache20261204 = gunzipSync(
    readFileSync(
      new URL('./fixtures/official-check/domestic/minimax-cache-2026-12-04.gz', import.meta.url),
    ),
  );
  assert.equal(
    createHash('sha256').update(overview20261204).digest('hex'),
    '0ec492d2b3a12ce78c4b2045fbe19449df00216bbe577b977300b95058be4b3a',
  );
  assert.equal(
    createHash('sha256').update(cache20261204).digest('hex'),
    'd40528c738e13f123e5589bd140b0de0957581fbeca2a26dffda3ae47b91cbd0',
  );
  const video20261118 = gunzipSync(
    readFileSync(
      new URL('./fixtures/official-check/domestic/minimax-video-2026-11-18.gz', import.meta.url),
    ),
  );
  const runM4 = (overviewBuf = overview20261204, cacheBuf = cache20261204) =>
    checkOfficialPrices({
      baseline,
      attemptedAt: '2026-12-04T08:00:00Z',
      getResponse: async ({ id, url }) => {
        if (id === 'minimax-cn') return { url, body: overviewBuf, obtainedAt: '2026-12-04T08:00:00Z' };
        if (id === 'minimax-cn--cache') return { url, body: cacheBuf, obtainedAt: '2026-12-04T08:00:00Z' };
        if (id === 'minimax-cn--video') return { url, body: video20261118, obtainedAt: '2026-12-04T08:00:00Z' };
        throw Error('Response outside MiniMax-M4 fixture scope: ' + id);
      },
    });

  // 1. Normal 2026-12-04 official price: unchanged, exact CNY 5/20/0.3, cachePrefixMatch only (no inherited M3 512 threshold).
  const normal = await runM4();
  const m4 = resultFor(normal, m4Id);
  assert.equal(m4.status, 'unchanged', m4.reason);
  assert.equal(m4.selected, true);
  assert.equal(m4.observed.identity.endpoint, 'https://api.minimax.cn/anthropic/v1');
  assert.deepEqual(m4.observed.sourcePrice, { input: 5, output: 20, cache_read: 0.3 });
  assert.deepEqual(m4.observed.cnyCost, { input: 5, output: 20, cache_read: 0.3, currency: 'CNY' });
  assert.equal(m4.observed.sourceUnit, 'per_million_tokens');
  assert.deepEqual(m4.observed.conditions, { cachePrefixMatch: true });
  assert.equal(m4.observed.conditions.cacheMinimumInputTokens, undefined);
  // M3/M3.1 legacy cache-doc mismatch on 2026-12-04 does NOT block M4.
  assert.equal(resultFor(normal, m3Id).status, 'failed');
  assert.equal(resultFor(normal, flashId).status, 'failed');

  // 2. M3/M3.1 section removal does NOT block M4.
  const withoutM3 = Buffer.from(
    overview20261204
      .toString('utf8')
      .replace(/> \[accordion\] 历史模型[\s\S]*?(?=## 视频)/, '')
      .replace('| **MiniMax-M3.1-Flash** | 1.00 | 4.00 | 0.10 |\n', ''),
  );
  assert.equal(resultFor(await runM4(withoutM3), m4Id).status, 'unchanged');

  // 3. Reverse isolation: on 2026-11-18 fixture (no M4 row), M4 fails without blocking M3 or M3.1-Flash.
  const legacy = await check('minimax');
  assert.equal(resultFor(legacy, m4Id).status, 'failed');
  assert.equal(resultFor(legacy, flashId).status, 'unchanged');
  assert.equal(resultFor(legacy, m3Id).status, listedStatus(resultFor(legacy, m3Id)));

  // 4. Malformed responses (missing row, non-numeric rate, struck-through discount) fail closed for M4.
  const overviewText = overview20261204.toString('utf8');
  const currentHeader =
    '| **模型** | **输入价格**  元/百万 tokens | **输出价格**  元/百万 tokens | **缓存读取**  元/百万 tokens |';
  for (const unit of ['美元/百万 tokens', '元/千 tokens']) {
    const edited = overviewText.replace(currentHeader, currentHeader.replaceAll('元/百万 tokens', unit));
    assert.notEqual(edited, overviewText);
    assert.ok(edited.includes(`> > ${currentHeader}`), 'historical M3 header remains intact');
    const report = await runM4(Buffer.from(edited));
    assert.equal(resultFor(report, m4Id).status, 'failed', unit);
    assert.ok(!report.changes.some((row) => row.id === m4Id), unit);
  }
  const m4Row = '| **MiniMax-M4** | 5.00 | 20.00 | 0.30 |';
  const separator = '| :- | :-: | :-: | :-: |';
  const flashRow = '| **MiniMax-M3.1-Flash** | 1.00 | 4.00 | 0.10 |';
  const tableTail = `${flashRow}\n\n> [!NOTE]`;
  assert.ok(overviewText.includes(tableTail));
  for (const [from, to] of [
    [currentHeader, currentHeader.replace(' | **缓存读取**', ' | **缓存写入** 元/百万 tokens | **缓存读取**')],
    [separator, '| :- | :-: | :-: |'],
    [m4Row, `\n${m4Row}`],
    [m4Row, `${m4Row}\n> ${m4Row}`],
    [m4Row, `${m4Row}\n> | \`MiniMax-M4\` | 5.00 | 20.00 | 0.30 |`],
    [currentHeader, `以下价格仅为限时促销价，原价未公布。\n\n${currentHeader}`],
    [currentHeader, `### 优先服务专属价格（不适用于标准服务）\n\n${currentHeader}`],
    [tableTail, `${flashRow}\n\n**MiniMax-M4 缓存写入另按 1 元/百万 tokens 计费。**\n\n> [!NOTE]`],
    [tableTail, `${flashRow}\n| 注：以上型号的缓存写入另按 1 元/百万 tokens 计费。 | | | |\n\n> [!NOTE]`],
    [tableTail, `${flashRow}\n\`\`\`\n\n> [!NOTE]`],
  ]) {
    const edited = overviewText.replace(from, to);
    assert.notEqual(edited, overviewText);
    assert.equal(resultFor(await runM4(Buffer.from(edited)), m4Id).status, 'failed', to);
  }
  const fenced = overviewText
    .replace(currentHeader, `\`\`\`markdown\n${currentHeader}`)
    .replace(tableTail, `${flashRow}\n\`\`\`\n\n> [!NOTE]`);
  assert.notEqual(fenced, overviewText);
  assert.equal(resultFor(await runM4(Buffer.from(fenced)), m4Id).status, 'failed');
  const badFlashPrice = overviewText.replace(flashRow, flashRow.replace('1.00', 'TBD'));
  assert.notEqual(badFlashPrice, overviewText);
  assert.equal(resultFor(await runM4(Buffer.from(badFlashPrice)), m4Id).status, 'unchanged');
  const missingRow = Buffer.from(overviewText.replace('| **MiniMax-M4** | 5.00 | 20.00 | 0.30 |\n', ''));
  assert.equal(resultFor(await runM4(missingRow), m4Id).status, 'failed');
  const badNumber = Buffer.from(overviewText.replace('| **MiniMax-M4** | 5.00 | 20.00 | 0.30 |', '| **MiniMax-M4** | TBD | 20.00 | 0.30 |'));
  assert.equal(resultFor(await runM4(badNumber), m4Id).status, 'failed');
  const discounted = Buffer.from(overviewText.replace('| **MiniMax-M4** | 5.00 | 20.00 | 0.30 |', '| **MiniMax-M4** | ~~5.00~~ 2.50 | 20.00 | 0.30 |'));
  assert.equal(resultFor(await runM4(discounted), m4Id).status, 'failed');

  // 5. New charge (extra cache-write column or cache-write in billing explanation) fails closed for M4.
  const extraCol = Buffer.from(
    overviewText
      .replace(
        '| **模型** | **输入价格**  元/百万 tokens | **输出价格**  元/百万 tokens | **缓存读取**  元/百万 tokens |',
        '| **模型** | **输入价格**  元/百万 tokens | **输出价格**  元/百万 tokens | **缓存读取**  元/百万 tokens | **缓存写入**  元/百万 tokens |',
      )
      .replace('| **MiniMax-M4** | 5.00 | 20.00 | 0.30 |', '| **MiniMax-M4** | 5.00 | 20.00 | 0.30 | 0.50 |'),
  );
  assert.equal(resultFor(await runM4(extraCol), m4Id).status, 'failed');
  const cacheText = cache20261204.toString('utf8');
  const cacheWriteCharge = Buffer.from(cacheText.replace('输出 Token：按标准输出价格计费', '输出 Token：按标准输出价格计费\n* 缓存写入 Token：按写入单价计费'));
  assert.equal(resultFor(await runM4(overview20261204, cacheWriteCharge), m4Id).status, 'failed');

  // SDK samples can name a different model. Applicability comes from the documented rules.
  const generic = await runM4(overview20261204, Buffer.from(cacheText.replaceAll('MiniMax-M4', 'MiniMax-M3.1-Flash')));
  assert.equal(resultFor(generic, m4Id).status, 'unchanged');
  const legacyMinimum = cacheText.replace(
    '# 注意事项\n',
    '# 注意事项\n\n* 以下门槛仅适用于 MiniMax-M3.1-Flash、MiniMax-M3：缓存适用于包含 512 个及以上的输入 token 数量的 API 调用；\n',
  );
  assert.notEqual(legacyMinimum, cacheText);
  const alongsideLegacy = resultFor(await runM4(overview20261204, Buffer.from(legacyMinimum)), m4Id);
  assert.equal(alongsideLegacy.status, 'unchanged', alongsideLegacy.reason);
  assert.deepEqual(alongsideLegacy.observed.conditions, { cachePrefixMatch: true });

  const cacheMutations = [
    ['cache hit multiplier', '缓存命中 Token 数 × 缓存命中单价', '缓存命中 Token 数 × 缓存命中单价 × 2'],
    ['output multiplier', '输出 Token 数 × 输出单价', '输出 Token 数 × 输出单价 × 2'],
    ['input multiplier', '新增输入 Token 数 × 输入单价', '新增输入 Token 数 × 输入单价 × 2'],
    ['new formula term', '输出 Token 数 × 输出单价 )', '输出 Token 数 × 输出单价 + 缓存存储费 )'],
    ['divisor', '÷ 1,000,000', '÷ 1,000'],
    ['formula price unit', '各项单价以「元/百万 tokens」计', '各项单价以「元/千 tokens」计'],
    ['new input relation', '总输入 Token 数 − 缓存命中 Token 数', '总输入 Token 数 + 缓存命中 Token 数'],
    ['prefix condition', '缓存采用前缀匹配的方式', '缓存方式待定'],
    ['minimum input', '# 注意事项\n', '# 注意事项\n\n* 缓存适用于包含 1024 个及以上的输入 token 数量。\n'],
    ['M4 excluded from caching', '# 注意事项\n', '# 注意事项\n\n* 缓存规则不适用于 MiniMax-M4。\n'],
    ['formula scope restricted', 'prompt 缓存采用差异化的计费策略：', 'prompt 缓存采用差异化的计费策略，仅适用于 MiniMax-M3.1-Flash：'],
    ['M4 excluded after example', '缓存命中 Token 数可从响应的', '此公式不适用于 MiniMax-M4。\n\n缓存命中 Token 数可从响应的'],
  ];
  const outcomes = [];
  for (const [name, from, to] of cacheMutations) {
    const edited = cacheText.replace(from, to);
    assert.notEqual(edited, cacheText, name);
    const report = await runM4(overview20261204, Buffer.from(edited));
    outcomes.push([name, resultFor(report, m4Id).status, report.changes.some((row) => row.id === m4Id)]);
  }
  assert.deepEqual(outcomes, cacheMutations.map(([name]) => [name, 'failed', false]));
});
