/** The build and the page must agree on which two tariffs are alternative cache modes. */
interface Tariff {
  providerId: string;
  modelId: string;
  endpoint?: string | null;
  priceList: string;
  conditions?: unknown;
  originalQuote?: {
    conditions?: unknown;
    officialServiceTier?: string;
    officialRegion?: string;
  };
}

function conditions(quote: Tariff) {
  const value = quote.originalQuote?.conditions ?? quote.conditions;
  if (!value || typeof value !== 'object') return {};
  return {
    cacheMode: 'cacheMode' in value ? value.cacheMode : undefined,
    region: 'region' in value ? value.region : undefined,
    deployment: 'deployment' in value ? value.deployment : undefined,
  };
}

export function cacheMode(quote: Tariff) {
  const mode = conditions(quote).cacheMode;
  return mode === 'explicit' || mode === 'implicit' ? mode : undefined;
}

function sameScope(a: Tariff, b: Tariff) {
  const left = conditions(a);
  const right = conditions(b);
  return (
    a.providerId === b.providerId &&
    a.modelId === b.modelId &&
    a.endpoint === b.endpoint &&
    a.originalQuote?.officialServiceTier === b.originalQuote?.officialServiceTier &&
    (a.originalQuote?.officialRegion ?? left.region) === (b.originalQuote?.officialRegion ?? right.region) &&
    left.deployment === right.deployment &&
    a.priceList.replace(/-explicit$/, '') === b.priceList.replace(/-implicit$/, '')
  );
}

export function pairedCacheTariffs(explicit: Tariff, implicit: Tariff) {
  return (
    cacheMode(explicit) === 'explicit' &&
    cacheMode(implicit) === 'implicit' &&
    sameScope(explicit, implicit)
  );
}
