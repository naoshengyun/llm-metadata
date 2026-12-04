import { exactRow, table } from '../official-source-helpers/markdown-table.mjs';
import {
  decode,
  number,
  only,
  standardTarget,
  tables,
  tariff,
  withHeader,
} from './lib/domestic-tables.mjs';

const provider = 'minimax-cn';
const endpoint = 'https://api.minimax.cn/anthropic/v1';
const models = ['MiniMax-M3', 'MiniMax-M3.1-Flash'].map((model) =>
  standardTarget(
    provider,
    endpoint,
    model,
    'MiniMax China standard original online tariff',
    'cn-minimax-' + model + '-standard',
    'text',
  ),
);
const m4Target = standardTarget(
  provider,
  endpoint,
  'MiniMax-M4',
  'MiniMax China standard original online tariff',
  'cn-minimax-MiniMax-M4-standard',
  'MiniMax-M4',
);
const images = ['image-01', 'image-01-live'].map((model) =>
  standardTarget(
    provider,
    endpoint,
    model,
    'fixed upstream primary or original CNY sheet',
    'upstream:minimax-cn:' + model + ':CNY',
    'image',
  ),
);

const h3 = standardTarget(
  provider,
  'https://api.minimax.cn/v2/video_generation',
  'MiniMax-H3',
  'MiniMax China H3 video pay-as-you-go',
  'cn-minimax-MiniMax-H3-video',
);
const h3Max = {
  ...standardTarget(
    provider,
    h3.endpoint,
    'MiniMax-H3-Max',
    'fixed upstream primary or original CNY sheet',
    'upstream:minimax-cn:MiniMax-H3-Max:CNY',
  ),
  baselineIdentity: { endpoint },
  referenceOnlyReason: 'The pinned Hailuo task schema has no MiniMax-H3-Max model binding',
};
const speech = [
  'speech-02-hd',
  'speech-02-turbo',
  'speech-2.6-hd',
  'speech-2.6-turbo',
  'speech-2.8-hd',
  'speech-2.8-turbo',
].map((model) => ({
  ...standardTarget(
    provider,
    endpoint,
    model,
    'fixed upstream primary or original CNY sheet',
    `upstream:minimax-cn:${model}:CNY`,
  ),
  referenceOnlyReason: 'Native expressions for this model have no billed input character usage',
}));

function videoTariff(markdown, api, target) {
  if (
    !api.includes('- url: https://api.minimax.cn') ||
    !api.includes('POST /v2/video_generation') ||
    !api.includes('`' + target.modelId + '`')
  )
    throw Error('MiniMax China video endpoint or exact models missing');
  const standard = target.modelId === 'MiniMax-H3';
  const section = (
    standard ? /^### H3 系列旗舰模型\s*$([^]*?)^### /m : /^### H3 系列扩展模型\s*$([^]*?)^### /m
  ).exec(markdown)?.[1];
  const quota = /每次任务前 \*\*(\d+) 张\*\*/.exec(section ?? '');
  if (
    !section ||
    !quota ||
    !section.includes('音频输入免费') ||
    !/按(?:输入)?时长及(?:所选模型的)?输出分辨率计费/.test(section)
  ) {
    throw Error('Incomplete MiniMax H3 video conditions');
  }
  const table = only(
    withHeader(tables(section.replace(/\\\s*\n\s*/g, ' ')), [
      '模型',
      '输出分辨率',
      '输出视频 每秒',
      '输入视频 每秒',
      '输入图片 每张 超出免费额度后',
    ]),
    target.modelId + ' video tariff',
  );
  const start = only(
    table
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => row[0]?.text.startsWith('**' + target.modelId + '** ')),
    target.modelId,
  ).index;
  if (!/rowspan="2"/i.test(table[start][0].attrs) || !table[start + 1]) {
    throw Error('Incomplete MiniMax H3 video resolution bands');
  }
  const expected = standard ? ['2K', '768P'] : ['768P', '480P'];
  const bands = [table[start].slice(1), table[start + 1]];
  const sourcePrice = bands.map((row, index) => {
    const [name, output, video, image] = row.map(({ text }) => text);
    if (row.length !== 4 || name !== expected[index])
      throw Error('Unexpected MiniMax video resolution');
    return {
      name,
      ...(index === 0 && { when: { resolution: name } }),
      charges: [
        { usageKey: 'seconds', amount: number(output, '¥'), unit: 'per_second', currency: 'CNY' },
        {
          usageKey: 'input_video_seconds',
          amount: number(video, '¥'),
          unit: 'per_second',
          currency: 'CNY',
        },
        {
          usageKey: 'input_images',
          amount: number(image, '¥'),
          unit: 'per_count',
          currency: 'CNY',
          freeQuantity: number(quota[1]),
        },
      ],
    };
  });
  return {
    ...tariff(
      target,
      {},
      { inputVideoBilledAtOutputResolution: true, audioInputFree: true },
      'per-charge',
    ),
    required: standard
      ? []
      : sourcePrice.flatMap(({ charges }, i) => charges.map((_, j) => `${i}.charges.${j}.amount`)),
    sourcePrice,
    ...(standard && { task: { plugin: 'hailuo', model: target.modelId } }),
  };
}

