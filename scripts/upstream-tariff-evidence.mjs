/** Exact reviewed display conditions for an upstream quote; raw upstream bytes remain unchanged. */
export function upstreamTariffEvidence(policy, modelId, providerId, endpoint) {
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
  };
}
