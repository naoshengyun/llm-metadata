import { canonical } from '../.cache/cny-build/cny/generate.js';

const modelKey = (providerId, modelId) => JSON.stringify([providerId, modelId]);
const quoteKey = (providerId, modelId, quoteId) => JSON.stringify([providerId, modelId, quoteId]);

function normalizeDisplayRows(rows) {
  return (rows ?? []).map((row) => ({
    rowId: row.rowId ?? null,
    usageKey: row.usageKey ?? null,
    amount: row.amount ?? null,
    currency: row.currency ?? null,
    unit: row.unit ?? null,
    cnyAmount: row.cnyAmount ?? null,
    cnyCurrency: row.cnyCurrency ?? null,
    conditions: row.conditions ?? {},
  }));
}

function extractSnapshot(catalog, displayCoverage, coverage) {
  const quotes = new Map();
  const models = new Map();
  const ledgerBySource = new Map(
    (displayCoverage?.sourceRecords ?? []).map((entry) => [entry.sourceRecordId, entry]),
  );
  const coverageModels = new Map(
    (coverage?.models ?? []).map((row) => [modelKey(row.providerId, row.modelId), row]),
  );
  for (const [providerId, provider] of Object.entries(catalog ?? {})) {
    for (const [modelId, model] of Object.entries(provider?.models ?? {})) {
      const view = model.pricing_view;
      if (!view) continue;
      const key = modelKey(providerId, modelId);
      const covModel = coverageModels.get(key);
      const summaryQuoteId =
        view.summary && 'quoteId' in view.summary ? view.summary.quoteId : null;
      const selectedQuoteId = view.selectedQuoteId ?? null;
      const modelExported = Boolean(model.cnyPrice?.exported);
      models.set(key, {
        providerId,
        modelId,
        endpoint: covModel?.endpoint ?? null,
        modelStatus: view.status ?? null,
        modelReason: view.reason ?? null,
        summary: view.summary ?? null,
        summaryQuoteId,
        selectedQuoteId,
        modelExported,
        displayedQuoteIds: (view.groups ?? [])
          .flatMap((group) => (group.quotes ?? []).map((quote) => quote.quoteId))
          .sort(),
      });
      for (const group of view.groups ?? []) {
        for (const quote of group.quotes ?? []) {
          const id = quoteKey(providerId, modelId, quote.quoteId);
          const quoteSelected = Boolean(quote.selected);
          const quoteSyncable = Boolean(quote.syncable);
          quotes.set(id, {
            providerId,
            modelId,
            quoteId: quote.quoteId,
            sourceRecordId: quote.sourceRecordId ?? null,
            endpoint: quote.endpoint ?? group.endpoint ?? covModel?.endpoint ?? null,
            priceList: quote.priceList ?? group.priceList ?? null,
            sourceCurrency: quote.sourceCurrency ?? null,
            sourcePrice: quote.sourcePrice ?? null,
            cnyPrice: quote.cnyTaskTiers ?? quote.cnyCost ?? null,
            sourceUnit: quote.sourceUnit ?? group.sourceUnit ?? null,
            conditions: quote.originalQuote?.conditions ?? quote.conditions ?? null,
            billing_expr: quote.billing_expr ?? null,
            unit: quote.unit ?? null,
            displayRows: normalizeDisplayRows(quote.displayRows),
            summary: view.summary ?? null,
            displayEligibility: quoteSelected
              ? 'unified-selected'
              : quote.quoteId === summaryQuoteId && quote.quoteId.startsWith('upstream:')
                ? 'regional-foreign-upstream'
                : quote.quoteId === summaryQuoteId && quote.originalQuote && quote.billing_expr
                  ? 'official-display-only'
                  : 'secondary-or-reference',
            modelStatus: view.status ?? null,
            modelReason: view.reason ?? null,
            quoteStatus: quote.status ?? null,
            quoteReason: quote.reason ?? null,
            summaryQuoteId,
            selectedQuoteId,
            selected: quoteSelected,
            syncable: quoteSyncable,
            quoteExported: Boolean(quoteSelected && quoteSyncable && modelExported),
            modelExported,
          });
        }
      }
    }
  }
  return { quotes, models, ledgerBySource, coverageModels };
}

function diffFields(before, after) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return keys.filter((key) => canonical(before[key] ?? null) !== canonical(after[key] ?? null));
}