function speechTariff(markdown, target) {
  const section = /^## 语音\s*$([^]*?)^## MCP\s*$/m.exec(markdown)?.[1];
  if (!section?.includes('计费单位为字符数，以 10,000 个字符（输入）为单位。1 个汉字算 2 个字符')) {
    throw Error('Missing MiniMax character meter');
  }
  const row = (label) =>
    only(
      section
        .split('\n')
        .filter(
          (line) =>
            line.includes('| ' + label + ' |') &&
            cells(line)[1]?.split(' / ').includes(target.modelId),
        ),
      label,
    );
  const synchronous = number(cells(row('同步语音合成 T2A')).at(-1));
  const asynchronous = number(cells(row('异步长文本语音合成 T2A Async')).at(-1));
  if (synchronous !== asynchronous)
    throw Error('Different MiniMax synchronous and asynchronous rates');
  return tariff(
    target,
    { amount: synchronous },
    {
      inputCharacters: true,
      hanCharacterWeight: 2,
      otherCharacterWeight: 1,
      services: ['T2A', 'T2A Async'],
    },
    'per_10000_input_characters',
  );
}

const cells = (line) =>
  line
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
const header =
  '| **模型** | **输入价格**  元/百万 tokens | **输出价格**  元/百万 tokens | **缓存读取**  元/百万 tokens |';
const normalizeProse = (text) => text.replace(/\s+/g, ' ').trim();
const m4PriceScope = `[立即充值](https://platform.minimax.cn/user-center/payment/balance)

> [!NOTE]
>
> 请注意：
>
> 1. 计费项是token数；tokens字符比值根据使用场景的不同略有浮动，以实际消耗为准，字符数包括标点等
> 2. Token与字符比（估算）：1600 中文字符约消耗 1000 tokens`;

function charges(row, parse) {
  const parts = cells(row);
  if (parts.length !== 4) throw Error('Incomplete MiniMax price row');
  return { input: parse(parts[1]), output: parse(parts[2]), cache_read: parse(parts[3]) };
}

// Naoshengyun quotes the official undiscounted price; a struck-through amount is that list price.
function listPrice(value) {
  const struck = /^~~([^~]+)~~\s+\S+$/.exec(value);
  return number(struck ? struck[1] : value);
}

const promotionNote =
  /^(?:(?:永久|限时)?(?:[一二三四五六七八九]|\d(?:\.\d+)?)折|(?:限时)?优惠(?:至 ?\d{4}-\d{2}-\d{2})?)$/;

