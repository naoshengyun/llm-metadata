import {
  CNY_POLICY,
  canonical,
  convertPrice,
  compileCny,
  hash,
  PRICE_KEYS,
} from '../.cache/cny-build/cny/generate.js';
import { createHash } from 'node:crypto';
import { pairedCacheTariffs } from '../.cache/cny-build/cny/cache-tariff.js';
import { adaptPrice, domesticProviders } from './upstream-cny.mjs';
import { weeklyScheduleException } from './weekly-schedule-exceptions.mjs';
import { upstreamTariffEvidence } from './upstream-tariff-evidence.mjs';
import { cacheTermsByRecord } from './pricing-display-evidence.mjs';
import {
  isZaiStandardQuote,
  readZaiStandardPrices,
  ZAI_STANDARD_PRICE_LIST,
  ZAI_STANDARD_PRICING_URL,
  ZAI_STANDARD_SUPPLEMENTAL,
  zaiPricingShapeSha256,
} from './official-sources/zai-international-standard.mjs';
import { trustedZaiPricingEvidence } from './zai-price-evidence.mjs';
import {
  nativeBillingKey,
  nativeBillingRename,
  officialModelKey,
} from './native-billing-identity.mjs';
import {
  expectedDisplayRows,
  expectedDisplayFeeTerms,
  expectedDisplayExamples,
  expectedPricingSummary,
  expectedPricingCategories,
  hasExpectedReferenceRates,
} from './pricing-view-check.mjs';

const identity = (providerId, modelId) => JSON.stringify([providerId, modelId]);
const isPendingEffective = (record, asOf) =>
  record.effectiveAt !== undefined && Date.parse(record.effectiveAt) > Date.parse(asOf);
const officialSourceId = (record) => 'official-record:' + record.id;
const referenceSourceId = (record) => 'reviewed-reference:' + (record.id ?? hash(record));
export const SEEDANCE_REFERENCE_QUOTE_ID =
  'volcengine:doubao-seedance-2-5-260628:official-reference';
const referenceQuoteId = (record) =>
  isSeedanceTable(record) ? SEEDANCE_REFERENCE_QUOTE_ID : referenceSourceId(record);
const METER_UNITS = {
  per_image: 'per_image',
  per_10k_chars: 'per_10k_chars',
  per_second_480p: 'per_second',
  per_second_768p: 'per_second',
  per_second_2k: 'per_second',
  cache_storage: 'per_million_token_hours',
  storage: 'per_million_token_hours',
};
const COST_CHARGE_KEYS = new Set([...PRICE_KEYS, ...Object.keys(METER_UNITS), 'cache_read_audio']);
// Exact reviewed vendor sources. Aliyun's general price page alone does not identify
// the same regional endpoint and direct/router price list as the current model record.
const REFERENCE_PROVIDERS = new Map([
  ['https://docs.volcengine.com/docs/ark/model-pricing?lang=zh', 'volcengine'],
  ['https://docs.volcengine.com/docs/ark/bytedance-seed-1-8?lang=zh', 'volcengine'],
  ['https://cloud.baidu.com/doc/qianfan/s/wmh4sv6ya', 'qianfan'],
]);
const reviewedProvider = (record) =>
  record.provider ?? REFERENCE_PROVIDERS.get(record.source?.url) ?? null;
const isSeedanceTable = (record) =>
  record.officialModel === 'doubao-seedance-2-5-260628' &&
  reviewedProvider(record) === 'volcengine';
const USER_HIDDEN_UPSTREAM_REASON = 'user-hidden-unselected-upstream-reference';
const REGIONAL_DISPLAY_ALLOWED_REASONS = new Set([
  'domestic-price-identity-preferred',
  'another-price-identity-selected',
  'explicit-official-price-selected',
]);
const userHiddenReason = (source) =>
  source.display?.hidden === true
    ? (source.display.reason ?? 'user-hidden-reference')
    : null;
const structuredConditions = (conditions) =>
  typeof conditions === 'string' ? { officialCondition: conditions } : (conditions ?? {});
const isTokenUnit = (unit) =>
  typeof unit === 'string' &&
  /^(?:[A-Z]{3}[ /])?(?:per[ _])?(?:million|thousand|[0-9,]+)[ _]tokens?$/i.test(unit);

function toCnyAmount(amount, currency) {
  if (typeof amount !== 'number' || !['CNY', 'USD'].includes(currency)) return null;
  return convertPrice(amount, CNY_POLICY[currency], 'input');
}

function displayRow(rowId, usageKey, amount, currency, unit, conditions, tier) {
  const cnyAmount = toCnyAmount(amount, currency);
  return {
    rowId,
    usageKey,
    amount: typeof amount === 'number' ? amount : null,
    ...(typeof amount === 'string' ? { sourceValue: amount } : {}),
    currency: currency ?? null,
    unit: unit ?? null,
    cnyAmount,
    cnyCurrency: cnyAmount === null ? null : 'CNY',
    conditions: conditions ?? {},
    ...(tier ? { tier } : {}),
  };
}

// The ordinary branch applies outside len <= maxInput && output <= maxOutput.
function markOrdinaryOutputBands(rows, cost, prefix) {
  const short = cost?.short_output;
  if (!Number.isSafeInteger(short?.maxInput) || !Number.isSafeInteger(short?.maxOutput))
    return rows;

  const lastLowerToken = (tier) => tier.size - (tier.comparison === 'gte' ? 1 : 0);
  const baseAndTiers = rows.filter(
    ({ rowId }) =>
      rowId.startsWith(prefix + ':') &&
      /^(?:tier-\d+:)?[^:]+$/.test(rowId.slice(prefix.length + 1)),
  );
  for (const row of baseAndTiers) {
    const start = row.tier ? lastLowerToken(row.tier) + 1 : 0;
    if (start > short.maxInput) continue;
    const nextThreshold = Math.min(
      ...baseAndTiers
        .filter(
          ({ usageKey, tier }) =>
            usageKey === row.usageKey && tier && lastLowerToken(tier) >= start,
        )
        .map(({ tier }) => lastLowerToken(tier)),
    );
    row.conditions = {
      ...row.conditions,
      ...(nextThreshold <= short.maxInput
        ? { minOutput: short.maxOutput + 1 }
        : { outsideShortOutput: { maxInput: short.maxInput, maxOutput: short.maxOutput } }),
    };
  }
  return rows;
}

const hasDisplayRate = (rows) =>
  rows.some(({ amount, sourceValue }) => amount !== null || Boolean(sourceValue));

function costDisplayRows(cost, unit, currency, conditions, prefix = 'cost') {
  const rows = [];
  const visit = (sheet, path, inheritedConditions, tier) => {
    const localConditions = { ...inheritedConditions };
    for (const [key, value] of Object.entries(sheet ?? {})) {
      const primitiveMetadata =
        value === null ||
        typeof value !== 'object' ||
        (Array.isArray(value) && value.every((item) => item === null || typeof item !== 'object'));
      if (
        primitiveMetadata &&
        !COST_CHARGE_KEYS.has(key) &&
        key !== 'currency' &&
        !(key === 'fallback' && path.endsWith(':schedule'))
      )
        localConditions[key] = value;
    }
    for (const [key, value] of Object.entries(sheet ?? {})) {
      if (COST_CHARGE_KEYS.has(key) && typeof value === 'number') {
        const rateConditions = { ...localConditions };
        const schedule = sheet.schedule;
        if (schedule?.fallback && schedule.windows?.some((window) => Number.isFinite(window[key])))
          rateConditions.fallback = schedule.fallback;
        if (key.startsWith('per_second_'))
          rateConditions.resolution = key.slice('per_second_'.length);
        rows.push(
          displayRow(
            path + ':' + key,
            key,
            value,
            currency,
            METER_UNITS[key] ?? (unit === 'mixed' ? conditions.textUnit : unit),
            rateConditions,
            tier,
          ),
        );
      } else if (key === 'tiers' && Array.isArray(value)) {
        value.forEach((child, index) =>
          visit(
            child,
            path + ':tier-' + index,
            { ...localConditions, tier: child.tier },
            child.tier,
          ),
        );
      } else if (value && typeof value === 'object' && !Array.isArray(value) && key !== 'tier') {
        const { amount, unit: meterUnit, currency: meterCurrency, ...qualifiers } = value;
        const meterPath = path + ':' + key;
        if (typeof meterUnit === 'string' && typeof amount === 'number') {
          rows.push(
            displayRow(
              meterPath + ':amount',
              key,
              amount,
              meterCurrency ?? currency,
              meterUnit,
              { ...localConditions, ...qualifiers },
              tier,
            ),
          );
        } else {
          visit(
            value,
            meterPath,
            key === 'audio' ? { ...localConditions, modality: key } : localConditions,
            tier,
          );
        }
      } else if (Array.isArray(value) && value.some((item) => item && typeof item === 'object')) {
        value.forEach((child, index) => {
          if (child && typeof child === 'object')
            visit(child, path + ':' + key + ':' + index, localConditions, tier);
        });
      }
    }
  };
  visit(cost, prefix, conditions, undefined);
  return markOrdinaryOutputBands(rows, cost, prefix);
}

function feeDisplayRows(fees, prefix, conditions) {
  return (fees ?? []).map((fee, index) =>
    displayRow(
      prefix + ':' + index + ':' + (fee.name ?? fee.key ?? fee.usageKey),
      fee.name ?? fee.key ?? fee.usageKey,
      fee.amount,
      fee.unit === 'additional_image_output_tokens_per_partial_image' ? null : fee.currency,
      fee.unit,
      {
        ...conditions,
        ...(fee.condition !== undefined ? { condition: fee.condition } : {}),
        ...(fee.freeQuantity !== undefined ? { freeQuantity: fee.freeQuantity } : {}),
      },
    ),
  );
}

const rateIdentity = ({ usageKey, amount, currency, unit, conditions, tier }) =>
  canonical([usageKey, amount, currency, unit, conditions, tier ?? null]);

function itemizedRateIdentity(row) {
  const { condition, ...qualifiers } = row.conditions;
  const boundary = /^Entire request prompt >([1-9]\d*) input tokens\.$/.exec(condition ?? '');
  if (boundary && qualifiers.above === undefined)
    return rateIdentity({ ...row, conditions: { ...qualifiers, above: Number(boundary[1]) } });
  return rateIdentity(row);
}

function taskDisplayRows(tiers, conditions) {
  return (tiers ?? []).flatMap((tier, tierIndex) =>
    tier.charges.map((charge) =>
      displayRow(
        'task:' + tierIndex + ':' + tier.name + ':' + charge.usageKey,
        charge.usageKey,
        charge.amount,
        charge.currency,
        charge.unit,
        {
          ...conditions,
          tierName: tier.name,
          when: tier.when ?? {},
          ...(charge.freeQuantity !== undefined ? { freeQuantity: charge.freeQuantity } : {}),
          ...(tier.notApplicable ? { notApplicable: tier.notApplicable } : {}),
        },
      ),
    ),
  );
}

const RAW_ROW_CHARGE_KEYS = COST_CHARGE_KEYS;
const RAW_ARRAY_CHARGE_KEYS = new Set([
  'input',
  'cacheHit',
  'output',
  'batchInput',
  'batchCacheHit',
  'batchOutput',
  'singleImageOutput',
  'layerDecompositionOutput',
]);
const RAW_SCALAR_CHARGE_KEYS = new Set([
  ...RAW_ROW_CHARGE_KEYS,
  'amount',
  'cacheStorage',
  'directOriginalInput',
  'directOriginalOutput',
  'explicitCacheStorage',
  'implicitCacheStorage',
  'routerCachedInput',
]);

function rawFeeArrayRows(values, unit, currency, conditions) {
  return values.flatMap((value, rowIndex) => {
    const rowConditions = { ...conditions };
    for (const [key, item] of Object.entries(value))
      if (!RAW_ROW_CHARGE_KEYS.has(key)) rowConditions[key] = item;
    return Object.entries(value).flatMap(([key, amount]) =>
      RAW_ROW_CHARGE_KEYS.has(key) && ['number', 'string'].includes(typeof amount)
        ? [
            displayRow(
              'raw-fees:' + rowIndex + ':' + key,
              key,
              amount,
              currency,
              METER_UNITS[key] ?? unit?.split(';')[0],
              rowConditions,
            ),
          ]
        : [],
    );
  });
}

function rawFeeObjectRows(raw, currency, conditions) {
  const rows = [];
  for (const [rowIndex, cells] of (raw.rows ?? []).entries()) {
    const rowConditions = { ...conditions };
    for (const [columnIndex, column] of raw.columns.entries())
      if (column === 'resolution') rowConditions[column] = cells[columnIndex];
    for (const key of ['minimumUsage', 'draft'])
      if (raw[key] !== undefined) rowConditions[key] = raw[key];
    if (raw.inputIntervals?.[rowIndex]) rowConditions.inputInterval = raw.inputIntervals[rowIndex];
    for (const [columnIndex, column] of raw.columns.entries()) {
      const amount = cells[columnIndex];
      if (column !== 'resolution' && typeof amount === 'number')
        rows.push(
          displayRow(
            'raw-fees:row-' + rowIndex + ':' + column,
            column,
            amount,
            currency,
            raw.unit,
            rowConditions,
          ),
        );
    }
  }
  if (raw.tokenFees)
    rows.push(
      ...costDisplayRows(raw.tokenFees, raw.tokenUnit, currency, conditions, 'raw-fees:token'),
    );
  if (Array.isArray(raw.tiers))
    rows.push(
      ...rawFeeArrayRows(raw.tiers, raw.unit, currency, {
        ...conditions,
        ...(Object.hasOwn(raw, 'thresholdTokens') ? { thresholdTokens: raw.thresholdTokens } : {}),
      }),
    );
  for (const [key, value] of Object.entries(raw)) {
    const unit = /storage/i.test(key) ? (raw.storageUnit ?? raw.unit) : raw.unit;
    if (RAW_SCALAR_CHARGE_KEYS.has(key) && ['number', 'string'].includes(typeof value)) {
      rows.push(
        displayRow('raw-fees:' + key, key, value, currency, unit, {
          ...conditions,
          ...(raw.rounding ? { rounding: raw.rounding } : {}),
          ...(raw.inputRange ? { inputRange: raw.inputRange } : {}),
          ...(key === 'routerCachedInput' && raw.routerPriceSource
            ? { routerPriceSource: raw.routerPriceSource }
            : {}),
        }),
      );
    } else if (RAW_ARRAY_CHARGE_KEYS.has(key) && Array.isArray(value)) {
      value.forEach((amount, index) => {
        const rowConditions = {
          ...conditions,
          ...(raw.conditions?.[index] ? { officialCondition: raw.conditions[index] } : {}),
          ...(raw.outputPixelCutoff !== undefined
            ? { outputPixelCutoff: raw.outputPixelCutoff, outputBand: index }
            : {}),
          ...(typeof raw.input === 'string' ? { inputCondition: raw.input } : {}),
        };
        rows.push(
          displayRow('raw-fees:' + key + ':' + index, key, amount, currency, unit, rowConditions),
        );
      });
    }
  }
  return rows;
}

