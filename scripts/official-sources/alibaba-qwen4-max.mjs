import { decode, htmlText, number, only, tariff } from './lib/domestic-tables.mjs';

const quoteId = 'dashscope--qwen4-max--cn-beijing-online-original-explicit';
const endpoint = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const apiName = 'zeldaHttp.dashscopeModel./zelda/api/v1/modelCenter/listFoundationModels';
const body = new URLSearchParams({
  params: JSON.stringify({
    Api: apiName,
    V: '1.0',
    Data: {
      input: {
        pageNo: 1,
        pageSize: 50,
        group: true,
        model: 'qwen4-max',
        querySampleCode: true,
        queryGroupByModel: true,
        queryWorkspaceLimit: true,
        queryPrice: true,
        queryQuota: false,
        queryQpmInfo: true,
        queryApplyStatus: true,
        queryPermissions: true,
        queryActivationStatus: true,
      },
      cornerstoneParam: {
        feTraceId: '00000000-0000-0000-0000-000000000000',
        feURL:
          'https://bailian.console.aliyun.com/cn-beijing/model/market/detail/qwen4-max?serviceSite=asia-pacific-china&ref=list',
        protocol: 'V2',
        console: 'ONE_CONSOLE',
        productCode: 'p_efm',
        switchUserType: 3,
        domain: 'bailian.console.aliyun.com',
        consoleSite: 'BAILIAN_ALIYUN',
        xsp_lang: 'zh-CN',
        'X-Anonymous-Id': '',
      },
    },
  }),
  region: 'cn-beijing',
}).toString();

const target = {
  quoteId,
  providerId: 'alibaba-cn',
  endpoint,
  modelId: 'qwen4-max',
  priceList: 'cn-beijing-online-original-explicit',
  currency: 'CNY',
  group: 'qwen4-max',
};

const standard = {
  input_token: ['输入', 'input'],
  output_token: ['输出', 'output'],
  input_token_cache: ['输入（缓存命中）', 'cache_read'],
  input_token_cache_read: ['显式缓存命中', 'cache_read'],
  input_token_cache_creation_5m: ['5分钟显式缓存创建', 'cache_write'],
  input_token_cache_creation_1h: ['1小时显式缓存创建', 'cache_write_1h'],
};
const batch = new Set([
  'input_token_batch',
  'output_token_batch',
  'input_token_batch_chat',
  'output_token_batch_chat',
]);

function card(body) {
  const response = JSON.parse(decode(body));
  if (response.successResponse !== true || response.httpStatusCode !== '200')
    throw Error('Qwen4-Max official console response was not successful');
  const list = response.data?.DataV2?.data?.data?.list;
  if (!Array.isArray(list)) throw Error('Qwen4-Max official model list is missing');
  const item = only(
    list.flatMap((entry) => (Array.isArray(entry?.items) ? entry.items : [])).filter(
      (entry) => entry?.model === 'qwen4-max',
    ),
    'Exact Qwen4-Max model',
  );
  if (
    !Array.isArray(item.serviceSites) ||
    item.serviceSites.length !== 1 ||
    item.serviceSites[0] !== 'asia-pacific-china' ||
    !Array.isArray(item.priceTimeBands) ||
    item.priceTimeBands.length !== 1 ||
    item.priceTimeBands[0] !== 'standard' ||
    !Array.isArray(item.prices)
  )
    throw Error('Qwen4-Max Beijing standard price identity is missing');

  const sourcePrice = {};
  const cacheReads = [];
  for (const type of [...Object.keys(standard), ...batch]) {
    const row = only(
      item.prices.filter((entry) => entry?.type === type),
      'Qwen4-Max charge ' + type,
    );
    if (
      row.priceUnit !== '每百万tokens' ||
      row.timeBand !== 'standard' ||
      row.ntmItemCode !== 'sfm_inference_public_cn'
    )
      throw Error('Unexpected Qwen4-Max billing identity or unit: ' + type);
    if (batch.has(type)) continue;
    const [label, field] = standard[type];
    if (row.ntmAmountType !== type || row.priceName !== label || row.discount !== undefined)
      throw Error('Qwen4-Max standard charge is ambiguous or promotional: ' + type);
    const value = number(row.price);
    if (field === 'cache_read') cacheReads.push(value);
    else sourcePrice[field] = value;
  }
  if (cacheReads.length !== 2 || cacheReads[0] !== cacheReads[1])
    throw Error('Qwen4-Max implicit and explicit cache reads no longer share one expressible rate');
  sourcePrice.cache_read = cacheReads[0];
  if (item.prices.some((entry) => !standard[entry?.type] && !batch.has(entry?.type)))
    throw Error('Unknown Qwen4-Max standard or Batch charge');
  return sourcePrice;
}

function documentText(body) {
  const raw = decode(body);
  return htmlText(raw.trimStart().startsWith('"') ? JSON.parse(raw) : raw);
}

function cacheConditions(body) {
  const text = documentText(body);
  for (const required of [
    '缓存前缀最少为 1024 Token',
    '缓存在有效期内被命中时会自动续期',
    '从 5m 升级为 1h 时，升级部分按 1h 创建缓存计费',
    'ephemeral_5m_input_tokens',
    'ephemeral_1h_input_tokens',
    'ttl_5m_tokens',
    'ttl_1h_tokens',
    'cache_read_input_tokens',
    'cache_creation_input_tokens',
  ])
    if (!text.includes(required)) throw Error('Qwen4-Max cache evidence missing: ' + required);
  if (
    !/缓存有效期（TTL）可选\s+5m\s+（5 分钟）或\s+1h\s+（1 小时），默认为\s+5m\s+。/.test(
      text,
    )
  )
    throw Error('Qwen4-Max default 5m and 1h TTL evidence missing');
  return {
    region: 'China mainland, Beijing',
    cacheMode: 'explicit',
    cacheMinimumInputTokens: 1024,
    cacheWriteTtlSeconds: { cache_write: 300, cache_write_1h: 3600 },
    cacheHitRenewsTtl: true,
  };
}

function checkRegion(body) {
  const text = documentText(body);
  for (const required of ['dashscope.aliyuncs.com', 'compatible-mode/v1', 'cn-beijing.maas.aliyuncs.com'])
    if (!text.includes(required)) throw Error('Qwen4-Max Beijing endpoint evidence missing');
}

export const adapter = {
  id: 'bailian-cny-qwen4-max',
  method: 'POST',
  url:
    'https://bailian-cs.console.aliyun.com/data/api.json?action=BroadScopeAspnGateway&product=sfm_bailian&api=' +
    apiName +
    '&_v=',
  body,
  supplemental: [
    {
      id: 'cache',
      url: 'https://help.aliyun.com/zh/model-studio/explicit-cache-qwen4',
    },
    {
      id: 'region',
      url: 'https://help.aliyun.com/zh/model-studio/beijing-access-information',
    },
  ],
  targets: [target],
  parse({ body, supplemental }) {
    const sourcePrice = card(body);
    const conditions = cacheConditions(supplemental.get('cache').body);
    checkRegion(supplemental.get('region').body);
    return new Map([[quoteId, tariff(target, sourcePrice, conditions)]]);
  },
};