function standardM3Tariff(standard, conditions) {
  const bands = standard.split('\n').filter((line) => line.startsWith('> | **MiniMax-M3** '));
  const lower = /^\*\*MiniMax-M3\*\* ≤ (\d+)k 输入 tokens(?: (.+))?$/;
  const upper = /^\*\*MiniMax-M3\*\* > (\d+)k 输入 tokens(?:\\\*)?(?: (.+))?$/;
  const low = only(
    bands.filter((row) => lower.test(cells(row)[0])),
    'MiniMax M3 lower band',
  );
  const high = only(
    bands.filter((row) => upper.test(cells(row)[0])),
    'MiniMax M3 upper band',
  );
  const [, lowerLimit, lowerNote] = lower.exec(cells(low)[0]);
  const [, upperLimit, upperNote] = upper.exec(cells(high)[0]);
  if (lowerLimit !== upperLimit) throw Error('Discontinuous MiniMax M3 input bands');
  for (const note of [lowerNote, upperNote]) {
    if (note && !promotionNote.test(note))
      throw Error('Unsupported MiniMax M3 Standard pricing condition: ' + note);
  }
  const limit = number(lowerLimit) * 1000;
  const lowPrice = charges(low, listPrice);
  const highPrice = charges(high, listPrice);
  const m3 = tariff(
    models[0],
    { ...lowPrice, tiers: [{ tier: { size: limit }, ...highPrice }] },
    { ...conditions, inputThreshold: limit, serviceTier: 'standard' },
  );
  m3.required = Object.keys(lowPrice).concat(Object.keys(highPrice).map((key) => 'tiers.0.' + key));
  return m3;
}

function legacyCacheConditions(cache) {
  const minimum = /缓存适用于包含 (\d+) 个及以上的输入 token 数量/.exec(cache);
  if (
    !minimum ||
    !cache.includes('支持模型：MiniMax-M3.1-Flash、MiniMax-M3。') ||
    !cache.includes('单次请求费用（元）= ( 新增输入 Token 数 × 输入单价') ||
    !cache.includes('新增输入 Token 数 = 总输入 Token 数 − 缓存命中 Token 数')
  ) {
    throw Error('Missing MiniMax standard CNY or applicable cache conditions');
  }
  if (!cache.includes('缓存采用前缀匹配的方式'))
    throw Error('Missing MiniMax cache-prefix condition');
  return { cacheMinimumInputTokens: number(minimum[1]), cachePrefixMatch: true };
}

// Reviewed general cache rules from the 2026-12-04 response. Changes to their scope,
// conditions, or billing text require review, even when the listed prices stay the same.
const m4CacheScope = `> ## Documentation Index
> Fetch the complete documentation index at: https://platform.minimaxi.com/docs/llms.txt
> Use this file to discover all available pages before exploring further.

# Prompt 缓存

> 通过 Prompt 缓存，可以有效降低延迟和成本。

# 功能特性

* **自动缓存**：自动识别重复的上下文内容，无需更改接口调用方式
* **降低成本**：命中缓存的输入 Token 以更低价格计费，大幅节省成本
* **提升速度**：减少重复内容的处理时间，加快模型响应

这种机制特别适用于以下场景：

* 系统提示词复用：在多轮对话中，系统提示词通常保持不变；
* 固定的工具清单：在一类任务中使用的工具往往是固定的；
* 多轮对话历史：在复杂的对话中，历史消息往往包含大量重复信息；

满足以上条件的场景，均可利用缓存机制有效节约 tokens 消耗，加快响应速度。

# 注意事项

* 缓存采用前缀匹配的方式，以「系统提示词-工具定义-历史对话内容」为顺序构建，任意模块内容的变更，都可能会影响缓存的效果；

# 最佳实践

* 在对话的开头部分放置静态的或重复的内容（包括系统提示词、工具定义、历史对话内容），将动态的用户信息放在对话的最后，以最大程度利用 cache;
* 通过API返回的 usage tokens 数量，来监测缓存性能，定期分析以优化你的使用策略；`;

const m4CacheBilling = `prompt 缓存采用差异化的计费策略：

* 缓存命中 Token：按优惠价格计费
* 新增的输入 Token: 按标准输入价格计费
* 输出 Token：按标准输出价格计费

> 详见 [按量计费价格页](https://platform.minimaxi.com/docs/pricing/overview.md#models/text)

计费公式：

\`\`\`
单次请求费用（元）= ( 新增输入 Token 数 × 输入单价
                   + 缓存命中 Token 数 × 缓存命中单价
                   + 输出 Token 数 × 输出单价 ) ÷ 1,000,000

其中：
- 新增输入 Token 数 = 总输入 Token 数 − 缓存命中 Token 数
- 各项单价以「元/百万 tokens」计，取值以按量计费价格页为准
\`\`\`

缓存命中 Token 数可从响应的 \`usage\` 中获取：

* Anthropic 兼容接口：\`usage.cache_read_input_tokens\`；\`usage.input_tokens\` 即为新增输入 Token 数
* OpenAI 兼容接口：\`usage.prompt_tokens_details.cached_tokens\`；\`usage.prompt_tokens\` 为总输入 Token 数`;