function paidTierRows(sheet, prefix, currency, sourceUnit, units, conditions) {
  const { next, expires, validThrough = expires, ...prices } = sheet;
  const activeConditions = validThrough ? { ...conditions, validThrough } : conditions;
  const current = costDisplayRows(prices, sourceUnit, currency, activeConditions, prefix);
  const scheduled = next
    ? costDisplayRows(
        next,
        sourceUnit,
        currency,
        {
          ...conditions,
          ...(validThrough ? { effectiveAfter: validThrough } : {}),
          priceState: 'announced',
        },
        prefix + ':next',
      )
    : [];
  return [...current, ...scheduled].map((row) => ({
    ...row,
    unit: units?.[row.usageKey] ?? row.unit,
  }));
}

function conditionFeeRows(conditions, currency, referenceOnly) {
  const fees = [];
  const applicability = {};
  for (const [key, value] of Object.entries(conditions)) {
    if (value?.unit && (typeof value.amount === 'number' || Array.isArray(value.rates))) {
      fees.push([key, value]);
    } else {
      applicability[key] = value;
    }
  }
  return fees.flatMap(([key, fee]) => {
    const { amount, unit, currency: feeCurrency, rates, announcedPrice, ...qualifiers } = fee;
    const sourceCurrency = feeCurrency ?? currency;
    const context = {
      ...applicability,
      ...qualifiers,
      ...(referenceOnly && { referenceFee: true }),
    };
    if (!rates) {
      const id = 'condition-fee:' + key;
      const rows = [
        displayRow(id, key, amount, sourceCurrency, unit, {
          ...context,
          ...(announcedPrice?.through && { validThrough: announcedPrice.through }),
        }),
      ];
      if (Number.isFinite(announcedPrice?.amount)) {
        rows.push(
          displayRow(
            id + ':next',
            key,
            announcedPrice.amount,
            announcedPrice.currency ?? sourceCurrency,
            unit,
            {
              ...context,
              priceState: 'announced',
              ...(announcedPrice.starts && { effectiveAt: announcedPrice.starts }),
            },
          ),
        );
      }
      return rows;
    }
    return rates.map((rate, index) =>
      displayRow('condition-fee:' + key + ':' + index, key, rate, sourceCurrency, unit, {
        ...context,
        ...(key === 'separateExplicitCacheStorage' ? { cacheMode: 'explicit' } : {}),
        ...(conditions.inputBands?.[index] ? { inputBand: conditions.inputBands[index] } : {}),
      }),
    );
  });
}

const imageTokenUsage = new Map([
  ['text input', 'input'],
  ['cached text input', 'cache_read'],
  ['image input', 'input_image'],
  ['cached image input', 'cache_read_image'],
  ['image output', 'output_image'],
]);

function reconcileImageFees(costRows, fees, direct) {
  const remaining = new Map(costRows.map((row) => [row.rowId, row]));
  return fees.filter((fee) => {
    const usageKey =
      direct && fee.usageKey === 'image output' ? 'output' : imageTokenUsage.get(fee.usageKey);
    if (!usageKey) return true;
    const rate = remaining.get('cost:' + usageKey);
    const { condition, ...scope } = fee.conditions;
    if (!rate || rateIdentity(rate) !== rateIdentity({ ...fee, usageKey, conditions: scope }))
      throw Error('OpenAI image token fee conflicts with base rate: ' + fee.usageKey);
    remaining.delete(rate.rowId);
    if (condition !== undefined) rate.conditions = fee.conditions;
    return false;
  });
}

function displayRowsFor(quote) {
  const source = quote.originalQuote;
  const conditions = structuredConditions(source?.conditions ?? quote.conditions);
  const currency = quote.sourceCurrency ?? source?.currency;
  // The fixed upstream CostFamilyCells schema declares token rates per million,
  // even when adaptPrice cannot classify or compile the complete sheet.
  const unit =
    quote.sourceUnit ?? source?.unit ?? (quote.upstreamReportedCost ? 'per_million_tokens' : null);
  if (source?.kind === 'task' || quote.outputKind === 'task-model')
    return taskDisplayRows(quote.sourcePrice, conditions);
  const rawRows = source?.raw
    ? paidTierRows(source.raw, 'raw', currency, unit, source.otherTierUnits, conditions)
    : [];
  const fees = feeDisplayRows(
    source?.fees,
    'fees',
    source?.raw?.expires ? { ...conditions, validThrough: source.raw.expires } : conditions,
  );
  const preferRaw = Boolean(source?.raw?.tiers?.length);
  const rawIdentities = new Set(rawRows.map(rateIdentity));
  const rows = [];
  if (source?.cost) rows.push(...costDisplayRows(source.cost, unit, currency, conditions));
  const direct = source?.priceList === 'OpenAI direct Images API / Standard / raster';
  const itemizedRows =
    source?.provider === 'openai' &&
    (direct || source.priceList === 'Standard / image-token price list')
      ? reconcileImageFees(rows, fees, direct)
      : fees;
  // Keep a threshold series together so its ordinary and higher rates share one scope.
  rows.push(
    ...itemizedRows.filter((fee) => !preferRaw || !rawIdentities.has(itemizedRateIdentity(fee))),
  );
  if (source?.candidateCost) {
    const itemizedRates = new Set(rows.map(rateIdentity));
    rows.push(
      ...costDisplayRows(source.candidateCost, unit, currency, conditions, 'candidate-cost').filter(
        (row) => !itemizedRates.has(rateIdentity(row)),
      ),
    );
  }
  if (source?.tools) rows.push(...feeDisplayRows(source.tools, 'tools', conditions));
  const inputImage = source?.inputImageEquivalent;
  if (Number.isFinite(inputImage?.publishedApproxUSD)) {
    rows.push({
      ...displayRow(
        'image-input-equivalent',
        'image_input_equivalent',
        inputImage.publishedApproxUSD,
        'USD',
        'per_image',
        { ...conditions, inputTokens: inputImage.tokens },
      ),
      approximate: true,
    });
  }
  for (const [index, equivalent] of (source?.imageOutputEquivalents ?? []).entries()) {
    const { publishedApproxUSD, resolution, outputTokens } = equivalent;
    if (Number.isFinite(publishedApproxUSD)) {
      rows.push({
        ...displayRow(
          'image-output-equivalent:' + index,
          'image_output_equivalent',
          publishedApproxUSD,
          'USD',
          'per_image',
          { ...conditions, resolution, outputTokens },
        ),
        approximate: true,
      });
    }
  }

  const itemizedIdentities = new Set(itemizedRows.map(itemizedRateIdentity));
  rows.push(...rawRows.filter((row) => preferRaw || !itemizedIdentities.has(rateIdentity(row))));
  for (const [serviceTier, sheet] of Object.entries(source?.otherPaidTiers ?? {}))
    rows.push(
      ...paidTierRows(sheet, 'service:' + serviceTier, currency, unit, source.otherTierUnits, {
        ...conditions,
        serviceTier,
      }),
    );
  const ancillaryFees = conditionFeeRows(conditions, currency, Boolean(source));
  if (rows.length) return [...rows, ...ancillaryFees];
  const value = quote.displaySourcePrice ?? quote.sourcePrice;
  if (Array.isArray(value))
    return [...rawFeeArrayRows(value, unit, currency, conditions), ...ancillaryFees];
  if (source?.rawFees) return [...rawFeeObjectRows(value, currency, conditions), ...ancillaryFees];
  const genericRows = [...costDisplayRows(value, unit, currency, conditions), ...ancillaryFees];
  return quote.originalCurrencyEligible === false
    ? genericRows.map((row) => ({ ...row, cnyAmount: null, cnyCurrency: null }))
    : genericRows;
}

function collectChargeAmounts(value, amounts = []) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    amounts.push(value);
    return amounts;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectChargeAmounts(item, amounts);
    return amounts;
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (['size', 'maxInput', 'maxOutput', 'minOutput', 'type'].includes(key)) continue;
      collectChargeAmounts(item, amounts);
    }
  }
  return amounts;
}

function hasSourcePriceKey(value, key) {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasSourcePriceKey(item, key));
  if (typeof value[key] === 'number' && Number.isFinite(value[key])) return true;
  return Object.values(value).some((item) => hasSourcePriceKey(item, key));
}

function validateEvidenceSource(source, label) {
  if (
    !source?.url?.startsWith('https://') ||
    !/^[0-9a-f]{64}$/.test(source.sha256 ?? '') ||
    !/^\d{4}-\d{2}-\d{2}$/.test(source.checkedAt ?? '')
  )
    throw Error('Invalid regional display policy evidence source: ' + label);
}

export function matchRegionalBlockedQuote(policy, providerId, modelId, endpoint, quoteId) {
  const entries = policy?.regionalDisplayPolicy?.blockedQuotes ?? [];
  const match = entries.find(
    (entry) =>
      entry.providerId === providerId &&
      entry.modelId === modelId &&
      entry.quoteId === quoteId,
  );
  if (!match) return null;
  if ((match.endpoint ?? null) !== (endpoint ?? null))
    throw Error('Regional display block endpoint mismatch: ' + providerId + '/' + modelId);
  if (typeof match.reason !== 'string' || !match.reason)
    throw Error('Missing regional display block reason: ' + providerId + '/' + modelId);
  if (typeof match.unblockCriteria !== 'string' || !match.unblockCriteria)
    throw Error('Missing regional display unblockCriteria: ' + providerId + '/' + modelId);
  validateEvidenceSource(match.evidence, providerId + '/' + modelId);
  return match;
}

function regionalDisplayBlockReason(policy, quote) {
  const block = matchRegionalBlockedQuote(
    policy,
    quote?.providerId,
    quote?.modelId,
    quote?.endpoint ?? null,
    quote?.quoteId,
  );
  return block ? 'regional-display-blocked:' + block.reason : null;
}

function findVerifiedZeroEntry(policy, providerId, modelId, quoteId) {
  const entries = policy?.regionalDisplayPolicy?.verifiedZeroQuotes ?? [];
  const match = entries.find(
    (entry) =>
      entry.providerId === providerId &&
      entry.modelId === modelId &&
      entry.quoteId === quoteId,
  );
  if (!match) return null;
  validateEvidenceSource(match.source, providerId + '/' + modelId);
  if (
    match.conditions?.listedFeeClass !== 'free' ||
    match.conditions?.cachedInputStorage !== 'listed-free'
  )
    throw Error('Invalid regional display verified-zero conditions: ' + providerId + '/' + modelId);
  if (
    !['USD', 'CNY'].includes(match.sourceCurrency) ||
    typeof match.sourceUnit !== 'string' ||
    !match.sourceUnit ||
    !match.sourcePrice ||
    typeof match.sourcePrice !== 'object' ||
    Array.isArray(match.sourcePrice)
  )
    throw Error('Invalid regional display verified-zero shape: ' + providerId + '/' + modelId);
  const priceEntries = Object.entries(match.sourcePrice);
  if (
    priceEntries.length === 0 ||
    !priceEntries.every(([, value]) => typeof value === 'number' && value === 0)
  )
    throw Error('Verified-zero policy must bind non-empty all-zero rates: ' + providerId + '/' + modelId);
  return match;
}

function matchesVerifiedZeroQuote(entry, upstreamPrice) {
  if (!entry || !upstreamPrice) return false;
  if ((entry.endpoint ?? null) !== (upstreamPrice.endpoint ?? null)) return false;
  if (entry.sourceCurrency !== upstreamPrice.sourceCurrency) return false;
  if (entry.sourceUnit !== upstreamPrice.sourceUnit) return false;
  if (canonical(entry.sourcePrice) !== canonical(upstreamPrice.sourcePrice)) return false;
  return true;
}

const BILLING_VAR_TO_FIELD = {
  p: 'input',
  cr: 'cache_read',
  cc: 'cache_write',
  cc1h: 'cache_write_1h',
  cc12h: 'cache_write_12h',
  img: 'input_image',
  img_cr: 'cache_read_image',
  ai: 'input_audio',
  c: 'output',
  img_o: 'output_image',
  ao: 'output_audio',
};

const DERIVED_BILLING_VARS = new Set(['cc1h', 'cc12h']);

function scaleRate(value, multiplier) {
  return Number((value * multiplier).toPrecision(12));
}

function collectCostSegments(cost) {
  if (!cost || typeof cost !== 'object') return null;
  const pick = (source) => {
    const out = {};
    for (const [key, value] of Object.entries(source ?? {})) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) out[key] = value;
    }
    return out;
  };
  const byStart = new Map([[0, pick(cost)]]);
  const tiers = Array.isArray(cost.tiers) ? cost.tiers : [];
  if (tiers.length > 0) {
    if (cost.context_over_200k && typeof cost.context_over_200k === 'object') return null;
    for (const tier of tiers) {
      const size = tier?.tier?.size;
      const comparison = tier?.tier?.comparison;
      if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return null;
      const lo = comparison === 'gte' ? size - 1 : size;
      if (lo <= 0 || byStart.has(lo)) return null;
      byStart.set(lo, pick(tier));
    }
  } else if (cost.context_over_200k && typeof cost.context_over_200k === 'object') {
    byStart.set(200_000, pick(cost.context_over_200k));
  }
  return [...byStart].map(([lo, cells]) => ({ lo, cells })).sort((a, b) => a.lo - b.lo);
}

function segmentOriginAt(segments, field, start) {
  let origin = null;
  for (const segment of segments) {
    if (segment.lo > start) break;
    if (segment.cells[field] !== undefined) origin = { lo: segment.lo, value: segment.cells[field] };
  }
  return origin;
}

function rowStartLo(row) {
  const tier = row?.tier ?? row?.conditions?.tier ?? null;
  if (tier && typeof tier.size === 'number' && tier.size > 0) {
    return tier.comparison === 'gte' ? tier.size - 1 : tier.size;
  }
  if (typeof row?.rowId === 'string' && row.rowId.includes(':context_over_200k:')) {
    return 200_000;
  }
  return 0;
}

function parseTierLeaf(branch) {
  const trimmed = branch.trim().replace(/^\((.*)\)$/, '$1').trim();
  const match = /^tier\("([^"]+)",\s*([^()]+)\)$/.exec(trimmed);
  if (!match) return null;
  const [, tierName, body] = match;
  const parts = body.split('+').map((part) => part.trim());
  const terms = [];
  const seen = new Set();
  for (const part of parts) {
    const termMatch = /^([a-z][a-z0-9_]*)\s*\*\s*(\d+(?:\.\d+)?)$/.exec(part);
    if (!termMatch) return null;
    const variable = termMatch[1];
    const coeff = Number(termMatch[2]);
    if (!Number.isFinite(coeff) || coeff < 0 || seen.has(variable)) return null;
    seen.add(variable);
    terms.push({ variable, coeff });
  }
  return terms.length > 0 ? { tierName, terms } : null;
}

