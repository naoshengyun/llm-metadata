import { markdown, requireText, section } from '../official-source-helpers/markdown-table.mjs';
import { decode, number, only, standardTarget, tariff } from './lib/domestic-tables.mjs';

const endpoint = 'https://api.stepfun.com/v1';
const pricingUrl = 'https://platform.stepfun.com/docs/zh/guides/pricing/details.md';
const cacheUrl = 'https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md';
const standardPriceList = 'StepFun China online pay-as-you-go';
const models = ['step-3.5-flash', 'step-3.5-flash-2603', 'step-3.7-flash', 'step-5-preview'];
const upstreamPriceList = 'fixed upstream primary or original CNY sheet';
const targets = models.map((model) =>
  standardTarget(
    'stepfun',
    endpoint,
    model,
    model === 'step-5-preview' ? standardPriceList : upstreamPriceList,
    model === 'step-5-preview'
      ? 'cn-stepfun-' + model + '-standard'
      : `upstream:stepfun:${model}:CNY`,
  ),
);

function textTariff(text, target, conditions = {}) {
  const rows = text.split('\n').filter((line) => line.startsWith('| `' + target.modelId + '` |'));
  const row = only(rows, target.modelId)
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
  if (row.length !== 4) throw Error('Incomplete StepFun token row');
  const [, input, hit, output] = row;
  const result = tariff(
    target,
    {
      input: number(input),
      output: number(output),
      cache_read: number(hit),
    },
    conditions,
  );
  if (target.modelId === 'step-5-preview') {
    const announcement =
      /Step 5 Preview 的缓存命中输入价格自北京时间 (\d{4}) 年 (\d{2}) 月 (\d{2}) 日 (\d{2}:\d{2}) 起由 (\d+\.\d+) 元／百万 tokens 调整为 (\d+\.\d+) 元／百万 tokens。在该时间之前已通过按量付费 API 调用过 Step 5 Preview 的用户，继续适用 (\d+\.\d+) 元／百万 tokens。/.exec(
        text,
      );
    if (
      !announcement ||
      number(announcement[6]) !== result.sourcePrice.cache_read ||
      number(announcement[5]) !== number(announcement[7])
    )
      throw Error('Unverified Step 5 eligibility conditions');
    result.effectiveAt = `${announcement[1]}-${announcement[2]}-${announcement[3]}T${announcement[4]}:00+08:00`;
    result.conditions.legacyCacheHit = {
      amount: number(announcement[7]),
      eligibility: 'Used Step 5 Preview through the pay-as-you-go API before the effective time',
      unit: 'per_million_tokens',
    };
  }
  return result;
}

function textTariffs(body, targets, conditionsFor) {
  const source = decode(body);
  const text = /^## 文本与多模态模型\s*$([^]*?)^## 语音模型\s*$/m.exec(source)?.[1];
  if (
    !text?.includes('单位：元／百万 tokens。') ||
    !text.includes('| Model ID | 输入价格（缓存未命中） | 输入价格（缓存命中） | 输出价格 |') ||
    !source.includes('单价以人民币计价')
  )
    throw Error('Missing StepFun CNY token table');
  const rates = new Map();
  for (const target of targets) {
    try {
      rates.set(target.quoteId, textTariff(text, target, conditionsFor?.(target)));
    } catch (error) {
      rates.set(target.quoteId, { error: error.message });
    }
  }
  return rates;
}

function cacheConditions(guide, modelId) {
  const support = /^目前 (`[^`\n]+`(?:、`[^`\n]+`)*) 等模型支持 Prompt 缓存，/m.exec(
    section(guide, '## 缓存支持模型'),
  );
  if (!support?.[1].split('、').includes('`' + modelId + '`'))
    throw Error('Unverified StepFun cache support for ' + modelId);
  const mechanics = section(guide, '## Prompt 缓存的基础原理');
  const activation = /^当请求超过 (\d+) 个 Token 时，缓存会自动启用。/m.exec(mechanics);
  const sizing = section(guide, '## 什么样的内容会进入缓存');
  const block =
    /会以 (\d+) 个 Token 作为最小单元开始进行缓存\*\*，当您的 Prompt 长度少于 (\d+) 个 Token 时，将不会命中缓存。/.exec(
      sizing,
    );
  if (!activation || !block || block[1] !== block[2])
    throw Error('Unverified StepFun cache activation or block size');
  requireText(mechanics, '根据您的请求的 Prompt 的前缀，查询当前的 Prompt 是否有系统的缓存。');
  requireText(
    mechanics,
    '缓存淘汰采用最近最少使用（LRU）策略，在系统请求高峰期，不使用的缓存会更容易被逐出；在系统请求低峰期，缓存则会拥有更长的生命周期。',
  );
  const billing = section(guide, '### 我是否需要为 Prompt 缓存额外付费？').trim();
  if (
    billing !==
    '无需单独开通付费缓存功能。未命中的输入 Token（包括首次写入缓存的内容）按缓存未命中单价计费，命中的输入 Token 按缓存命中单价计费。具体单价见 [API 定价](' +
      pricingUrl +
      '#文本与多模态模型)。'
  )
    throw Error('Unverified StepFun cache hit and first-write billing');
  return {
    cacheMode: 'implicit',
    // The activation threshold is exclusive. The cache block size is a separate condition.
    cacheMinimumInputTokens: number(activation[1]) + 1,
    cacheBlockTokens: number(block[1]),
    cachePrefixMatch: true,
    cacheEviction: 'LRU',
    cacheTtl: 'no fixed TTL',
    cacheWriteIncludedInInput: true,
  };
}

const cacheTargets = ['step-5', 'step-1o-turbo-vision'].map((model) =>
  standardTarget('stepfun', endpoint, model, standardPriceList, `cn-stepfun-${model}-standard`),
);

export const adapter = [
  {
    id: 'stepfun-cn',
    url: pricingUrl,
    targets,
    parse: ({ body }) => textTariffs(body, targets),
  },
  {
    id: 'stepfun-cn-implicit',
    url: pricingUrl,
    targets: cacheTargets,
    supplemental: [{ id: 'cache', url: cacheUrl }],
    parse({ body, supplemental }) {
      const guide = markdown(supplemental.get('cache').body);
      return textTariffs(body, cacheTargets, ({ modelId }) => cacheConditions(guide, modelId));
    },
  },
];
