/** Exact reviewed display conditions for an upstream quote; raw upstream bytes remain unchanged. */
export function upstreamTariffEvidence(policy, provider, model) {
  const { id: providerId, api: endpoint = null } = provider;
  const { id: modelId } = model;
  const evidence = policy.upstreamTariffEvidence?.[modelId];
  if (!evidence) return null;
  if (evidence.providerId !== providerId && evidence.matchOnly === true) return null;
  if (evidence.providerId !== providerId || evidence.endpoint !== endpoint)
    throw Error('Upstream tariff evidence identity changed: ' + modelId);
  if (
    !evidence.conditions ||
    typeof evidence.conditions !== 'object' ||
    Array.isArray(evidence.conditions)
  )
    throw Error('Invalid upstream tariff conditions: ' + modelId);
  const sources = [evidence.source, ...(evidence.source?.supplemental ?? [])];
  for (const source of sources) {
    if (
      !source?.url?.startsWith('https://') ||
      !/^[0-9a-f]{64}$/.test(source.sha256 ?? '') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(source.checkedAt ?? '')
    )
      throw Error('Invalid upstream tariff evidence source: ' + modelId);
  }
  return {
    conditions: structuredClone(evidence.conditions),
    source: structuredClone(evidence.source),
    ...(evidence.cacheWrite12h && {
      displaySourcePrice: reviewedCacheWritePrice(provider, model, evidence.cacheWrite12h),
    }),
  };
}

// These display rates must agree with the upstream Standard formula and its exact input tier.
function reviewedCacheWritePrice(provider, model, { short, long, shortThrough }) {
  const { cost } = model;
  const [longTier] = cost?.tiers ?? [];
  const multiplier = provider.billing?.cacheWrite12h;
  if (
    (cost?.currency ?? 'USD') !== 'USD' ||
    cost?.currency_options?.CNY ||
    cost?.tiers?.length !== 1 ||
    longTier?.tier?.type !== 'context' ||
    longTier.tier.size !== shortThrough ||
    (longTier.tier.comparison && longTier.tier.comparison !== 'gt') ||
    ![short, long, shortThrough, multiplier, cost.input, cost.cache_write,
      longTier.input, longTier.cache_write].every((value) => Number.isFinite(value) && value > 0) ||
    cost.input * multiplier !== short ||
    longTier.input * multiplier !== long ||
    (cost.cache_write_12h !== undefined && cost.cache_write_12h !== short) ||
    (longTier.cache_write_12h !== undefined && longTier.cache_write_12h !== long)
  ) {
    throw Error('Reviewed 12-hour cache tariff no longer matches upstream: ' + model.id);
  }
  return {
    ...cost,
    cache_write_12h: short,
    tiers: [{ ...longTier, cache_write_12h: long }],
  };
}