function parseBillingExpression(expr) {
  if (typeof expr !== 'string' || !expr.trim()) return null;
  const trimmed = expr.trim();
  const fixedMatch = /^fixed\((\d+(?:\.\d+)?)\)$/.exec(trimmed);
  if (fixedMatch) {
    const amount = Number(fixedMatch[1]);
    return Number.isFinite(amount) && amount >= 0 ? { kind: 'fixed', amount } : null;
  }
  const thresholds = [];
  const leaves = [];
  let rest = trimmed;
  while (true) {
    const ternary = /^len\s*<=\s*(\d+)\s*\?\s*(tier\("[^"]+",\s*[^()]+\))\s*:\s*(.+)$/.exec(rest);
    if (!ternary) break;
    const threshold = Number(ternary[1]);
    const leaf = parseTierLeaf(ternary[2]);
    if (!Number.isFinite(threshold) || threshold <= 0 || !leaf) return null;
    thresholds.push(threshold);
    leaves.push(leaf);
    rest = ternary[3].trim();
  }
  const finalLeaf = parseTierLeaf(rest);
  if (!finalLeaf) return null;
  leaves.push(finalLeaf);
  return { kind: 'tiered', thresholds, leaves };
}

function hasValidEvidence(evidence) {
  return Boolean(
    evidence?.url?.startsWith('https://') &&
      /^[0-9a-f]{64}$/.test(evidence.sha256 ?? '') &&
      /^\d{4}-\d{2}-\d{2}$/.test(evidence.checkedAt ?? ''),
  );
}

function hasReconciledBillingTerms(quote, rowsFor = displayRowsFor, fields = BILLING_VAR_TO_FIELD) {
  const parsed = parseBillingExpression(quote.billing_expr);
  if (!parsed) return false;
  const factor = quote.sourceCurrency === 'USD' ? 7 : quote.sourceCurrency === 'CNY' ? 1 : null;
  if (!factor) return false;
  const rows = rowsFor(quote);

  if (parsed.kind === 'fixed') {
    if (quote.sourceUnit !== 'per_image') return false;
    const imageRows = rows.filter((row) => row.unit === 'per_image');
    return (
      imageRows.length === 1 &&
      imageRows[0].currency === quote.sourceCurrency &&
      imageRows[0].cnyAmount === parsed.amount &&
      scaleRate(imageRows[0].amount, factor) === parsed.amount
    );
  }

  if (quote.sourceUnit !== 'per_million_tokens') return false;
  const srcSegments = collectCostSegments(quote.sourcePrice);
  const cnySegments = collectCostSegments(quote.cnyCost);
  if (!srcSegments || !cnySegments) return false;
  const srcThresholds = srcSegments.map((s) => s.lo).filter((lo) => lo > 0);
  const cnyThresholds = cnySegments.map((s) => s.lo).filter((lo) => lo > 0);
  if (
    canonical(srcThresholds) !== canonical(cnyThresholds) ||
    canonical(cnyThresholds) !== canonical(parsed.thresholds) ||
    parsed.leaves.length !== cnyThresholds.length + 1
  )
    return false;

  // Index display rows by (usageKey, unit, tierStartLo); reject duplicate/conflicting rows in the same tier.
  const rowsByKey = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.usageKey, row.unit, rowStartLo(row)]);
    if (rowsByKey.has(key)) return false;
    rowsByKey.set(key, row);
  }

  const starts = [0, ...cnyThresholds];
  const validEvidence = hasValidEvidence(quote.tariffEvidence);
  const derivedMultipliers = quote.conditions?.derivedMultipliers ?? null;
  const reconciledRowKeys = new Set();

  for (let i = 0; i < parsed.leaves.length; i++) {
    const start = starts[i];
    const leafVars = new Set();

    // Forward check: every formula term must reconcile against exact segment rate & tier-scoped display row.
    for (const { variable, coeff } of parsed.leaves[i].terms) {
      const field = fields[variable];
      if (!field) return false;
      leafVars.add(variable);
      const srcOrigin = segmentOriginAt(srcSegments, field, start);
      const cnyOrigin = segmentOriginAt(cnySegments, field, start);
      if (srcOrigin && cnyOrigin) {
        if (
          srcOrigin.lo !== cnyOrigin.lo ||
          coeff !== cnyOrigin.value ||
          scaleRate(srcOrigin.value, factor) !== cnyOrigin.value
        )
          return false;
        const rowKey = JSON.stringify([field, quote.sourceUnit, srcOrigin.lo]);
        const row = rowsByKey.get(rowKey);
        if (
          !row ||
          row.currency !== quote.sourceCurrency ||
          row.amount !== srcOrigin.value ||
          row.cnyAmount !== coeff
        )
          return false;
        reconciledRowKeys.add(rowKey);
        continue;
      }
      if (srcOrigin || cnyOrigin) return false;
      if (!DERIVED_BILLING_VARS.has(variable)) return false;
      const multiplier = derivedMultipliers?.[field];
      const inputSrc = segmentOriginAt(srcSegments, 'input', start);
      const inputCny = segmentOriginAt(cnySegments, 'input', start);
      if (
        !validEvidence ||
        typeof multiplier !== 'number' ||
        !Number.isFinite(multiplier) ||
        multiplier <= 0 ||
        !inputSrc ||
        !inputCny ||
        inputSrc.lo !== inputCny.lo ||
        coeff !== scaleRate(inputCny.value, multiplier)
      )
        return false;
      const expectedSrc = scaleRate(inputSrc.value, multiplier);
      const rowKey = JSON.stringify([field, quote.sourceUnit, inputSrc.lo]);
      const row = rowsByKey.get(rowKey);
      if (
        !row ||
        row.currency !== quote.sourceCurrency ||
        row.amount !== expectedSrc ||
        row.cnyAmount !== coeff
      )
        return false;
      reconciledRowKeys.add(rowKey);
    }

    // Reverse check: every applicable billable field defined up to this tier must be present in the leaf.
    for (const [variable, field] of Object.entries(fields)) {
      const srcOrigin = segmentOriginAt(srcSegments, field, start);
      const cnyOrigin = segmentOriginAt(cnySegments, field, start);
      if ((srcOrigin || cnyOrigin) && !leafVars.has(variable)) return false;
    }
  }

  // Ensure no billable display row was left unrepresented by the formula.
  const billable = new Set(Object.values(fields));
  for (const [key, row] of rowsByKey) {
    if (billable.has(row.usageKey) && !reconciledRowKeys.has(key)) return false;
  }

  return true;
}

function hasCompleteRegionalUpstreamQuote(quote, rowsFor = displayRowsFor) {
  if (!quote || typeof quote !== 'object') return false;
  if (quote.status !== 'eligible') return false;
  if (quote.outputKind !== 'model') return false;
  if (quote.originalCurrencyEligible !== true) return false;
  if (!['USD', 'CNY'].includes(quote.sourceCurrency)) return false;
  if (!quote.sourcePrice || typeof quote.sourcePrice !== 'object') return false;
  if (typeof quote.sourceUnit !== 'string' || !quote.sourceUnit) return false;
  if (!quote.cnyCost || typeof quote.cnyCost !== 'object') return false;
  if (typeof quote.billing_expr !== 'string' || !quote.billing_expr) return false;
  return hasDisplayRate(rowsFor(quote));
}

export function evaluateRegionalUpstreamDisplay({
  providerId,
  modelId,
  domestic,
  status,
  reason,
  endpoint,
  upstreamPrice,
  selectedQuote,
  globalSelected,
  hasSameProviderOfficialModelQuote = false,
  policy,
  rowsFor = displayRowsFor,
}) {
  if (selectedQuote) return { eligible: false, blockReason: null, verifiedZero: null };
  if (domestic !== false) return { eligible: false, blockReason: null, verifiedZero: null };
  if (status !== 'not-selected') return { eligible: false, blockReason: null, verifiedZero: null };
  if (!REGIONAL_DISPLAY_ALLOWED_REASONS.has(reason))
    return { eligible: false, blockReason: null, verifiedZero: null };
  if (reason === 'explicit-official-price-selected') {
    if (!globalSelected?.providerId || globalSelected.providerId === providerId)
      return { eligible: false, blockReason: null, verifiedZero: null };
  }
  if (!upstreamPrice) return { eligible: false, blockReason: null, verifiedZero: null };
  if (
    upstreamPrice.providerId !== providerId ||
    upstreamPrice.modelId !== modelId ||
    upstreamPrice.quoteId !==
      'upstream:' + providerId + ':' + modelId + ':' + (upstreamPrice.sourceCurrency ?? 'unknown')
  )
    return { eligible: false, blockReason: null, verifiedZero: null };
  if (endpoint !== undefined && (upstreamPrice.endpoint ?? null) !== (endpoint ?? null))
    return { eligible: false, blockReason: null, verifiedZero: null };
  if (!hasCompleteRegionalUpstreamQuote(upstreamPrice, rowsFor))
    return { eligible: false, blockReason: null, verifiedZero: null };

  // R3 Guard 1: Same-provider official model quote record exists.
  if (hasSameProviderOfficialModelQuote) {
    return {
      eligible: false,
      blockReason: 'regional-display-blocked:same-provider-official-quote',
      verifiedZero: null,
    };
  }

  // R3 Guard 4: Explicit regional-display-only policy block.
  const blocked = matchRegionalBlockedQuote(
    policy,
    providerId,
    modelId,
    upstreamPrice.endpoint ?? null,
    upstreamPrice.quoteId,
  );
  if (blocked) {
    return {
      eligible: false,
      blockReason: 'regional-display-blocked:' + blocked.reason,
      verifiedZero: null,
    };
  }

  // R3 Guard 2 & Confirmation F: Unverified zero-value charge guard + bound verified-zero shape.
  const amounts = collectChargeAmounts(upstreamPrice.sourcePrice);
  const hasZero = amounts.some((amount) => amount === 0);
  const verifiedEntry = findVerifiedZeroEntry(policy, providerId, modelId, upstreamPrice.quoteId);
  let verifiedZero = null;
  if (hasZero || verifiedEntry) {
    const allZero = amounts.length > 0 && amounts.every((amount) => amount === 0);
    if (!allZero || !verifiedEntry || !matchesVerifiedZeroQuote(verifiedEntry, upstreamPrice)) {
      return {
        eligible: false,
        blockReason: 'regional-display-blocked:unverified-zero-charge',
        verifiedZero: null,
      };
    }
    verifiedZero = verifiedEntry;
  }

  // R3 Guard 3: Every billing expression term, tier, amount, unit, and display row must reconcile.
  if (!hasReconciledBillingTerms(upstreamPrice, rowsFor)) {
    return {
      eligible: false,
      blockReason: 'regional-display-blocked:unverified-derived-billing-term',
      verifiedZero: null,
    };
  }

  return { eligible: true, blockReason: null, verifiedZero };
}

export function isRegionalUpstreamDisplayEligible(options) {
  return evaluateRegionalUpstreamDisplay(options).eligible;
}

function verifiedInputBands(cost, bands) {
  const segments = collectCostSegments(cost);
  if (!segments) return false;
  if (bands == null) return segments.length === 1;
  return (
    Array.isArray(bands) &&
    bands.length === segments.length &&
    bands.every(
      ({ lower, upper }, i) =>
        lower === segments[i].lo &&
        Number.isSafeInteger(upper) &&
        upper > lower &&
        (i === bands.length - 1 || upper === segments[i + 1].lo),
    )
  );
}

function hasVerifiedMoonshotCacheWrites(quote) {
  const terms = quote.originalQuote.conditions;
  const price = quote.sourcePrice;
  const supplemental = quote.source?.supplemental;
  return (
    quote.providerId === 'moonshotai' &&
    Array.isArray(supplemental) &&
    [
      'https://platform.kimi.ai/docs/guide/context-caching.md',
      'https://platform.kimi.ai/docs/api/chat.md',
    ].every((url) => {
      const matches = supplemental.filter((evidence) => evidence?.url === url);
      return matches.length === 1 && hasValidEvidence(matches[0]);
    }) &&
    terms?.cacheMode === 'implicit' &&
    price.cache_write > 0 &&
    price.cache_write_1h > 0 &&
    price.cache_write_12h == null &&
    canonical(terms.cacheWriteTtlSeconds) === canonical({ cache_write: 300, cache_write_1h: 3600 }) &&
    terms.defaultCacheTtlSeconds === 300 &&
    terms.cacheWriteIncludedInInput === false &&
    terms.cacheHitRenewsTtl === true &&
    terms.chargeWriteOnCacheHit === false &&
    terms.cacheEntryTtlLocked === true &&
    terms.cacheTtlTiersIndependent === true &&
    terms.cacheWriteWholeBlocksOnly === true &&
    terms.inputCacheChargesMutuallyExclusive === true
  );
}

function reviewedZaiPrices(approval, trustedEvidence) {
  const prices = new Map();
  for (const [sha256, { body, shapeSha256 }] of Object.entries(approval.reviewedPricingResponses ?? {})) {
    const receipt = trustedEvidence?.get(sha256);
    if (
      receipt?.shapeSha256 !== shapeSha256 ||
      typeof body !== 'string' ||
      createHash('sha256').update(body).digest('hex') !== sha256 ||
      zaiPricingShapeSha256(Buffer.from(body)) !== shapeSha256
    )
      throw Error('Unverified official display tariff evidence: ' + sha256);
    prices.set(sha256, {
      rates: readZaiStandardPrices(Buffer.from(body), shapeSha256),
      sources: receipt.sources,
    });
  }
  return prices;
}

const ZAI_SOURCE_FIELDS = new Set(['url', 'sha256', 'checkedAt']);
function hasZaiSourceFields(source) {
  return Boolean(
    source &&
      Object.keys(source).every((key) => key === 'supplemental' || ZAI_SOURCE_FIELDS.has(key)) &&
      Array.isArray(source.supplemental) &&
      source.supplemental.every((entry) =>
        entry && Object.keys(entry).every((key) => ZAI_SOURCE_FIELDS.has(key)),
      ),
  );
}

function matchesZaiSource(actual, expected) {
  if (
    !hasValidEvidence(actual) ||
    !hasValidEvidence(expected) ||
    !hasZaiSourceFields(actual) ||
    !hasZaiSourceFields(expected)
  ) return false;
  const supplemental = actual.supplemental;
  const reviewed = expected.supplemental;
  return (
    actual.url === ZAI_STANDARD_PRICING_URL &&
    actual.url === expected.url &&
    actual.sha256 === expected.sha256 &&
    actual.checkedAt === expected.checkedAt &&
    Array.isArray(supplemental) &&
    Array.isArray(reviewed) &&
    supplemental.length === ZAI_STANDARD_SUPPLEMENTAL.length &&
    reviewed.length === ZAI_STANDARD_SUPPLEMENTAL.length &&
    ZAI_STANDARD_SUPPLEMENTAL.every(({ url, sha256 }) => {
      const actualMatches = supplemental.filter((evidence) => evidence?.url === url);
      const expectedMatches = reviewed.filter((evidence) => evidence?.url === url);
      return (
        actualMatches.length === 1 &&
        expectedMatches.length === 1 &&
        hasValidEvidence(actualMatches[0]) &&
        hasValidEvidence(expectedMatches[0]) &&
        actualMatches[0].sha256 === sha256 &&
        expectedMatches[0].sha256 === sha256 &&
        actualMatches[0].checkedAt === expectedMatches[0].checkedAt
      );
    })
  );
}

// These tariffs publish only independently verified rates and structured conditions.
const ZAI_STANDARD_RECORD_FIELDS = new Set([
  'conditions', 'cost', 'currency', 'endpoint', 'id', 'model', 'officialServiceTier',
  'origin', 'priceList', 'provider', 'required', 'source', 'unit',
]);