const sdkExampleLabels = new Set([
  '> [tab] Anthropic SDK 示例',
  '> [tab] OpenAI SDK 示例',
  '> **安装 SDK**',
  '> **环境变量设置**',
  '> 配置方法见[配置环境变量](https://platform.minimaxi.com/docs/guides/quickstart-preparation.md#env-vars)。',
  '> **第一次请求 - 建立缓存**',
  '> **第二次请求 - 复用缓存**',
  '> **响应包含上下文缓存的 Token 使用信息：**',
]);
const workedCacheExample =
  /^以 `[\w.-]+` 为例（输入 [\d.]+ 元、缓存读取 [\d.]+ 元、输出 [\d.]+ 元，均为每百万 tokens），一次请求总输入 [\d,]+ tokens，其中缓存命中 [\d,]+ tokens，输出 [\d,]+ tokens：\n\n```\n[\d\s.,=()+×÷费用元]+?^```[ \t]*$/m;

function m4CacheConditions(cache) {
  const [scope, billing, ...extra] = cache.replace(/\r\n/g, '\n').split(/^# 计费说明[ \t]*$/m);
  // SDK samples are illustrative. Any new prose alongside them still requires review.
  const generalRules = scope.replace(
    /^# 代码示例[ \t]*\n([^]*?)(?=^# 注意事项[ \t]*$)/m,
    (_, examples) => {
      const prose = examples.replace(/^> ```\w[^\n]*\n(?:^>[^\n]*\n)*?^> ```[ \t]*$/gm, '');
      const lines = prose.split('\n').map((line) => line.trim());
      if (lines.some((line) => line && line !== '>' && !sdkExampleLabels.has(line))) {
        throw Error('Unreviewed MiniMax-M4 cache scope in SDK examples');
      }
      return '';
    },
  ).replace(
    /^(# 注意事项[ \t]*\n)\n?\* 以下门槛仅适用于 MiniMax-M3\.1-Flash、MiniMax-M3：缓存适用于包含 \d+ 个及以上的输入 token 数量的 API 调用；[ \t]*\n/m,
    '$1',
  );
  if (normalizeProse(generalRules) !== normalizeProse(m4CacheScope)) {
    throw Error('Missing or changed MiniMax-M4 cache scope or conditions');
  }
  if (
    !billing ||
    extra.length ||
    normalizeProse(billing.replace(workedCacheExample, '')) !== normalizeProse(m4CacheBilling)
  ) {
    throw Error('Missing or changed MiniMax-M4 cache billing formula, unit or scope');
  }
  return { cachePrefixMatch: true };
}

function parseM4Tariff(text, cache) {
  const overview = (text ?? '').replace(/\r\n/g, '\n');
  const row = only(
    overview
      .split('\n')
      .filter((line) => /^\s*(?:>\s*)*\|\s*[*_`]*MiniMax-M4(?=[\s*|_`]|$)/.test(line)),
    'MiniMax-M4 standard row',
  );
  const current = overview.replace(
    /^> \[accordion\] 历史模型[ \t]*\n(?:^>[^\n]*(?:\n|$))*/m,
    (history) => {
      if (history.includes(m4Target.modelId)) throw Error('MiniMax-M4 in historical pricing');
      return '';
    },
  );
  const [tableText] = only(
    [...current.matchAll(/^\|[^\n]*(?:\n\|[^\n]*)*/gm)]
      .filter(([block]) => block.split('\n').slice(2).includes(row)),
    'MiniMax-M4 current pricing table',
  );
  if (normalizeProse(current.replace(tableText, '')) !== normalizeProse(m4PriceScope)) {
    throw Error('Missing or changed MiniMax-M4 standard pricing scope');
  }
  const currentTable = tableText.split('\n').map((line) => line.trimEnd());
  const [tableHeader, separator] = currentTable;
  if (![tableHeader, separator, row.trimEnd()].every((line) => line.endsWith('|'))) {
    throw Error('Incomplete MiniMax-M4 pricing table');
  }
  const columns = cells(header);
  const prices = table(currentTable.join('\n'), columns);
  if (prices.some(([model]) => model !== '**MiniMax-M4**' && model !== '**MiniMax-M3.1-Flash**')) {
    throw Error('Unreviewed row in MiniMax-M4 pricing table');
  }
  const [, input, output, cacheRead] = exactRow(
    prices,
    ([model]) => model === '**MiniMax-M4**',
    m4Target.modelId,
    columns.length,
  );
  return tariff(
    m4Target,
    { input: number(input), output: number(output), cache_read: number(cacheRead) },
    m4CacheConditions(cache),
  );
}

export const adapter = {
  id: 'minimax-cn',
  url: 'https://platform.minimax.cn/docs/pricing/overview.md',
  supplemental: [
    { id: 'cache', url: 'https://platform.minimax.cn/docs/api-reference/text-prompt-caching.md' },
    {
      id: 'video',
      url: 'https://platform.minimax.cn/docs/api-reference/video-generation-v2-create.md',
    },
  ],
  targets: [...models, m4Target, ...images, h3, h3Max, ...speech],
  parse({ body, supplemental }) {
    const markdown = decode(body);
    const text = /^## 语言模型\s*$([^]*?)^## 视频\s*$/m.exec(markdown)?.[1];
    const standard = /^> \[tab\] 标准\s*$([^]*?)^> \[tab\] 优先/m.exec(text ?? '')?.[1];
    const cache = decode(supplemental.get('cache').body);

    let m3;
    try {
      if (!text?.includes(header) || !standard?.includes(header)) {
        throw Error('Missing MiniMax standard CNY or applicable cache conditions');
      }
      const conditions = legacyCacheConditions(cache);
      m3 = standardM3Tariff(standard, conditions);
    } catch (error) {
      m3 = { error: error.message };
    }

    let flashResult;
    try {
      if (!text?.includes(header)) {
        throw Error('Missing MiniMax standard CNY or applicable cache conditions');
      }
      const conditions = legacyCacheConditions(cache);
      const flash = only(
        text.split('\n').filter((line) => line.startsWith('| **MiniMax-M3.1-Flash** |')),
        'MiniMax M3.1 Flash',
      );
      flashResult = tariff(
        models[1],
        charges(flash, (cell) => number(cell)),
        conditions,
      );
    } catch (error) {
      flashResult = { error: error.message };
    }

    let m4Result;
    try {
      m4Result = parseM4Tariff(text, cache);
    } catch (error) {
      m4Result = { error: error.message };
    }

    let imageResults;
    try {
      const imageSection = /^## 图片\s*$([^]*?)^## 语音\s*$/m.exec(markdown)?.[1];
      const imageRow = imageSection
        ?.split('\n')
        .find((line) => line.includes('| image-01 image-01-live |'));
      if (!imageRow || !/单价\*\*\s+元\/张|单价\s+元\/张/.test(imageSection)) {
        throw Error('Missing MiniMax image-01 family per-image price');
      }
      const image = number(cells(imageRow)[2]);
      imageResults = images.map((target) => [
        target.quoteId,
        tariff(target, { per_image: image }, {}, 'per_image'),
      ]);
    } catch (error) {
      imageResults = images.map((target) => [target.quoteId, { error: error.message }]);
    }

    const videoApi = decode(supplemental.get('video').body);
    const references = [h3, h3Max, ...speech].map((target) => {
      try {
        return [
          target.quoteId,
          speech.includes(target)
            ? speechTariff(markdown, target)
            : videoTariff(markdown, videoApi, target),
        ];
      } catch (error) {
        return [target.quoteId, { error: error.message }];
      }
    });
    return new Map([
      ...references,
      [models[0].quoteId, m3],
      [models[1].quoteId, flashResult],
      [m4Target.quoteId, m4Result],
      ...imageResults,
    ]);
  },
};