function extractDispositionChanges(prior, current) {
  const changes = [];

  // 1. Model-level disposition, deferral, summary, and export changes.
  const allModelKeys = [...new Set([...prior.models.keys(), ...current.models.keys()])].sort();
  for (const key of allModelKeys) {
    const before = prior.models.get(key) ?? null;
    const after = current.models.get(key) ?? null;
    if (before && after && canonical(before) === canonical(after)) continue;
    const ref = after ?? before;
    changes.push({
      kind: 'model-disposition-changed',
      providerId: ref.providerId,
      modelId: ref.modelId,
      endpoint: ref.endpoint,
      changedFields: before && after ? diffFields(before, after) : [],
      before,
      after,
    });
  }

  // 2. Source-record-level hidden/blocked reason changes (stays hidden, reason changed).
  const allSources = [
    ...new Set([...prior.ledgerBySource.keys(), ...current.ledgerBySource.keys()]),
  ].sort();
  const isHidden = (record) =>
    record.disposition ? record.disposition !== 'displayed' : record.displayed === false;
  for (const sourceRecordId of allSources) {
    const before = prior.ledgerBySource.get(sourceRecordId) ?? null;
    const after = current.ledgerBySource.get(sourceRecordId) ?? null;
    if (!before || !after) continue;
    if (!isHidden(before) || !isHidden(after)) continue;
    if ((before.notDisplayedReason ?? null) === (after.notDisplayedReason ?? null)) continue;
    changes.push({
      kind: 'hidden-reason-changed',
      providerId: after.providerId ?? before.providerId ?? null,
      modelId: after.modelId ?? before.modelId ?? null,
      sourceRecordId,
      sourceType: after.sourceType ?? before.sourceType ?? null,
      priorHiddenReason: before.notDisplayedReason ?? null,
      currentHiddenReason: after.notDisplayedReason ?? null,
    });
  }

  return changes;
}

/**
 * Build an independent semantic diff of all regionally displayed quotes and model/source display
 * dispositions against a verified predecessor candidate. This artifact is separate from billing
 * price-diff.json and does not feed New API selection or publication.
 */
export function buildDisplayPriceDiff({
  previous,
  currentCatalog,
  currentDisplayCoverage,
  currentCoverage,
}) {
  const current = extractSnapshot(currentCatalog, currentDisplayCoverage, currentCoverage);
  if (!previous) {
    return {
      schemaVersion: 2,
      hasPreviousCandidate: false,
      baseline: null,
      stats: {
        previousDisplayedQuotes: null,
        currentDisplayedQuotes: current.quotes.size,
        added: 0,
        removed: 0,
        changed: 0,
        totalChanges: 0,
        dispositionChanges: 0,
        modelDispositionChanges: 0,
        hiddenReasonChanges: 0,
      },
      changes: [],
      dispositionChanges: [],
    };
  }
  const prior = extractSnapshot(previous.catalog, previous.displayCoverage, previous.coverage);
  const allKeys = [...new Set([...prior.quotes.keys(), ...current.quotes.keys()])].sort();
  const changes = [];
  for (const key of allKeys) {
    const before = prior.quotes.get(key) ?? null;
    const after = current.quotes.get(key) ?? null;
    if (before && after && canonical(before) === canonical(after)) continue;
    const ref = after ?? before;
    const mKey = modelKey(ref.providerId, ref.modelId);
    const priorLedger = ref.sourceRecordId ? prior.ledgerBySource.get(ref.sourceRecordId) : null;
    const currentLedger = ref.sourceRecordId
      ? current.ledgerBySource.get(ref.sourceRecordId)
      : null;
    const priorModel = prior.coverageModels.get(mKey) ?? null;
    const currentModel = current.coverageModels.get(mKey) ?? null;
    changes.push({
      type: before && after ? 'changed' : before ? 'removed' : 'added',
      providerId: ref.providerId,
      modelId: ref.modelId,
      quoteId: ref.quoteId,
      endpoint: ref.endpoint,
      priorHiddenReason: before
        ? null
        : (priorLedger?.notDisplayedReason ??
          (priorModel
            ? (priorModel.reason ?? priorModel.status)
            : 'absent-from-previous-catalog')),
      priorModelStatus: before ? before.modelStatus : (priorModel?.status ?? null),
      priorModelReason: before ? before.modelReason : (priorModel?.reason ?? null),
      currentHiddenReason: after
        ? null
        : (currentLedger?.notDisplayedReason ??
          (currentModel
            ? (currentModel.reason ?? currentModel.status)
            : 'absent-from-current-catalog')),
      newDisplayEligibility: after ? after.displayEligibility : 'not-displayed',
      changedFields: before && after ? diffFields(before, after) : [],
      before,
      after,
    });
  }
  const dispositionChanges = extractDispositionChanges(prior, current);
  return {
    schemaVersion: 2,
    hasPreviousCandidate: true,
    baseline: { candidateId: previous.candidateId },
    stats: {
      previousDisplayedQuotes: prior.quotes.size,
      currentDisplayedQuotes: current.quotes.size,
      added: changes.filter((item) => item.type === 'added').length,
      removed: changes.filter((item) => item.type === 'removed').length,
      changed: changes.filter((item) => item.type === 'changed').length,
      totalChanges: changes.length,
      dispositionChanges: dispositionChanges.length,
      modelDispositionChanges: dispositionChanges.filter(
        (item) => item.kind === 'model-disposition-changed',
      ).length,
      hiddenReasonChanges: dispositionChanges.filter(
        (item) => item.kind === 'hidden-reason-changed',
      ).length,
    },
    changes,
    dispositionChanges,
  };
}