function hasVerifiedZaiAutomaticCache(quote, approval, zaiPrices) {
  const terms = quote.originalQuote.conditions;
  const expectedRates = approval.sourcePriceByModel?.[quote.modelId];
  const evidence = zaiPrices.get(quote.source?.sha256);
  const evidencedRates = evidence?.rates.get(quote.quoteId)?.sourcePrice;
  return (
    Object.keys(quote.originalQuote).every((key) => ZAI_STANDARD_RECORD_FIELDS.has(key)) &&
    quote.endpoint === 'https://api.z.ai/api/paas/v4' &&
    quote.originalQuote.priceList === ZAI_STANDARD_PRICE_LIST &&
    quote.originalQuote.officialServiceTier === 'standard' &&
    quote.originalQuote.origin === 'foreign' &&
    quote.sourceCurrency === 'USD' &&
    quote.sourceUnit === 'per_million_tokens' &&
    canonical(terms) ===
      canonical({
        region: 'International',
        cacheMode: 'implicit',
        cacheWriteIncludedInInput: true,
      }) &&
    canonical(Object.keys(quote.sourcePrice).sort()) ===
      canonical(['cache_read', 'input', 'output']) &&
    Object.values(quote.sourcePrice).every((amount) => amount > 0) &&
    canonical(quote.sourcePrice) === canonical(expectedRates) &&
    canonical(quote.sourcePrice) === canonical(evidencedRates) &&
    evidence.sources.some((source) => matchesZaiSource(quote.originalQuote.source, source)) &&
    matchesZaiSource(quote.originalQuote.source, approval.reviewedSourceByModel?.[quote.modelId])
  );
}

// The thinking and ordinary branches share the same input tiers, but use different output rates.
function verifiedOfficialFormula(quote, rowsFor, approval, zaiPrices) {
  const rows = rowsFor(quote);
  const supported = new Set([...Object.values(BILLING_VAR_TO_FIELD), 'reasoning']);
  if (!rows.length || rows.some((row) => !supported.has(row.usageKey) || !(row.amount > 0)))
    return false;
  const terms = quote.originalQuote.conditions;
  const moonshotCacheWrites = hasVerifiedMoonshotCacheWrites(quote);
  const zaiAutomaticCache = isZaiStandardQuote(quote.providerId, quote.modelId, quote.quoteId);
  if (zaiAutomaticCache && !hasVerifiedZaiAutomaticCache(quote, approval, zaiPrices)) return false;
  if (!verifiedInputBands(quote.sourcePrice, terms?.inputBands)) return false;
  if (
    terms?.cacheMode === 'explicit' &&
    (!(terms.cacheWriteTtlSeconds > 0) ||
      typeof terms.cacheHitRenewsTtl !== 'boolean' ||
      !quote.sourcePrice.cache_write)
  )
    return false;
  if (
    terms?.cacheMode === 'implicit' &&
    !moonshotCacheWrites &&
    !zaiAutomaticCache &&
    (!terms.cacheWriteIncludedInInput || !terms.cacheTtl || quote.sourcePrice.cache_write != null)
  )
    return false;
  if (
    (terms?.cacheMode || quote.sourcePrice.cache_read != null) &&
    (!['explicit', 'implicit'].includes(terms?.cacheMode) ||
      !(quote.sourcePrice.cache_read > 0) ||
      (!moonshotCacheWrites && !zaiAutomaticCache && !(terms.cacheMinimumInputTokens > 0)))
  )
    return false;
  const toggle = quote.originalQuote.thinkingToggle;
  if (!toggle)
    return (
      !rows.some((row) => row.usageKey === 'reasoning') && hasReconciledBillingTerms(quote, rowsFor)
    );
  const condition = quote.originalQuote.conditions?.thinkingToggle;
  if (
    toggle.param !== 'enable_thinking' ||
    toggle.value !== true ||
    condition?.param !== toggle.param ||
    condition.value !== toggle.value
  )
    return false;
  const branches = /^param\("enable_thinking"\) == true \? \((.+)\) : \((.+)\)$/.exec(
    quote.billing_expr,
  );
  return Boolean(
    branches &&
      hasReconciledBillingTerms({ ...quote, billing_expr: branches[1] }, rowsFor, {
        ...BILLING_VAR_TO_FIELD,
        c: 'reasoning',
      }) &&
      hasReconciledBillingTerms({ ...quote, billing_expr: branches[2] }, rowsFor),
  );
}

function allowsOfficialDisplay(model) {
  // Missing upstream amounts do not invalidate an independently verified official price.
  if (model?.status === 'missing')
    return model.reason === 'missing-cost' || model.reason === 'missing-original-CNY';
  return (
    model?.status === 'not-selected' &&
    (REGIONAL_DISPLAY_ALLOWED_REASONS.has(model.reason) ||
      model.reason === 'official-price-not-selected')
  );
}

// A display approval names one exact tariff. Never promote the first ready record or
// fall back to another endpoint, service or cache mode when that tariff is unavailable.
function officialDisplayPrimaries(policy, quotes, expressions, upstream, models, rowsFor, zaiPricingEvidence) {
  const approved = new Map();
  const seen = new Set();
  for (const approval of policy.regionalDisplayPolicy?.officialPrimaries ?? []) {
    const { providerId, endpoint, priceList, conditions, byModel } = approval;
    const zaiPrices = providerId === 'zai' ? reviewedZaiPrices(approval, zaiPricingEvidence) : undefined;
    for (const [modelId, quoteId] of Object.entries(byModel)) {
      const key = identity(providerId, modelId);
      if (seen.has(key)) throw Error('Multiple official display approvals for ' + key);
      seen.add(key);
      if (!allowsOfficialDisplay(models.get(key))) continue;
      const quote = quotes.get(quoteId);
      const source = quote?.originalQuote;
      const domestic = domesticProviders.has(providerId);
      if (
        !endpoint ||
        upstream[providerId]?.api !== endpoint ||
        quote?.providerId !== providerId ||
        quote.modelId !== modelId ||
        source?.endpoint !== endpoint ||
        source.id !== quoteId ||
        !priceList ||
        source.priceList !== priceList ||
        source.officialServiceTier !== approval.officialServiceTier ||
        (source.officialRegion ?? source.conditions?.region) !== conditions?.region ||
        !conditions ||
        Object.entries(conditions).some(([name, value]) => source.conditions?.[name] !== value) ||
        source.origin !== (domestic ? 'domestic' : 'foreign') ||
        source.currency !== (domestic ? 'CNY' : 'USD') ||
        source.unit !== 'per_million_tokens'
      )
        throw Error('Official display identity mismatch for ' + key);
      if (
        quote.selected ||
        quote.status !== 'ready' ||
        quote.outputKind !== 'model' ||
        userHiddenReason(source) ||
        quote.sourceUnit !== 'per_million_tokens' ||
        matchRegionalBlockedQuote(policy, providerId, modelId, endpoint, quoteId)
      ) {
        if (isZaiStandardQuote(providerId, modelId, quoteId))
          throw Error('Unverified official display tariff: ' + quoteId);
        continue;
      }
      if (
        source.conditions?.cacheMode === 'implicit' &&
        [...quotes.values()].some((other) => pairedCacheTariffs(other, quote))
      )
        throw Error('Explicit cache must remain primary for ' + key);
      const display = { ...quote, billing_expr: expressions.get(quoteId), unit: 'token' };
      if (
        !hasValidEvidence(quote.source) ||
        !verifiedOfficialFormula(display, rowsFor, approval, zaiPrices)
      )
        throw Error('Unverified official display tariff: ' + quoteId);
      approved.set(key, display);
    }
  }
  return approved;
}

function summaryFor(selectedQuote, status, groups) {
  if (!selectedQuote)
    return {
      kind: groups.some(({ quotes }) =>
        quotes.some(({ displayRows }) => hasDisplayRate(displayRows)),
      )
        ? 'reference-only'
        : 'unavailable',
      status,
    };
  const conditions = selectedQuote.originalQuote?.conditions ?? selectedQuote.conditions;
  if (selectedQuote.outputKind === 'task-model') {
    const rows = displayRowsFor(selectedQuote);
    const units = [...new Set(rows.map(({ unit }) => unit).filter(Boolean))].sort();
    const primaryUnit = selectedQuote.originalQuote?.display?.primaryUnit ?? null;
    if (units.length > 1 && !primaryUnit)
      return { kind: 'multiple-units', messageKey: 'multiple-billing-units', units };
    const unit = primaryUnit ?? units[0];
    if (!units.includes(unit))
      return {
        kind: 'invalid-primary-unit',
        messageKey: 'invalid-primary-billing-unit',
        primaryUnit: unit,
        units,
      };
    const unitRows = rows.filter((row) => row.unit === unit);
    const amounts = unitRows.map(({ cnyAmount }) => cnyAmount).filter(Number.isFinite);
    const resolutions = [
      ...new Set(
        unitRows
          .map((row) => row.conditions.when?.resolution ?? row.conditions.resolution)
          .filter(Boolean),
      ),
    ];
    return {
      kind: 'range',
      quoteId: selectedQuote.quoteId,
      currency: 'CNY',
      unit,
      minimum: Math.min(...amounts),
      maximum: Math.max(...amounts),
      ...(resolutions.length ? { resolutions } : {}),
      hasAdditionalUnits: units.length > 1,
      hasMoreConditions:
        Object.keys(conditions ?? {}).length > 0 ||
        units.length > 1 ||
        unitRows.some(
          (row) =>
            Object.keys(row.conditions.when ?? {}).length > 0 ||
            row.conditions.freeQuantity !== undefined,
        ),
    };
  }
  const cny = selectedQuote.cnyCost ?? {};
  if (typeof cny.per_image === 'number')
    return {
      kind: 'fixed',
      quoteId: selectedQuote.quoteId,
      currency: 'CNY',
      unit: selectedQuote.sourceUnit,
      amount: cny.per_image,
      hasMoreConditions: Boolean(conditions),
    };
  const hasTiers = Boolean(selectedQuote.sourcePrice?.tiers?.length);
  return {
    kind: hasTiers ? 'token-tiers' : 'single-token',
    quoteId: selectedQuote.quoteId,
    currency: 'CNY',
    unit: selectedQuote.sourceUnit,
    input: cny.input ?? null,
    output: cny.output ?? null,
    hasTiers,
    hasMoreConditions: hasTiers || Object.keys(conditions ?? {}).length > 0,
  };
}

function documentedFeeTerms(quote) {
  const source = quote.originalQuote ?? quote;
  if (!source) return [];
  const terms = (source.feeDeclarations ?? []).flatMap(({ field, retention, condition, note }) => {
    const minutes =
      /^(\d+)m$/.exec(retention ?? '')?.[1] ??
      (field === 'cache_write'
        ? /^(\d+)-minute explicit cache creation\b/.exec(note ?? '')?.[1]
        : undefined);
    return field && (minutes || condition)
      ? [
          {
            usageKey: field,
            ...(minutes ? { retentionMinutes: Number(minutes) } : {}),
            ...(condition ? { condition } : {}),
          },
        ]
      : [];
  });
  const seconds = source.conditions?.cacheWriteTtlSeconds;
  const durations = typeof seconds === 'number' ? { cache_write: seconds } : (seconds ?? {});
  for (const [usageKey, value] of Object.entries(durations)) {
    if (typeof value === 'number' && value > 0 && !terms.some((term) => term.usageKey === usageKey))
      terms.push({ usageKey, retentionMinutes: value / 60 });
  }
  if (!terms.some(({ usageKey }) => usageKey === 'cache_write')) {
    const minutes =
      /cache[-_]write\s*(?:=|is)\s*(\d+)(?:\s*[- ]?minutes?\b|m\b)/i.exec(
        source.description ?? '',
      )?.[1] ?? /(\d+)m\s*\/\s*\d+h writes\b/i.exec(source.reason ?? '')?.[1];
    if (minutes) terms.push({ usageKey: 'cache_write', retentionMinutes: Number(minutes) });
  }
  for (const term of cacheTermsByRecord.get(quote.source.recordSha256) ?? []) {
    if (!terms.some(({ usageKey }) => usageKey === term.usageKey)) terms.push(term);
  }
  return terms;
}

function quoteGroup(quote) {
  const displayQuote = structuredClone(quote);
  // A regionally blocked quote contributes no display rows — it stays in the
  // catalog for audit but is not shown as a purchasable rate.
  displayQuote.displayRows = quote.regionalDisplayBlocked ? [] : displayRowsFor(quote);
  const feeTerms = documentedFeeTerms(quote);
  if (feeTerms.length) displayQuote.displayFeeTerms = feeTerms;
  // Use the same reviewed seconds rate shown beside the illustrative input and output durations.
  const rate =
    quote.originalQuote?.kind === 'task' &&
    displayQuote.displayRows.find(
      ({ unit, cnyAmount, conditions }) =>
        unit === 'per_second' &&
        cnyAmount !== null &&
        conditions.basis === 'input-and-output-seconds' &&
        /^720p$/i.test(conditions.when?.resolution ?? ''),
    );
  if (rate) {
    const inputSeconds = 5;
    const outputSeconds = 10;
    displayQuote.displayExamples = [
      {
        resolution: rate.conditions.when.resolution,
        inputSeconds,
        outputSeconds,
        amount: Number((rate.cnyAmount * (inputSeconds + outputSeconds)).toPrecision(15)),
        currency: rate.cnyCurrency,
      },
    ];
  }
  return {
    groupId: 'quote:' + quote.quoteId,
    kind:
      displayQuote.displayRows.length === 0
        ? 'status'
        : quote.outputKind === 'task-model'
          ? 'task-tiers'
          : quote.outputKind === 'model-reference'
            ? 'reviewed-reference'
            : 'token-or-media',
    priceList: quote.priceList ?? null,
    endpoint: quote.endpoint ?? null,
    sourceUnit: quote.sourceUnit ?? null,
    quotes: [displayQuote],
  };
}

function hasKeyMatching(value, pattern) {
  if (Array.isArray(value)) return value.some((item) => hasKeyMatching(item, pattern));
  if (value && typeof value === 'object')
    return Object.entries(value).some(
      ([key, item]) => pattern.test(key) || hasKeyMatching(item, pattern),
    );
  return false;
}

function serviceTier(quote) {
  const value = quote.originalQuote?.officialServiceTier ?? quote.priceList ?? '';
  return /^(Standard|Batch|Flex|Fast|Ultrafast|Priority)\b/i.exec(value)?.[1].toLowerCase() ?? null;
}

function isMultimediaCharge({ usageKey, unit }) {
  return (
    /^per_(?:second|minute|count|image|song|10k_chars)$/.test(unit ?? '') ||
    /image_output_tokens|video_tokens|^[A-Z]{3}\/image$/.test(unit ?? '') ||
    /^(?:(?:input|output)_|cache_read_)(?:image|audio|video)$/.test(usageKey) ||
    /^(?:input|cacheHit)Audio$/.test(usageKey) ||
    /^(?:videoInput|audioCacheRead)$/.test(usageKey)
  );
}

function categoriesFor(status, quotes, selectedQuote) {
  const categories = new Set();
  if (['not-offered', 'deprecated', 'withdrawn', 'deferred', 'excluded'].includes(status))
    categories.add(status === 'excluded' ? 'scope-excluded' : status);
  if (!selectedQuote) categories.add('no-current-price');
  const tiers = new Set(quotes.map(serviceTier).filter(Boolean));
  if (
    tiers.size > 1 ||
    quotes.some((quote) => Object.keys(quote.originalQuote?.otherPaidTiers ?? {}).length)
  )
    categories.add('multi-service-tier');
  const endpoints = new Set(quotes.map((quote) => quote.endpoint).filter(Boolean));
  if (
    endpoints.size > 1 ||
    quotes.some(
      (quote) =>
        quote.originalQuote?.officialRegion ||
        quote.originalQuote?.region ||
        /inference_geo|\/ global|mainland|singapore|cn-beijing/i.test(quote.priceList ?? ''),
    )
  )
    categories.add('multi-region-endpoint');
  for (const quote of quotes) {
    const source = quote.originalQuote;
    if (hasKeyMatching(quote.sourcePrice, /^cache|cache_|Ttl|TTL/) || source?.cache)
      categories.add('cache-and-ttl');
    if (
      hasKeyMatching(quote.sourcePrice, /^tiers$/) ||
      hasKeyMatching(source?.rawFees?.tokenFees, /^tiers$/)
    )
      categories.add('token-tiers');
    if (quote.outputKind === 'task-model' || source?.task)
      categories.add('task-conditions').add('multimedia-usage');
    const displayRows = quote.displayRows;
    if (!quote.selected && hasDisplayRate(displayRows)) categories.add('reference-only');
    if (displayRows.some(isMultimediaCharge)) categories.add('multimedia-usage');
    for (const quoteStatus of ['pending-effective', 'withdrawn', 'deferred'])
      if (quote.status === quoteStatus) categories.add(quoteStatus);
  }
  if (
    selectedQuote &&
    !categories.has('token-tiers') &&
    selectedQuote.outputKind === 'model' &&
    isTokenUnit(selectedQuote.sourceUnit) &&
    displayRowsFor(selectedQuote).some(({ unit }) => isTokenUnit(unit))
  )
    categories.add('single-token');
  return [...categories].sort();
}

function hasNumericPrice(value) {
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasNumericPrice);
  if (value && typeof value === 'object')
    return Object.entries(value).some(
      ([key, item]) => !['size', 'maxInput', 'maxOutput'].includes(key) && hasNumericPrice(item),
    );
  return false;
}

function referenceSourcePrice(record, selected) {
  let value =
    record.cost ??
    record.candidateCost ??
    record.fees ??
    record.rawFees ??
    record.raw ??
    record.tools ??
    null;
  if (selected && isSeedanceTable(record) && value?.rows)
    value = { ...value, rows: value.rows.filter(([resolution]) => resolution === '4K') };
  return structuredClone(value);
}

function referenceQuote(record, policy, selectedQuote) {
  const sourceProviderId = reviewedProvider(record);
  const providerId = sourceProviderId
    ? (policy.providerAliases[sourceProviderId] ?? sourceProviderId)
    : null;
  const modelId = record.officialModel ?? record.model;
  const sourcePrice = referenceSourcePrice(record, selectedQuote);
  const cost = record.cost ?? record.candidateCost;
  const pending = isPendingEffective(record, policy.asOf);
  return {
    quoteId: referenceQuoteId(record),
    sourceRecordId: referenceSourceId(record),
    providerId,
    sourceProviderId,
    modelId,
    nativeKey: modelId,
    priceList:
      record.priceList ??
      (isSeedanceTable(record)
        ? 'Volcengine Ark / mainland / online'
        : record.officialServiceTier
          ? record.officialServiceTier[0].toUpperCase() + record.officialServiceTier.slice(1)
          : 'Reviewed official reference'),
    endpoint: record.endpoint ?? null,
    sourceCurrency: record.currency ?? null,
    sourcePrice,
    sourceUnit: record.unit ?? record.rawFees?.unit ?? null,
    source: { ...record.source, recordSha256: hash(record) },
    originalQuote: structuredClone(record),
    status: isSeedanceTable(record)
      ? 'validation-held'
      : pending
        ? 'pending-effective'
        : (record.status ?? 'reference-only'),
    reason: isSeedanceTable(record)
      ? 'seedance-4k-two-target-billing-cases-unverified'
      : pending
        ? 'official-price-not-yet-effective'
        : (record.reason ?? 'reviewed-reference-only'),
    ...(isSeedanceTable(record)
      ? {
          verification: {
            decision: policy.sources.seedance,
            officialPrice: true,
            modelExpressionImportEvidence: policy.sources.seedance,
            actual4kBillingVerified: false,
          },
        }
      : {}),
    conditions: structuredClone(record.conditions ?? null),
    selected: false,
    syncable: false,
    outputKind: 'model-reference',
    cnyCost: cost
      ? {
          ...convertPrice(cost, CNY_POLICY[record.currency]),
          currency: 'CNY',
        }
      : undefined,
  };
}

function sourceLedgerEntry(
  sourceType,
  sourceRecordId,
  record,
  providerId,
  modelId,
  location,
  reason,
) {
  return {
    sourceType,
    sourceRecordId,
    providerId: providerId ?? null,
    modelId: modelId ?? null,
    sourcePriceList: record.priceList ?? null,
    disposition: location ? 'displayed' : 'not-displayed',
    locations: location ? [location] : [],
    notDisplayedReason: location ? null : reason,
  };
}

/** Build locale-neutral display data after selection; no display value feeds billing. */
export function buildDisplayData({
  records,
  quotes,
  selected,
  official,
  policy,
  expressions,
  upstream,
  zaiPricingEvidence = trustedZaiPricingEvidence(null, process.env.CNY_ZAI_EVIDENCE_DIR),
}) {
  const models = [];
  const views = new Map();
  const locations = new Map();
  const referenceReasons = new Map();
  const referencesByModel = new Map();
  for (const source of official.excludedQuotes ?? []) {
    const sourceRecordId = referenceSourceId(source);
    const sourceProviderId = reviewedProvider(source);
    const providerId = sourceProviderId
      ? (policy.providerAliases[sourceProviderId] ?? sourceProviderId)
      : null;
    const modelId = source.officialModel ?? source.model ?? null;
    const current = providerId && modelId ? records.get(identity(providerId, modelId)) : null;
    let reason = null;
    if (!providerId || !modelId) reason = 'source-record-identity-incomplete';
    else if (!current) reason = 'model-not-in-current-catalog';
    else if (['not-offered', 'deprecated'].includes(current.status))
      reason = current.status === 'not-offered' ? 'model-not-offered' : 'model-deprecated';
    else if (source.routedRawStandard) reason = 'routed-model-has-no-independent-price';
    else if (userHiddenReason(source)) reason = userHiddenReason(source);
    else if (!hasNumericPrice(referenceSourcePrice(source, selected[modelId])) && !source.displayWithoutRates)
      reason = 'source-price-not-provided';
    if (reason) {
      referenceReasons.set(sourceRecordId, reason);
      continue;
    }
    const selectedQuote = selected[modelId]?.providerId === providerId ? selected[modelId] : null;
    const quote = referenceQuote(source, policy, selectedQuote);
    const key = identity(providerId, modelId);
    if (!referencesByModel.has(key)) referencesByModel.set(key, []);
    referencesByModel.get(key).push(quote);
  }

  const regionalDisplayKeys = new Set();
  const regionalBlockReasons = new Map();
  const officialPrimaries = officialDisplayPrimaries(
    policy,
    quotes,
    expressions,
    upstream,
    records,
    displayRowsFor,
    zaiPricingEvidence,
  );
  for (const record of records.values()) {
    const globalSelected = selected[record.modelId] ?? null;
    // A regionally blocked quote must not be treated as the selected display quote —
    // the block exists precisely to keep it out of the regional display.
    const selectedQuote =
      globalSelected?.providerId === record.providerId &&
      !matchRegionalBlockedQuote(
        policy,
        record.providerId,
        record.modelId,
        globalSelected?.endpoint ?? null,
        globalSelected?.quoteId,
      )
        ? globalSelected
        : null;
    const hidePrices = ['not-offered', 'deprecated'].includes(record.status);
    const sameProviderOfficialQuotes = record.quoteIds
      .map((quoteId) => quotes.get(quoteId))
      .filter(
        (quote) =>
          quote &&
          quote.outputKind !== 'tool-reference' &&
          quote.quoteId !== SEEDANCE_REFERENCE_QUOTE_ID,
      );
    const regionalEval = hidePrices
      ? { eligible: false, blockReason: null, verifiedZero: null }
      : evaluateRegionalUpstreamDisplay({
          providerId: record.providerId,
          modelId: record.modelId,
          domestic: record.domestic,
          status: record.status,
          reason: record.reason ?? null,
          endpoint: record.upstreamPrice?.endpoint ?? null,
          upstreamPrice: record.upstreamPrice,
          selectedQuote,
          globalSelected,
          hasSameProviderOfficialModelQuote: sameProviderOfficialQuotes.length > 0,
          policy,
        });
    const recordKey = identity(record.providerId, record.modelId);
    if (regionalEval.blockReason) regionalBlockReasons.set(recordKey, regionalEval.blockReason);
    const regionalUpstreamQuote = regionalEval.eligible
      ? {
          ...record.upstreamPrice,
          ...(regionalEval.verifiedZero
            ? {
                conditions: structuredClone(regionalEval.verifiedZero.conditions),
                tariffEvidence: structuredClone(regionalEval.verifiedZero.source),
              }
            : {}),
        }
      : null;
    if (regionalUpstreamQuote) regionalDisplayKeys.add(recordKey);
    const blockedRegionalReason = record.upstreamPrice
      ? regionalDisplayBlockReason(policy, {
          providerId: record.providerId,
          modelId: record.modelId,
          endpoint: record.upstreamPrice.endpoint ?? null,
          quoteId: record.upstreamPrice.quoteId,
        })
      : null;
    // The primary display quote must respect regional display blocks: a blocked
    // selected quote stays the unified selection (per ADR 0011 §42) but cannot be
    // the regional display primary.
    const primaryQuote =
      (selectedQuote &&
      !matchRegionalBlockedQuote(
        policy,
        record.providerId,
        record.modelId,
        selectedQuote?.endpoint ?? null,
        selectedQuote?.quoteId,
      )
        ? selectedQuote
        : null) ??
      officialPrimaries.get(recordKey) ??
      regionalUpstreamQuote;
    const modelQuotes = hidePrices
      ? []
      : [
          ...sameProviderOfficialQuotes.map((quote) => ({
            ...(quote.quoteId === primaryQuote?.quoteId ? primaryQuote : quote),
            endpoint: quote.originalQuote.endpoint ?? null,
            sourceRecordId: officialSourceId(quote.originalQuote),
          })),
          ...(record.upstreamPrice?.selected || regionalUpstreamQuote || blockedRegionalReason
            ? [
                {
                  ...(regionalUpstreamQuote ?? record.upstreamPrice),
                  sourceRecordId: 'upstream:' + record.upstreamPrice.quoteId,
                  // A regionally blocked quote stays in the catalog for audit but
                  // contributes no display rows — quoteGroup renders it as unavailable.
                  regionalDisplayBlocked: Boolean(blockedRegionalReason),
                },
              ]
            : []),
          ...(referencesByModel.get(recordKey) ?? []),
        ];
    modelQuotes.sort(
      (a, b) =>
        Number(b.quoteId === primaryQuote?.quoteId) -
          Number(a.quoteId === primaryQuote?.quoteId) ||
        Number(b.selected) - Number(a.selected) ||
        (a.priceList ?? '').localeCompare(b.priceList ?? '') ||
        a.quoteId.localeCompare(b.quoteId),
    );
    const groups = modelQuotes.map(quoteGroup);
    for (const group of groups) {
      if (group.kind === 'status') continue;
      for (const quote of group.quotes)
        locations.set(quote.sourceRecordId, {
          providerId: record.providerId,
          modelId: record.modelId,
          quoteId: quote.quoteId,
          groupId: group.groupId,
        });
    }
    const view = {
      schemaVersion: 1,
      providerId: record.providerId,
      modelId: record.modelId,
      status: record.status,
      reason: record.reason ?? null,
      selectedQuoteId: selectedQuote?.quoteId ?? null,
      summary: summaryFor(primaryQuote, record.status, groups),
      groups,
    };
    views.set(identity(record.providerId, record.modelId), view);
    models.push({
      providerId: record.providerId,
      modelId: record.modelId,
      nativeKey: record.nativeKey ?? record.modelId,
      status: record.status,
      reason: record.reason ?? null,
      categories: categoriesFor(
        record.status,
        groups
          .filter((group) => group.kind !== 'status')
          .flatMap(({ quotes }) => quotes)
          .filter((quote) => !quote.regionalDisplayBlocked),
        selectedQuote,
      ),
      quoteIds: modelQuotes.map((quote) => quote.quoteId),
      // display-coverage.json mirrors the unified selection, not the display-layer
      // selected quote — per ADR 0011 §42 a regional block does not change the
      // unified selection recorded in coverage.json.
      selectedQuoteId: globalSelected?.providerId === record.providerId
        ? (globalSelected?.quoteId ?? null)
        : null,
      groups: groups.map(({ groupId, quotes }) => ({
        groupId,
        quoteIds: quotes.map((quote) => quote.quoteId),
      })),
      notDisplayedReason:
        groups.length && groups.some((group) => group.kind !== 'status')
          ? null
          : (
              blockedRegionalReason ??
              regionalBlockReasons.get(identity(record.providerId, record.modelId)) ??
              record.reason ??
              (groups.length ? null : 'no-displayable-price')
            ),
    });
  }
  models.sort((a, b) =>
    identity(a.providerId, a.modelId).localeCompare(identity(b.providerId, b.modelId)),
  );

  const sourceRecords = [];
  for (const source of official.records ?? []) {
    const providerId = policy.providerAliases[source.provider] ?? source.provider;
    const sourceRecordId = officialSourceId(source);
    const reason =
      source.kind === 'tool'
        ? 'tool-reference-not-model-priced'
        : 'source-record-not-in-display-catalog';
    sourceRecords.push(
      sourceLedgerEntry(
        'official-record',
        sourceRecordId,
        source,
        providerId,
        source.model,
        locations.get(sourceRecordId),
        reason,
      ),
    );
  }
  for (const source of official.excludedQuotes ?? []) {
    const sourceProviderId = reviewedProvider(source);
    const providerId = sourceProviderId
      ? (policy.providerAliases[sourceProviderId] ?? sourceProviderId)
      : null;
    const modelId = source.officialModel ?? source.model ?? null;
    const sourceRecordId = referenceSourceId(source);
    sourceRecords.push(
      sourceLedgerEntry(
        'reviewed-reference',
        sourceRecordId,
        source,
        providerId,
        modelId,
        locations.get(sourceRecordId),
        referenceReasons.get(sourceRecordId) ?? 'source-record-not-in-display-catalog',
      ),
    );
  }
  for (const source of official.optionalToolFees ?? [])
    sourceRecords.push(
      sourceLedgerEntry(
        'optional-tool-reference',
        'optional-tool-reference:' + hash(source),
        source,
        source.provider,
        null,
        null,
        'optional-tool-without-exact-model-identity',
      ),
    );
  for (const record of records.values()) {
    const source = record.upstreamPrice;
    if (!source) continue;
    const sourceRecordId = 'upstream:' + source.quoteId;
    sourceRecords.push(
      sourceLedgerEntry(
        'upstream',
        sourceRecordId,
        source,
        record.providerId,
        record.modelId,
        locations.get(sourceRecordId),
        ['not-offered', 'deprecated'].includes(record.status)
          ? record.status === 'not-offered'
            ? 'model-not-offered'
            : 'model-deprecated'
          : regionalDisplayBlockReason(policy, {
                providerId: record.providerId,
                modelId: record.modelId,
                endpoint: source.endpoint ?? null,
                quoteId: source.quoteId,
              }) ??
            (record.upstreamPrice.selected ||
            regionalDisplayKeys.has(identity(record.providerId, record.modelId))
              ? 'source-record-not-in-display-catalog'
              : (regionalBlockReasons.get(identity(record.providerId, record.modelId)) ??
                USER_HIDDEN_UPSTREAM_REASON)),
      ),
    );
  }
  sourceRecords.sort((a, b) => a.sourceRecordId.localeCompare(b.sourceRecordId));
  return {
    views,
    coverage: {
      schemaVersion: 1,
      status: 'passed',
      models,
      sourceRecords,
      failures: [],
    },
  };
}

function valueHash(value) {
  return value === undefined ? null : hash(value);
}

function compareField(field, expected, actual) {
  const match = canonical(expected) === canonical(actual);
  const result = {
    field,
    status: match ? 'match' : 'mismatch',
    sourceHash: valueHash(expected),
    displayHash: valueHash(actual),
  };
  if (!match) {
    result.expected = expected ?? null;
    result.actual = actual ?? null;
  }
  return result;
}

function originalUpstreamPrice(model, currency) {
  if (!model.cost) return null;
  if (currency && model.cost.currency !== currency && model.cost.currency_options?.[currency])
    return model.cost.currency_options[currency];
  const { currency_options: _currencyOptions, currency: _currency, ...price } = model.cost;
  return price;
}

function upstreamExpectations(upstream, policy, source, selection, official) {
  const excludedProviderIds = new Set(policy.outOfScopeProviders ?? []);
  for (const provider of Object.values(upstream))
    if (provider.subscription) excludedProviderIds.add(provider.id);
  const rows = [];
  for (const [providerId, provider] of Object.entries(upstream)) {
    if (excludedProviderIds.has(providerId)) continue;
    for (const [modelId, model] of Object.entries(provider.models)) {
      const price = adaptPrice(provider, model);
      const deferred = policy.deferredModels[providerId]?.includes(modelId);
      const deferredEvidence = policy.deferredEvidence[providerId];
      const evidence = deferredEvidence?.models.includes(modelId)
        ? deferredEvidence.criterion
        : null;
      const correction = policy.ineligibleUpstream[modelId];
      const tariff = upstreamTariffEvidence(policy, provider, model);
      const exclusion = policy.nativeCapabilityExclusions?.[modelId];
      const incapable =
        exclusion?.providerId === providerId && exclusion.endpoint === (provider.api ?? null);
      const exception = weeklyScheduleException(policy, modelId, providerId, provider.api ?? null, price);
      const unsupported = incapable && !exception;
      const corrected = correction?.providerId === providerId;
      const domestic = domesticProviders.has(providerId) || provider.currency === 'CNY';
      const sourceCurrency = corrected
        ? correction.sourceCurrency
        : incapable
          ? exclusion.currency
          : evidence === 'source-currency'
            ? null
            : (price.sourceCurrency ?? model.cost?.currency ?? (model.cost ? 'USD' : null));
      let status =
        deferred || evidence
          ? 'deferred'
          : corrected || price.reason?.startsWith('unsupported-source-currency:')
            ? 'excluded'
            : unsupported
              ? 'unsupported'
              : price.status;
      let reason = price.reason ?? null;
      if (incapable) reason = exception?.reason ?? exclusion.reason;
      if (corrected) reason = correction.reason;
      if (evidence) reason = 'approved-deferred-evidence:complete-tariff-requires-' + evidence;
      if (deferred) reason = 'approved-deferred-model';
      const event = policy.lifecycle[modelId]?.at(-1);
      if (policy.notOfferedModels?.includes(modelId)) {
        status = 'not-offered';
        reason = 'naoshengyun-service-scope';
      } else if (event?.state === 'withdrawn' && event.reason === 'model-deprecated') {
        status = 'deprecated';
        reason = event.reason;
      }
      const amount = originalUpstreamPrice(model, sourceCurrency);
      const quoteId =
        'upstream:' + providerId + ':' + modelId + ':' + (sourceCurrency ?? 'unknown');
      const row = {
        quoteId,
        providerId,
        modelId,
        nativeKey: modelId,
        priceList: 'fixed upstream primary or original CNY sheet',
        endpoint: provider.api ?? null,
        sourceCurrency,
        originalCurrencyEligible: incapable
          ? Boolean(exclusion.sourcePrice)
          : Boolean(amount && price.sourceCurrency && !corrected && evidence !== 'source-currency'),
        sourcePrice:
          corrected || evidence === 'source-currency'
            ? null
            : incapable
              ? exclusion.sourcePrice
              : amount,
        sourceUnit: incapable
          ? exclusion.sourceUnit
          : price.unit === 'image'
            ? 'per_image'
            : price.unit === 'token'
              ? 'per_million_tokens'
              : null,
        source: incapable
          ? exclusion.source
          : {
              url: corrected ? correction.source : (provider.doc ?? null),
              upstreamSha: source.upstreamSha,
              snapshotAt: source.snapshotAt,
              checkedAt: null,
              sha256: amount ? hash({ amount, sourceCurrency }) : null,
            },
        status,
        reason,
        selected: false,
        syncable: false,
        outputKind: 'model',
        cnyCost: incapable
          ? domestic
            ? exclusion.sourcePrice
            : undefined
          : corrected || deferred || evidence
            ? undefined
            : price.cost,
        conditions: tariff
          ? tariff.conditions
          : incapable
            ? (exception?.conditions ?? exclusion.conditions)
            : undefined,
        tariffEvidence: tariff?.source,
        ...(tariff?.displaySourcePrice && { displaySourcePrice: tariff.displaySourcePrice }),
        upstreamReportedCost: model.cost ?? null,
        unit: price.unit,
        billing_expr: status === 'eligible' ? price.expr : undefined,
        domestic,
      };
      rows.push(row);
    }
  }
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.modelId)) groups.set(row.modelId, []);
    groups.get(row.modelId).push(row);
  }
  for (const [modelId, current] of groups) {
    const event = policy.lifecycle[modelId]?.at(-1);
    const exclusion = policy.nativeCapabilityExclusions?.[modelId];
    const exception = exclusion
      ? weeklyScheduleException(policy, modelId, exclusion.providerId, exclusion.endpoint)
      : null;
    const excluded =
      selection[modelId] ||
      policy.notOfferedModels?.includes(modelId) ||
      event?.state === 'withdrawn' ||
      policy.ineligibleUpstream[modelId] ||
      (exclusion && !exception) ||
      (modelId === 'doubao-seedance-2-5-260628' && !selection[modelId]);
    if (excluded) continue;
    const explicit = policy.upstreamSelection[modelId];
    const reservedNativeTarget = nativeBillingRename(policy, modelId)?.nativeKey === modelId;
    const domestic = current.filter((row) => row.domestic);
    const hasDomesticOfficial = official.records.some(
      (quote) => quote.model === modelId && quote.origin === 'domestic' && quote.kind !== 'tool',
    );
    const pool = domestic.length || hasDomesticOfficial ? domestic : current;
    const eligible = (explicit ? current : pool).filter((row) => row.status === 'eligible');
    const winner = explicit
      ? eligible.find((row) => row.quoteId === explicit)
      : !reservedNativeTarget && eligible.length === 1
        ? eligible[0]
        : undefined;
    if (winner) {
      winner.selected = true;
      winner.syncable = true;
    }
  }
  return {
    rows,
    excludedProviderIds,
  };
}

function officialExpectations(official, policy, selection, upstream) {
  const records = official.records.map(({ upstreamKey: _upstreamKey, ...quote }) => quote);
  const recordById = new Map(official.records.map((quote) => [quote.id, quote]));
  const activeSelection = Object.fromEntries(
    Object.entries(selection).filter(([key, id]) => {
      const source = recordById.get(id);
      if (!source || source.kind === 'tool') return false;
      if (policy.notOfferedModels?.includes(key)) return false;
      if (policy.lifecycle[key]?.at(-1)?.state === 'withdrawn') return false;
      if (isPendingEffective(source, policy.asOf)) return false;
      return true;
    }),
  );
  const { output: compiled, expressions } = compileCny({
    upstream: { providers: {} },
    records,
    selection: activeSelection,
  });
  const expectations = new Map();
  for (const [index, entry] of compiled.catalog.entries()) {
    const source = official.records[index];
    const diagnostic = entry.diagnostic;
    const event = policy.lifecycle[source.model]?.at(-1);
    const notOffered = policy.notOfferedModels?.includes(source.model);
    const withdrawn = event?.state === 'withdrawn';
    const pending = isPendingEffective(source, policy.asOf);
    const task = source.kind === 'task';
    const tool = source.kind === 'tool';
    const selected = selection[source.model] === source.id;
    const status = notOffered
      ? 'not-offered'
      : withdrawn
        ? event.reason === 'model-deprecated'
          ? 'deprecated'
          : 'withdrawn'
        : pending
          ? 'pending-effective'
          : diagnostic.status;
    const reason = notOffered
      ? 'naoshengyun-service-scope'
      : withdrawn
        ? (event.reason ?? 'official-price-withdrawn')
        : pending
          ? 'official-price-not-yet-effective'
          : diagnostic.fields.join('; ') || null;
    const billing_expr =
      selected && status === 'ready' && !tool
        ? task
          ? compiled.plugins[source.model]?.[source.task?.plugin]
          : compiled.models[source.model]?.billing_expr
        : undefined;
    const unit =
      selected && status === 'ready' && !tool
        ? source.cost?.per_image !== undefined
          ? 'image'
          : task
            ? 'task'
            : 'token'
        : undefined;
    expectations.set(source.id, {
      quoteId: source.id,
      providerId: policy.providerAliases[source.provider] ?? source.provider,
      sourceProviderId: source.provider,
      modelId: source.model,
      nativeKey: tool ? null : source.model,
      priceList: source.priceList,
      endpoint:
        source.endpoint ??
        upstream[policy.providerAliases[source.provider] ?? source.provider]?.api ??
        null,
      sourceCurrency: source.currency ?? null,
      sourcePrice: task ? source.task?.tiers : tool ? source.tools : source.cost,
      sourceUnit:
        task || tool
          ? 'per-charge'
          : source.cost?.per_image !== undefined
            ? 'per_image'
            : 'per_million_tokens',
      source: {
        ...source.source,
        recordSha256: hash(source),
        historicalEvidence:
          policy.fixedEvidence?.[source.id]?.recordSha256 === hash(source)
            ? policy.fixedEvidence[source.id]
            : undefined,
      },
      originalQuote: source,
      status,
      reason,
      selected,
      syncable: selected && status === 'ready',
      outputKind: tool ? 'tool-reference' : task ? 'task-model' : 'model',
      cnyCost:
        task || tool || diagnostic.status !== 'ready'
          ? undefined
          : { ...convertPrice(source.cost, CNY_POLICY[source.currency]), currency: 'CNY' },
      cnyTaskTiers:
        task && diagnostic.status === 'ready'
          ? source.task.tiers.map((tier) => ({
              ...tier,
              charges: tier.charges.map((charge) => ({
                ...charge,
                amount: charge.amount * CNY_POLICY[charge.currency],
                currency: 'CNY',
              })),
            }))
          : undefined,
      unit,
      billing_expr,
    });
  }
  return { expectations, expressions };
}

function expectedModelDisposition(
  source,
  policy,
  { selected, officialChoice, hasDomestic, seedanceHeld },
) {
  const { providerId, modelId, domestic, status, reason } = source;
  if (policy.notOfferedModels?.includes(modelId))
    return { status: 'not-offered', reason: 'naoshengyun-service-scope' };
  if (seedanceHeld && modelId === 'doubao-seedance-2-5-260628')
    return providerId === 'volcengine'
      ? { status: 'validation-held', reason: 'seedance-4k-two-target-billing-cases-unverified' }
      : { status, reason };

  const lifecycle = policy.lifecycle[modelId]?.at(-1);
  if (lifecycle?.state === 'withdrawn') {
    const deprecated = lifecycle.reason === 'model-deprecated';
    return {
      status: deprecated ? 'deprecated' : 'withdrawn',
      reason: lifecycle.reason ?? 'official-price-withdrawn',
    };
  }
  const exclusion = policy.nativeCapabilityExclusions?.[modelId];
  const exception = exclusion
    ? weeklyScheduleException(policy, modelId, exclusion.providerId, exclusion.endpoint)
    : null;
  if (exclusion && !exception) return { status: 'unsupported', reason: exclusion.reason };
  if (selected) return { status: 'selected', reason: null };
  if (status !== 'eligible') return { status, reason };
  if (officialChoice && officialChoice.outputKind !== 'tool-reference')
    return { status: 'not-selected', reason: 'explicit-official-price-selected' };
  if (policy.ineligibleUpstream[modelId])
    return {
      status: 'excluded',
      reason: 'source-currency-correction-requires-explicit-official-quote',
    };
  if (nativeBillingRename(policy, modelId)?.nativeKey === modelId)
    return {
      status: 'not-selected',
      reason: 'native-rename-target-requires-explicit-official-selection',
    };
  return {
    status: 'not-selected',
    reason:
      !policy.upstreamSelection[modelId] && hasDomestic && !domestic
        ? 'domestic-price-identity-preferred'
        : 'another-price-identity-selected',
  };
}

function referenceExclusionReason(source, inCatalog, policy) {
  const modelId = source.officialModel ?? source.model;
  if (!reviewedProvider(source) || !modelId) return 'source-record-identity-incomplete';
  if (!inCatalog) return 'model-not-in-current-catalog';
  if (policy.notOfferedModels?.includes(modelId)) return 'model-not-offered';
  const event = policy.lifecycle[modelId]?.at(-1);
  if (event?.state === 'withdrawn' && event.reason === 'model-deprecated')
    return 'model-deprecated';
  if (source.routedRawStandard) return 'routed-model-has-no-independent-price';
  if (userHiddenReason(source)) return userHiddenReason(source);
  const sourcePrice =
    source.cost ??
    source.candidateCost ??
    source.fees ??
    source.rawFees ??
    source.raw ??
    source.tools;
  if (!hasNumericPrice(sourcePrice) && !source.displayWithoutRates) return 'source-price-not-provided';
  return null;
}

/**
 * Independently reconcile emitted artifacts against raw reviewed inputs. This function never
 * derives or mutates New API billing configuration.
 */
export function reconcileDisplayCoverage({
  zaiPricingEvidence = trustedZaiPricingEvidence(null, process.env.CNY_ZAI_EVIDENCE_DIR),
  official,
  policy,
  selection,
  upstream,
  source: upstreamSource,
  coverage,
  displayCoverage,
  catalogs,
}) {
  const failures = [];
  const fail = (code, message, detail = {}) => failures.push({ code, message, ...detail });
  const sourceIdentity = (providerId, modelId) =>
    identity(providerId, officialModelKey(policy, modelId, providerId));
  const publicIdentity = (providerId, modelId) =>
    identity(
      providerId,
      nativeBillingKey(policy, providerId, upstream[providerId]?.api ?? null, modelId),
    );
  const { expectations: officialPrices, expressions } = officialExpectations(
    official,
    policy,
    selection,
    upstream,
  );
  const upstreamPrices = upstreamExpectations(
    upstream,
    policy,
    upstreamSource,
    selection,
    official,
  );
  const models = new Map();
  for (const row of coverage.models) {
    const key = identity(row.providerId, row.modelId);
    if (models.has(key))
      fail('duplicate-candidate-model', 'Duplicate candidate coverage for ' + key, {
        providerId: row.providerId,
        modelId: row.modelId,
      });
    models.set(key, row);
  }
  const sourceModels = new Map(
    upstreamPrices.rows.map((row) => [identity(row.providerId, row.modelId), row]),
  );
  for (const quote of official.records) {
    if (quote.kind === 'tool') continue;
    const providerId = policy.providerAliases[quote.provider] ?? quote.provider;
    if (
      upstreamPrices.excludedProviderIds.has(quote.provider) ||
      upstreamPrices.excludedProviderIds.has(providerId)
    )
      continue;
    const key = identity(providerId, quote.model);
    if (!sourceModels.has(key))
      sourceModels.set(key, {
        providerId,
        modelId: quote.model,
        domestic: quote.origin === 'domestic',
        status: 'not-selected',
        reason: 'official-price-not-selected',
      });
  }
  const seedanceModel = 'doubao-seedance-2-5-260628';
  const seedanceKey = identity('volcengine', seedanceModel);
  const hasSeedanceReference = official.excludedQuotes?.some(
    (quote) => quote.officialModel === seedanceModel,
  );
  if (hasSeedanceReference && !sourceModels.has(seedanceKey))
    sourceModels.set(seedanceKey, {
      providerId: 'volcengine',
      modelId: seedanceModel,
      domestic: true,
    });
  const selectedSeedance = officialPrices.get(selection[seedanceModel]);
  const seedanceHeld =
    hasSeedanceReference &&
    (selectedSeedance?.providerId !== 'volcengine' ||
      selectedSeedance.modelId !== seedanceModel ||
      selectedSeedance.outputKind === 'tool-reference');
  const domesticModels = new Set(
    [...sourceModels.values()].filter((model) => model.domestic).map((model) => model.modelId),
  );
  for (const key of sourceModels.keys()) {
    const [providerId, modelId] = JSON.parse(key);
    if (!models.has(publicIdentity(providerId, modelId))) {
      fail('missing-candidate-model', 'Raw catalog model missing from candidate: ' + key, {
        providerId,
        modelId,
      });
    }
  }
  for (const key of models.keys()) {
    const [providerId, modelId] = JSON.parse(key);
    if (!sourceModels.has(sourceIdentity(providerId, modelId))) {
      fail('unexpected-candidate-model', 'Candidate model absent from raw catalog: ' + key, {
        providerId,
        modelId,
      });
    }
  }
  const coverageQuotes = new Map(coverage.quotes.map((quote) => [quote.quoteId, quote]));
  const displayModels = new Map();
  for (const row of displayCoverage.models ?? []) {
    const key = identity(row.providerId, row.modelId);
    if (displayModels.has(key))
      fail('duplicate-model-coverage', 'Duplicate display coverage for ' + key, {
        providerId: row.providerId,
        modelId: row.modelId,
      });
    displayModels.set(key, row);
  }
  for (const [key, expected] of models) {
    const actual = displayModels.get(key);
    if (!actual) {
      fail('missing-model-coverage', 'Missing display coverage for ' + key, {
        providerId: expected.providerId,
        modelId: expected.modelId,
      });
      continue;
    }
    for (const field of ['nativeKey', 'status', 'reason', 'selectedQuoteId'])
      if (JSON.stringify(actual[field] ?? null) !== JSON.stringify(expected[field] ?? null))
        fail('model-coverage-mismatch', 'Display coverage mismatch: ' + key + ':' + field, {
          providerId: expected.providerId,
          modelId: expected.modelId,
          field,
        });
  }
  for (const [key, row] of displayModels)
    if (!models.has(key))
      fail('unexpected-model-coverage', 'Unexpected display coverage for ' + key, {
        providerId: row.providerId,
        modelId: row.modelId,
      });

  const actualBySource = new Map();
  const allQuotesBySource = new Map();
  const englishViews = new Map();
  for (const [key, model] of models) {
    const view = catalogs.en?.[model.providerId]?.models?.[model.modelId]?.pricing_view;
    if (!view) {
      fail('missing-pricing-view', 'Missing pricing view for ' + key, {
        providerId: model.providerId,
        modelId: model.modelId,
      });
      continue;
    }
    englishViews.set(key, view);
    for (const field of ['providerId', 'modelId', 'status', 'reason']) {
      if ((view[field] ?? null) !== (model[field] ?? null))
        fail('pricing-view-mismatch', 'View metadata differs from catalog coverage for ' + key, {
          providerId: model.providerId,
          modelId: model.modelId,
          field,
        });
    }
    if (view.summary?.kind === 'invalid-primary-unit')
      fail(
        'invalid-primary-unit',
        'Primary display unit is not offered by selected quote for ' + key,
        {
          providerId: model.providerId,
          modelId: model.modelId,
        },
      );
    const groupIds = new Set();
    const quoteIds = [];
    for (const group of view.groups ?? []) {
      if (groupIds.has(group.groupId))
        fail('duplicate-display-group', 'Duplicate group ' + group.groupId + ' in ' + key, {
          providerId: model.providerId,
          modelId: model.modelId,
        });
      groupIds.add(group.groupId);
      for (const quote of group.quotes ?? []) {
        quoteIds.push(quote.quoteId);
        const location = {
          providerId: model.providerId,
          modelId: model.modelId,
          quoteId: quote.quoteId,
          groupId: group.groupId,
        };
        if (!quote.sourceRecordId)
          fail(
            'missing-source-identity',
            'Displayed quote lacks source identity: ' + quote.quoteId,
            location,
          );
        else {
          if (!allQuotesBySource.has(quote.sourceRecordId))
            allQuotesBySource.set(quote.sourceRecordId, []);
          allQuotesBySource.get(quote.sourceRecordId).push({ location, quote, group });
          if (group.kind !== 'status') {
            if (!actualBySource.has(quote.sourceRecordId))
              actualBySource.set(quote.sourceRecordId, []);
            actualBySource.get(quote.sourceRecordId).push({ location, quote, group });
          }
        }
      }
    }
    const coverageRow = displayModels.get(key);
    if (
      coverageRow &&
      canonical(coverageRow.groups) !==
        canonical(
          (view.groups ?? []).map(({ groupId, quotes }) => ({
            groupId,
            quoteIds: quotes.map(({ quoteId }) => quoteId),
          })),
        )
    )
      fail('coverage-view-group-mismatch', 'Coverage groups differ from view for ' + key, {
        providerId: model.providerId,
        modelId: model.modelId,
      });
    if (
      coverageRow &&
      JSON.stringify([...(coverageRow.quoteIds ?? [])].sort()) !== JSON.stringify(quoteIds.sort())
    )
      fail('coverage-view-quote-mismatch', 'Coverage quote IDs differ from view for ' + key, {
        providerId: model.providerId,
        modelId: model.modelId,
      });
  }
  for (const [locale, catalog] of Object.entries(catalogs)) {
    for (const [providerId, provider] of Object.entries(catalog)) {
      for (const modelId of Object.keys(provider.models)) {
        if (!models.has(identity(providerId, modelId)))
          fail('unexpected-catalog-model', 'Catalog has an unreviewed model for ' + locale, {
            providerId,
            modelId,
            locale,
          });
      }
    }
  }
  for (const locale of ['zh', 'ja']) {
    for (const [key, view] of englishViews) {
      const [providerId, modelId] = JSON.parse(key);
      const localized = catalogs[locale]?.[providerId]?.models?.[modelId]?.pricing_view;
      if (!localized || JSON.stringify(localized) !== JSON.stringify(view))
        fail('locale-view-mismatch', 'Localized pricing view differs for ' + locale + ':' + key, {
          providerId,
          modelId,
        });
    }
  }

  const selectedByModel = new Map(
    [...officialPrices.values(), ...upstreamPrices.rows]
      .filter((quote) => quote.syncable && quote.outputKind !== 'tool-reference')
      .map((quote) => [identity(quote.providerId, quote.modelId), quote]),
  );
  const globalSelectedByModelId = new Map(
    [...selectedByModel.values()].map((quote) => [quote.modelId, quote]),
  );
  const dispositionsByModel = new Map();
  for (const [reviewedKey, sourceModel] of sourceModels) {
    dispositionsByModel.set(
      reviewedKey,
      expectedModelDisposition(sourceModel, policy, {
        selected: selectedByModel.get(reviewedKey),
        officialChoice: officialPrices.get(selection[sourceModel.modelId]),
        hasDomestic: domesticModels.has(sourceModel.modelId),
        seedanceHeld,
      }),
    );
  }
  // Rebuild display permissions from the reviewed inputs, never from the candidate's summary.
  const regionalDisplayByModel = officialDisplayPrimaries(
    policy,
    officialPrices,
    expressions,
    upstream,
    dispositionsByModel,
    expectedDisplayRows,
    zaiPricingEvidence,
  );
  const expectedSources = [];
  for (const source of official.records ?? []) {
    const providerId = policy.providerAliases[source.provider] ?? source.provider;
    const key = identity(providerId, source.model);
    const inCatalog = sourceModels.has(key);
    const primary = regionalDisplayByModel.get(key);
    const normalized = primary?.quoteId === source.id ? primary : officialPrices.get(source.id);
    let reason = null;
    if (source.kind === 'tool') reason = 'tool-reference-not-model-priced';
    else if (!inCatalog) reason = 'source-record-not-in-display-catalog';
    else if (normalized.status === 'not-offered') reason = 'model-not-offered';
    else if (normalized.status === 'deprecated') reason = 'model-deprecated';
    else if (!expectedDisplayRows(normalized).length)
      reason = 'source-record-not-in-display-catalog';
    if (inCatalog && source.kind !== 'tool' && !coverageQuotes.has(source.id))
      fail('missing-candidate-quote', 'Raw official quote missing from candidate: ' + source.id, {
        sourceRecordId: officialSourceId(source),
        providerId,
        modelId: source.model,
      });
    expectedSources.push({
      source,
      sourceType: 'official-record',
      sourceRecordId: officialSourceId(source),
      providerId,
      modelId: source.model,
      normalized,
      reason,
    });
  }
  for (const source of official.excludedQuotes ?? []) {
    const sourceProviderId = reviewedProvider(source);
    const providerId = sourceProviderId
      ? (policy.providerAliases[sourceProviderId] ?? sourceProviderId)
      : null;
    const modelId = source.officialModel ?? source.model ?? null;
    const inCatalog = providerId && modelId && sourceModels.has(identity(providerId, modelId));
    const selectedQuote = selectedByModel.get(identity(providerId, modelId));
    expectedSources.push({
      source,
      sourceType: 'reviewed-reference',
      sourceRecordId: referenceSourceId(source),
      providerId,
      modelId,
      selectedQuote,
      reason: referenceExclusionReason(source, inCatalog, policy),
    });
  }
  for (const source of official.optionalToolFees ?? [])
    expectedSources.push({
      source,
      sourceType: 'optional-tool-reference',
      sourceRecordId: 'optional-tool-reference:' + hash(source),
      providerId: source.provider ?? null,
      modelId: null,
      reason: 'optional-tool-without-exact-model-identity',
    });
  const officialModelKeysByProviderModel = new Set(
    (official.records ?? [])
      .filter((quote) => quote.kind !== 'tool')
      .map((quote) => identity(policy.providerAliases[quote.provider] ?? quote.provider, quote.model)),
  );
  for (const normalized of upstreamPrices.rows) {
    const reviewedKey = identity(normalized.providerId, normalized.modelId);
    const selectedQuote = selectedByModel.get(reviewedKey);
    const disposition = dispositionsByModel.get(reviewedKey);
    const officialChoice = officialPrices.get(selection[normalized.modelId]);
    const globalSelected =
      globalSelectedByModelId.get(normalized.modelId) ??
      (officialChoice && officialChoice.outputKind !== 'tool-reference' ? officialChoice : null);
    const regionalEval = ['not-offered', 'deprecated'].includes(normalized.status)
      ? { eligible: false, blockReason: null, verifiedZero: null }
      : evaluateRegionalUpstreamDisplay({
          providerId: normalized.providerId,
          modelId: normalized.modelId,
          domestic: normalized.domestic,
          status: disposition?.status,
          reason: disposition?.reason ?? null,
          endpoint: normalized.endpoint,
          upstreamPrice: normalized,
          selectedQuote,
          globalSelected,
          hasSameProviderOfficialModelQuote: officialModelKeysByProviderModel.has(reviewedKey),
          policy,
          rowsFor: expectedDisplayRows,
        });
    const displayNormalized = regionalEval.verifiedZero
      ? {
          ...normalized,
          conditions: structuredClone(regionalEval.verifiedZero.conditions),
          tariffEvidence: structuredClone(regionalEval.verifiedZero.source),
        }
      : normalized;
    if (regionalEval.eligible) regionalDisplayByModel.set(reviewedKey, displayNormalized);
    expectedSources.push({
      source: displayNormalized,
      sourceType: 'upstream',
      sourceRecordId: 'upstream:' + normalized.quoteId,
      providerId: normalized.providerId,
      modelId: normalized.modelId,
      normalized: displayNormalized,
      selectedQuote,
      reason:
        normalized.status === 'not-offered'
          ? 'model-not-offered'
          : normalized.status === 'deprecated'
            ? 'model-deprecated'
            : matchRegionalBlockedQuote(
                  policy,
                  normalized.providerId,
                  normalized.modelId,
                  normalized.endpoint ?? null,
                  normalized.quoteId,
                )
              ? // A regionally blocked quote is never displayed, even when selected.
                'regional-display-blocked:' +
                matchRegionalBlockedQuote(
                  policy,
                  normalized.providerId,
                  normalized.modelId,
                  normalized.endpoint ?? null,
                  normalized.quoteId,
                ).reason
              : selectedQuote?.quoteId === normalized.quoteId || regionalEval.eligible
                ? null
                : (regionalEval.blockReason ?? USER_HIDDEN_UPSTREAM_REASON),
    });
  }

  const reviewedByModel = new Map();
  for (const item of expectedSources) {
    if (item.reason) continue;
    const key = identity(item.providerId, item.modelId);
    if (!reviewedByModel.has(key)) reviewedByModel.set(key, []);
    reviewedByModel.get(key).push(item);
  }
  for (const [key, view] of englishViews) {
    const model = models.get(key);
    const reviewedKey = sourceIdentity(model.providerId, model.modelId);
    const officialModelId = officialModelKey(policy, model.modelId, model.providerId);
    const selectedQuote = selectedByModel.get(reviewedKey);
    // Unified selection (model.selectedQuoteId) is NOT affected by regional display
    // blocks — per ADR 0011 §42 the block only affects the display layer.
    const unifiedSelectedQuoteId = selectedQuote?.quoteId ?? null;
    // The display-layer selected quote must respect regional display blocks.
    const displaySelectedQuoteId =
      selectedQuote &&
      !matchRegionalBlockedQuote(
        policy,
        selectedQuote.providerId,
        selectedQuote.modelId,
        selectedQuote.endpoint ?? null,
        selectedQuote.quoteId,
      )
        ? (selectedQuote?.quoteId ?? null)
        : null;
    // Match buildDisplayData: a regionally blocked selected quote cannot be the
    // primary display quote either.
    const primaryQuote =
      (selectedQuote &&
      !matchRegionalBlockedQuote(
        policy,
        selectedQuote.providerId,
        selectedQuote.modelId,
        selectedQuote.endpoint ?? null,
        selectedQuote.quoteId,
      )
        ? selectedQuote
        : null) ??
      regionalDisplayByModel.get(reviewedKey) ??
      null;
    const detail = { providerId: model.providerId, modelId: model.modelId };
    const sourceModel = sourceModels.get(reviewedKey);
    if (!sourceModel) continue;
    const disposition = dispositionsByModel.get(reviewedKey);
    for (const field of ['status', 'reason']) {
      if ((model[field] ?? null) !== (disposition[field] ?? null))
        fail(
          'model-policy-mismatch',
          'Model state differs from reviewed inputs for ' + key + ':' + field,
          {
            ...detail,
            field,
            expected: disposition[field] ?? null,
            actual: model[field] ?? null,
          },
        );
    }
    const expectedCnyState = {
      status: disposition.status === 'selected' ? 'eligible' : disposition.status,
      reason: disposition.reason,
    };
    for (const [locale, catalog] of Object.entries(catalogs)) {
      const published = catalog[model.providerId]?.models?.[model.modelId];
      const visible = published?.cnyPrice;
      if (!selectedQuote && primaryQuote?.originalQuote) {
        if (canonical(published?.cost ?? null) !== canonical(primaryQuote.cnyCost))
          fail(
            'official-display-cost-mismatch',
            'Displayed cost differs from its official tariff',
            {
              ...detail,
              locale,
              field: 'cost',
            },
          );
        if (
          visible?.exported !== false ||
          visible?.expr != null ||
          visible?.selectedQuoteId != null
        )
          fail('official-display-export-mismatch', 'Display-only tariff acquired export fields', {
            ...detail,
            locale,
            field: 'cnyPrice',
          });
      }
      for (const field of ['status', 'reason']) {
        if ((visible?.[field] ?? null) !== (expectedCnyState[field] ?? null))
          fail('model-policy-mismatch', 'Published model state differs for ' + locale + ':' + key, {
            ...detail,
            locale,
            field: 'cnyPrice.' + field,
            expected: expectedCnyState[field] ?? null,
            actual: visible?.[field] ?? null,
          });
      }
    }
    const reviewed = reviewedByModel.get(reviewedKey) ?? [];
    const regionalBlockReason = expectedSources.find(
      (item) =>
        item.providerId === model.providerId &&
        item.modelId === model.modelId &&
        item.reason?.startsWith('regional-display-blocked:'),
    )?.reason;
    const expectedAbsence = reviewed.length
      ? null
      : (regionalBlockReason ?? disposition.reason ?? 'no-displayable-price');
    if ((displayModels.get(key)?.notDisplayedReason ?? null) !== expectedAbsence)
      fail(
        'model-coverage-mismatch',
        'No-display reason differs from reviewed inputs for ' + key,
        { ...detail, field: 'notDisplayedReason' },
      );
    const expectedCategories = expectedPricingCategories(
      reviewed,
      // Match buildDisplayData: a regionally blocked quote is not the display
      // selected quote for category purposes either.
      selectedQuote &&
        !matchRegionalBlockedQuote(
          policy,
          selectedQuote.providerId,
          selectedQuote.modelId,
          selectedQuote.endpoint ?? null,
          selectedQuote.quoteId,
        )
        ? selectedQuote
        : null,
      disposition.status,
      policy.asOf,
    );
    if (canonical(displayModels.get(key)?.categories ?? []) !== canonical(expectedCategories))
      fail('model-category-mismatch', 'Categories differ from reviewed inputs for ' + key, detail);
    if (
      (model.selectedQuoteId ?? null) !== unifiedSelectedQuoteId ||
      view.selectedQuoteId !== displaySelectedQuoteId
    )
      fail(
        'model-selection-mismatch',
        'Model selection differs from reviewed input for ' + key,
        detail,
      );
    if (
      canonical(view.summary) !==
      canonical(
        expectedPricingSummary(
          primaryQuote,
          disposition.status,
          !primaryQuote && hasExpectedReferenceRates(reviewed),
        ),
      )
    )
      fail('summary-mismatch', 'Pricing summary differs from primary display quote for ' + key, detail);
  }

  const inputLedger = new Map();
  for (const row of displayCoverage.sourceRecords ?? []) {
    if (inputLedger.has(row.sourceRecordId))
      fail('duplicate-source-record', 'Duplicate source ledger row: ' + row.sourceRecordId, {
        sourceRecordId: row.sourceRecordId,
      });
    inputLedger.set(row.sourceRecordId, row);
  }
  const expectedIds = new Set(expectedSources.map(({ sourceRecordId }) => sourceRecordId));
  for (const row of inputLedger.values())
    if (!expectedIds.has(row.sourceRecordId))
      fail('unexpected-source-record', 'Unexpected source ledger row: ' + row.sourceRecordId, {
        sourceRecordId: row.sourceRecordId,
      });

  const sourceRecords = [];
  let displayed = 0;
  let notDisplayed = 0;
  let comparedFields = 0;
  for (const expected of expectedSources) {
    const {
      source,
      sourceType,
      sourceRecordId,
      providerId,
      modelId,
      normalized,
      selectedQuote,
      reason,
    } = expected;
    const ledger = inputLedger.get(sourceRecordId);
    if (!ledger)
      fail(
        'missing-source-record',
        'Reviewed source record missing from ledger: ' + sourceRecordId,
        {
          sourceRecordId,
          providerId,
          modelId,
        },
      );
    const actualEntries = allQuotesBySource.get(sourceRecordId) ?? [];
    const displayEntries = actualBySource.get(sourceRecordId) ?? [];
    const shouldDisplay = !reason;
    if (shouldDisplay) displayed += 1;
    else notDisplayed += 1;
    if (shouldDisplay && displayEntries.length !== 1)
      fail(
        'missing-source-location',
        'Displayed source requires exactly one location: ' + sourceRecordId,
        {
          sourceRecordId,
          providerId,
          modelId,
        },
      );
    if (!shouldDisplay && displayEntries.length)
      fail('unexpected-display-location', 'Excluded source was displayed: ' + sourceRecordId, {
        sourceRecordId,
        providerId,
        modelId,
      });
    const actualLocations = displayEntries.map(({ location }) => location);
    if (ledger && JSON.stringify(ledger.locations ?? []) !== JSON.stringify(actualLocations))
      fail('ledger-location-mismatch', 'Ledger location differs from view: ' + sourceRecordId, {
        sourceRecordId,
        providerId,
        modelId,
      });
    if (ledger && !shouldDisplay && !ledger.notDisplayedReason)
      fail('missing-non-display-reason', 'Non-displayed source lacks a reason: ' + sourceRecordId, {
        sourceRecordId,
        providerId,
        modelId,
      });

    const comparisons = [];
    if (shouldDisplay && actualEntries.length === 1) {
      const { quote: actual, group } = actualEntries[0];
      const rawPrice =
        source.cost ??
        source.candidateCost ??
        source.fees ??
        source.rawFees ??
        source.raw ??
        source.tools ??
        null;
      const seedance =
        source.officialModel === 'doubao-seedance-2-5-260628' && providerId === 'volcengine';
      const pendingReference = isPendingEffective(source, policy.asOf);
      const expectedPrice = normalized
        ? normalized.sourcePrice
        : seedance && selectedQuote
          ? { ...rawPrice, rows: rawPrice.rows.filter((cells) => cells[0] === '4K') }
          : rawPrice;
      const expectedConditions =
        normalized?.originalQuote?.conditions ??
        normalized?.conditions ??
        source.conditions ??
        null;
      const expectedStatus =
        normalized?.status ??
        (seedance
          ? 'validation-held'
          : pendingReference
            ? 'pending-effective'
            : (source.status ?? 'reference-only'));
      const expectedReason = normalized
        ? normalized.reason
        : seedance
          ? 'seedance-4k-two-target-billing-cases-unverified'
          : pendingReference
            ? 'official-price-not-yet-effective'
            : (source.reason ?? 'reviewed-reference-only');
      const priceList =
        normalized?.priceList ??
        source.priceList ??
        (seedance
          ? 'Volcengine Ark / mainland / online'
          : source.officialServiceTier?.replace(/^./, (initial) => initial.toUpperCase()) ||
            'Reviewed official reference');
      const endpoint = source.endpoint ?? null;
      const expectedCny = normalized
        ? (normalized.cnyTaskTiers ?? normalized.cnyCost ?? null)
        : source.cost || source.candidateCost
          ? {
              ...convertPrice(source.cost ?? source.candidateCost, CNY_POLICY[source.currency]),
              currency: 'CNY',
            }
          : null;
      const fields = [
        ['sourcePrice', expectedPrice ?? null, actual.sourcePrice ?? null],
        [
          'sourceCurrency',
          normalized?.sourceCurrency ?? source.currency ?? null,
          actual.sourceCurrency ?? null,
        ],
        [
          'sourceUnit',
          normalized?.sourceUnit ?? source.unit ?? source.rawFees?.unit ?? null,
          actual.sourceUnit ?? null,
        ],
        [
          'conditions',
          expectedConditions,
          actual.originalQuote?.conditions ?? actual.conditions ?? null,
        ],
        ['status', expectedStatus, actual.status],
        ['reason', expectedReason ?? null, actual.reason ?? null],
        [
          'originalCurrencyEligible',
          normalized?.originalCurrencyEligible ?? null,
          actual.originalCurrencyEligible ?? null,
        ],
        [
          'nativeKey',
          nativeBillingKey(
            policy,
            providerId,
            normalized?.endpoint ?? source.endpoint ?? upstream[providerId]?.api ?? null,
            normalized ? normalized.nativeKey : modelId,
          ),
          actual.nativeKey,
        ],
        [
          'quoteIdentity',
          { providerId, modelId, priceList, endpoint },
          {
            providerId: actual.providerId,
            modelId: actual.modelId,
            priceList: actual.priceList,
            endpoint: actual.endpoint,
          },
        ],
        [
          'groupIdentity',
          {
            priceList,
            endpoint,
            sourceUnit: normalized?.sourceUnit ?? source.unit ?? source.rawFees?.unit ?? null,
          },
          {
            priceList: group.priceList,
            endpoint: group.endpoint,
            sourceUnit: group.sourceUnit,
          },
        ],
        [
          'selection',
          normalized
            ? {
                selected: Boolean(normalized.selected),
                syncable: Boolean(normalized.syncable),
                outputKind: normalized.outputKind,
              }
            : { selected: false, syncable: false, outputKind: 'model-reference' },
          {
            selected: Boolean(actual.selected),
            syncable: Boolean(actual.syncable),
            outputKind: actual.outputKind,
          },
        ],
        ['cnyPrice', expectedCny, actual.cnyTaskTiers ?? actual.cnyCost ?? null],
        ['billing_expr', normalized?.billing_expr ?? null, actual.billing_expr ?? null],
        ['billingUnit', normalized?.unit ?? null, actual.unit ?? null],
        ...(sourceType === 'official-record' && normalized?.selected && normalized?.status === 'ready'
          ? [
              [
                'coverageBillingExpr',
                coverageQuotes.get(actual.quoteId)?.billing_expr ?? null,
                actual.billing_expr ?? null,
              ],
            ]
          : []),
        [
          'evidence',
          normalized?.source ??
            (sourceType === 'reviewed-reference'
              ? { ...source.source, recordSha256: hash(source) }
              : (source.source ?? null)),
          actual.source ?? null,
        ],
      ];
      if (sourceType === 'official-record' || sourceType === 'reviewed-reference')
        fields.push(['sourceRecord', source, actual.originalQuote]);
      const sourceQuote = normalized ?? {
        originalQuote: source,
        sourcePrice: expectedPrice,
        sourceCurrency: source.currency ?? null,
        sourceUnit: source.unit ?? source.rawFees?.unit ?? null,
      };
      const expectedRows = expectedDisplayRows(sourceQuote);
      const termSource = sourceQuote.originalQuote ?? sourceQuote;
      fields.push(
        [
          'displayFeeTerms',
          expectedDisplayFeeTerms(termSource, termSource && hash(termSource)),
          actual.displayFeeTerms ?? [],
        ],
        ['displayExamples', expectedDisplayExamples(termSource), actual.displayExamples ?? []],
      );
      const expectedGroupKind =
        expectedRows.length === 0
          ? 'status'
          : normalized?.outputKind === 'task-model'
            ? 'task-tiers'
            : normalized
              ? 'token-or-media'
              : 'reviewed-reference';
      fields.push(['groupKind', expectedGroupKind, group.kind]);
      const byRowId = (rows) => [...rows].sort((a, b) => a.rowId.localeCompare(b.rowId));
      fields.push([
        'displayRows',
        byRowId(expectedRows),
        Array.isArray(actual.displayRows) ? byRowId(actual.displayRows) : null,
      ]);
      if (seedance)
        fields.push([
          'verification',
          {
            decision: policy.sources.seedance,
            officialPrice: true,
            modelExpressionImportEvidence: policy.sources.seedance,
            actual4kBillingVerified: false,
          },
          actual.verification,
        ]);
      const expectedQuoteId =
        normalized?.quoteId ?? (seedance ? SEEDANCE_REFERENCE_QUOTE_ID : referenceSourceId(source));
      fields.push([
        'location',
        {
          providerId,
          modelId: nativeBillingKey(
            policy,
            providerId,
            normalized?.endpoint ?? source.endpoint ?? upstream[providerId]?.api ?? null,
            modelId,
          ),
          quoteId: expectedQuoteId,
          groupId: 'quote:' + expectedQuoteId,
        },
        actualLocations[0],
      ]);
      for (const [field, expectedValue, actualValue] of fields) {
        const comparison = compareField(field, expectedValue, actualValue);
        comparisons.push(comparison);
        comparedFields += 1;
        if (comparison.status === 'mismatch')
          fail('content-mismatch', 'Display content mismatch: ' + sourceRecordId + ':' + field, {
            sourceRecordId,
            providerId,
            modelId,
            quoteId: actual.quoteId,
            field,
          });
      }
    }
    sourceRecords.push({
      sourceType,
      sourceRecordId,
      providerId,
      modelId,
      sourcePriceList: source.priceList ?? null,
      disposition: shouldDisplay ? 'displayed' : 'not-displayed',
      locations: actualLocations,
      notDisplayedReason: shouldDisplay ? null : reason,
      comparisons,
    });
  }
  for (const sourceRecordId of allQuotesBySource.keys())
    if (!expectedIds.has(sourceRecordId))
      fail('orphan-display-quote', 'Displayed quote has no reviewed source: ' + sourceRecordId, {
        sourceRecordId,
      });
  for (const [sourceRecordId, entries] of actualBySource) {
    if (entries.length > 1)
      fail(
        'duplicate-display-source',
        'Source record has multiple display locations: ' + sourceRecordId,
        {
          sourceRecordId,
        },
      );
  }
  sourceRecords.sort((a, b) => a.sourceRecordId.localeCompare(b.sourceRecordId));
  failures.sort(
    (a, b) =>
      (a.sourceRecordId ?? '').localeCompare(b.sourceRecordId ?? '') ||
      a.code.localeCompare(b.code) ||
      (a.field ?? '').localeCompare(b.field ?? ''),
  );
  return {
    schemaVersion: 1,
    status: failures.length ? 'failed' : 'passed',
    models: structuredClone(displayCoverage.models ?? []),
    sourceRecords,
    stats: {
      catalogModels: models.size,
      sourceRecords: expectedSources.length,
      displayedSourceRecords: displayed,
      notDisplayedSourceRecords: notDisplayed,
      comparedFields,
      failures: failures.length,
    },
    failures,
  };
}

export function pricingViewIdentity(providerId, modelId) {
  return identity(providerId, modelId);
}
