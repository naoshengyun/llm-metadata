/** Offline #34 candidate. Builds the page data and the model sync endpoint together. */
import { groupBy } from './group-by.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonical, compileCny, hash, CNY_POLICY } from '../.cache/cny-build/cny/generate.js';
import { adaptPrice, domesticProviders, sha } from './upstream-cny.mjs';
import { weeklyScheduleException } from './weekly-schedule-exceptions.mjs';
import { upstreamTariffEvidence } from './upstream-tariff-evidence.mjs';
import {
  NATIVE_RENAME_REASON,
  nativeBillingRename,
  officialModelKey,
  previousSelectedQuote,
  publicModelRows,
  publicSelectedPrices,
  renameNativeBillingOutputs,
  validateNativeBillingRenames,
} from './native-billing-identity.mjs';
import { makeSnapshot } from './upstream-snapshot.mjs';
import { addV2ImageMetadata } from './models-dev-v2-images.mjs';
import { verifyArtifact } from '../.cache/cny-build/cny/artifact.js';
import {
  buildDisplayData,
  pricingViewIdentity,
  reconcileDisplayCoverage,
  SEEDANCE_REFERENCE_QUOTE_ID,
} from './pricing-view.mjs';
import { buildDisplayPriceDiff } from './display-price-diff.mjs';
import { trustedZaiPricingEvidence } from './zai-price-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const locales = ['en', 'zh', 'ja'];
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const entries = (value) => Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
const providerModel = (providerId, modelId) => JSON.stringify([providerId, modelId]);

function readInputs(policyPath, officialPath, selectionPath, upstreamPath, previousPath) {
  const inputs = {};
  const read = (path, name = path) => {
    const bytes = readFileSync(resolve(root, path));
    inputs[name] = sha(bytes);
    return JSON.parse(bytes);
  };
  const policy = read(policyPath, 'unified-policy');
  const upstreamRoot = resolve(root, upstreamPath ?? policy.upstreamDirectory);
  const source = read(join(upstreamRoot, 'source.json'), 'upstream/source.json');
  const snapshots = {};
  for (const name of [...locales.map((locale) => locale + '.json'), 'native.json']) {
    const path = 'upstream/' + name;
    const data = read(join(upstreamRoot, name), path);
    if (inputs[path] !== source.files[name]?.sha256)
      throw Error('Upstream source hash mismatch: ' + name);
    if (name !== 'native.json') snapshots[name.slice(0, 2)] = data;
  }
  const localModelAdditions = read(
    'data/naoshengyun/model-additions.json',
    'naoshengyun/model-additions',
  );
  addV2ImageMetadata(localModelAdditions, inputs);
  mergeLocalModelAdditions(snapshots, localModelAdditions);
  const legacy = read('data/cny/publication/artifact.json');
  if (!verifyArtifact(legacy)) throw Error('Invalid original candidate baseline');
  const request = read('data/cny/publication/upstream-release.json');
  const prior = makeSnapshot(root);
  if (
    !request.approval?.confirmed ||
    request.releaseId !== prior.releaseId ||
    request.manifestSha256 !== prior.manifestSha256
  )
    throw Error('Could not verify fixed previous upstream release for price diff');
  inputs['previous/ratio_config.json'] = sha(prior.files['ratio_config.json']);
  const previous = previousPath ? readPrevious(previousPath, read, inputs) : null;
  return {
    source,
    snapshots,
    inputs,
    legacy,
    prior,
    previous,
    official: read(officialPath, 'official-catalog'),
    selection: read(selectionPath, 'official-selection').selection,
    policy,
  };
}

function mergeLocalModelAdditions(snapshots, additions) {
  const source = additions.source;
  if (
    additions.schemaVersion !== 1 ||
    !source?.url?.startsWith('https://') ||
    !/^[0-9a-f]{64}$/.test(source.sha256 ?? '') ||
    !/^\d{4}-\d{2}-\d{2}$/.test(source.checkedAt ?? '') ||
    !additions.locales ||
    locales.some((locale) => !additions.locales[locale])
  )
    throw Error('Invalid local model metadata additions');
  for (const locale of locales) {
    for (const [providerId, models] of Object.entries(additions.locales[locale])) {
      const provider = snapshots[locale][providerId];
      if (!provider) throw Error('Missing local model addition provider: ' + locale + '/' + providerId);
      for (const [modelId, model] of Object.entries(models)) {
        if (
          model?.id !== modelId ||
          typeof model.name !== 'string' ||
          typeof model.description !== 'string' ||
          (model.release_date !== undefined &&
            !/^\d{4}-\d{2}(?:-\d{2})?$/.test(model.release_date)) ||
          (model.outputDuration !== undefined &&
            (!model.outputDuration ||
              !Number.isFinite(model.outputDuration.minSeconds) ||
              !Number.isFinite(model.outputDuration.maxSeconds) ||
              model.outputDuration.minSeconds <= 0 ||
              model.outputDuration.maxSeconds < model.outputDuration.minSeconds)) ||
          !Array.isArray(model.modalities?.input) ||
          !Array.isArray(model.modalities?.output)
        )
          throw Error('Invalid local model metadata: ' + locale + '/' + providerId + '/' + modelId);
        if (!Object.hasOwn(provider.models, modelId)) provider.models[modelId] = structuredClone(model);
      }
    }
  }
  const overriddenModelIds = new Set();
  for (const override of additions.modelNameOverrides ?? []) {
    const source = override.source;
    const identity = override.providerId + '/' + override.modelId;
    if (
      typeof override.providerId !== 'string' ||
      typeof override.modelId !== 'string' ||
      typeof override.name !== 'string' ||
      !override.name.trim() ||
      !source?.url?.startsWith('https://') ||
      !/^[0-9a-f]{64}$/.test(source.sha256 ?? '') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(source.checkedAt ?? '') ||
      typeof source.fixture !== 'string' ||
      overriddenModelIds.has(identity)
    )
      throw Error('Invalid local model display-name override');
    overriddenModelIds.add(identity);
    for (const locale of locales) {
      const provider = snapshots[locale][override.providerId];
      if (!provider)
        throw Error('Missing provider for display-name override: ' + locale + '/' + override.providerId);
      const model = provider.models[override.modelId] ?? { id: override.modelId };
      model.name = override.name;
      provider.models[override.modelId] = model;
    }
  }
}

function readPrevious(previousPath, read, inputs) {
  const readFile = (name) => read(join(previousPath, name), 'previous/' + name);
  const { candidateId, ...manifest } = readFile('manifest.json');
  if (manifest.schemaVersion !== 1 || hash(manifest) !== candidateId)
    throw Error('Invalid previous unified candidate identity');
  const verified = (name) => {
    const value = readFile(name);
    if (inputs['previous/' + name] !== manifest.files[name]?.sha256)
      throw Error('Previous unified candidate file hash mismatch: ' + name);
    return value;
  };
  return {
    candidateId,
    policy: verified('policy.json'),
    coverage: verified('coverage.json'),
    displayCoverage: verified('display-coverage.json'),
    catalog: verified('api/all.json'),
    selected: verified('selection.json'),
    officialSelection: verified('official-selection.json'),
    config: verified('api/newapi/ratio_config.json'),
  };
}

function effectiveTime(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    throw Error('Explicit timestamp and timezone required: ' + label);
  return Date.parse(value);
}

function validateServiceScope(policy, selection) {
  const keys = policy.notOfferedModels ?? [];
  if (
    !Array.isArray(keys) ||
    keys.some((key) => typeof key !== 'string' || !key || /\s/.test(key)) ||
    new Set(keys).size !== keys.length ||
    (keys.length && !policy.sources.notOffered?.startsWith('https://'))
  ) {
    throw Error('Invalid model service scope or decision source');
  }
  for (const key of keys) {
    if (Object.hasOwn(selection, key) || Object.hasOwn(policy.upstreamSelection, key))
      throw Error('Model outside service scope has an explicit price selection: ' + key);
  }
}

function lifecycleState(policy, selection, legacySelection, previous) {
  const asOf = effectiveTime(policy.asOf, 'asOf');
  const state = new Map();
  const approvedRestorations = new Set();
  const priorSelection = { ...legacySelection, ...previous?.officialSelection };
  if (previous && asOf < Date.parse(previous.policy.asOf))
    throw Error('Candidate effective time cannot precede the previous reviewed cutoff');
  for (const [key, priorEvents] of entries(previous?.policy.lifecycle ?? {})) {
    const prefix = policy.lifecycle[key]?.slice(0, priorEvents.length);
    if (!prefix || hash(prefix) !== hash(priorEvents))
      throw Error('Lifecycle history was removed or rewritten: ' + key);
  }
  for (const [key, events] of entries(policy.lifecycle)) {
    if (!Array.isArray(events) || !events.length) throw Error('Missing lifecycle events: ' + key);
    const existingEvents = previous?.policy.lifecycle[key];
    let activeQuoteId =
      existingEvents?.[0].quoteId ?? previousSelectedQuote(previous, key) ?? legacySelection[key];
    let lastEvent;
    for (const event of events) {
      const at = effectiveTime(event.at, key);
      if (
        !['withdrawn', 'restored'].includes(event.state) ||
        (event.reason !== undefined &&
          (event.state !== 'withdrawn' || event.reason !== 'model-deprecated')) ||
        !event.quoteId ||
        !event.evidence?.url?.startsWith('https://') ||
        !/^[0-9a-f]{64}$/.test(event.evidence?.sha256 ?? '') ||
        !/^\d{4}-\d{2}-\d{2}$/.test(event.evidence?.checkedAt ?? '') ||
        at > asOf ||
        (lastEvent &&
          (at <= Date.parse(lastEvent.at) ||
            event.state === lastEvent.state ||
            event.evidence.sha256 === lastEvent.evidence.sha256)) ||
        (!lastEvent && event.state !== 'withdrawn') ||
        (event.state === 'withdrawn' && activeQuoteId && event.quoteId !== activeQuoteId)
      )
        throw Error('Invalid lifecycle event: ' + key);
      if (event.state === 'restored') activeQuoteId = event.quoteId;
      lastEvent = event;
    }
    if (
      lastEvent.state === 'restored' &&
      selection[key] !== lastEvent.quoteId &&
      policy.upstreamSelection[key] !== lastEvent.quoteId
    )
      throw Error('Restoration requires explicit selection: ' + key);
    if (lastEvent.state === 'withdrawn' && selection[key] && selection[key] !== lastEvent.quoteId)
      throw Error('Withdrawn native key requires explicit restoration: ' + key);
    if (
      lastEvent.state === 'restored' &&
      existingEvents?.length === events.length &&
      previousSelectedQuote(previous, key) === lastEvent.quoteId
    ) {
      approvedRestorations.add(key);
    }
    state.set(key, lastEvent);
  }
  for (const key of Object.keys(previous?.policy.upstreamSelection ?? {}))
    if (
      !Object.hasOwn(selection, key) &&
      !Object.hasOwn(policy.upstreamSelection, key) &&
      !policy.notOfferedModels?.includes(key) &&
      state.get(key)?.state !== 'withdrawn'
    )
      throw Error('Selected upstream identity removed without withdrawal or replacement: ' + key);
  for (const [key] of entries(priorSelection))
    if (
      !Object.hasOwn(selection, key) &&
      priorSelection[key] &&
      !policy.notOfferedModels?.includes(key) &&
      state.get(key)?.state !== 'withdrawn' &&
      !Object.hasOwn(policy.upstreamSelection, key)
    )
      throw Error('Selected price removed without withdrawal: ' + key);
  return { asOf, state, approvedRestorations, hasPrevious: Boolean(previous) };
}

function withdrawalStatus(event) {
  return event.reason === 'model-deprecated' ? 'deprecated' : 'withdrawn';
}

function originalPrice(model, currency) {
  if (!model.cost) return null;
  if (currency && model.cost.currency !== currency && model.cost.currency_options?.[currency])
    return model.cost.currency_options[currency];
  const { currency_options, currency: _currency, ...price } = model.cost;
  return price;
}

function upstreamRows(providers, policy, source) {
  const records = new Map();
  for (const [providerId, provider] of entries(providers)) {
    if (provider.id !== providerId)
      throw Error('Upstream provider identity mismatch: ' + providerId);
    for (const [modelId, model] of entries(provider.models)) {
      if (model.id !== modelId) throw Error('Upstream model identity mismatch: ' + modelId);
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
      if (
        incapable &&
        (corrected ||
          deferred ||
          evidence ||
          exclusion.currency !== (domestic ? 'CNY' : 'USD') ||
          (!domestic && !exclusion.source?.endpoint?.startsWith('https://')) ||
          !exclusion.sourceUnit ||
          !exclusion.sourcePrice ||
          !exclusion.conditions ||
          !exclusion.reason ||
          !exclusion.source?.url?.startsWith('https://') ||
          !/^[0-9a-f]{64}$/.test(exclusion.source?.sha256 ?? '') ||
          !/^\d{4}-\d{2}-\d{2}$/.test(exclusion.source?.checkedAt ?? ''))
      ) {
        throw Error('Invalid native capability exclusion evidence: ' + modelId);
      }
      const sourceCurrency = corrected
        ? correction.sourceCurrency
        : incapable
          ? exclusion.currency
          : evidence === 'source-currency'
            ? null
            : (price.sourceCurrency ?? model.cost?.currency ?? (model.cost ? 'USD' : null));
      const status = deferred || evidence
        ? 'deferred'
        : corrected || price.reason?.startsWith('unsupported-source-currency:')
          ? 'excluded'
          : unsupported
            ? 'unsupported'
            : price.status;
      const reason = deferred
        ? 'approved-deferred-model'
        : evidence
          ? 'approved-deferred-evidence:complete-tariff-requires-' + evidence
          : corrected
            ? correction.reason
            : incapable
              ? (exception?.reason ?? exclusion.reason)
              : (price.reason ?? null);
      const amount = originalPrice(model, sourceCurrency);
      const upstreamPrice = {
        quoteId: 'upstream:' + providerId + ':' + modelId + ':' + (sourceCurrency ?? 'unknown'),
        providerId,
        modelId,
        nativeKey: modelId,
        priceList: 'fixed upstream primary or original CNY sheet',
        endpoint: provider.api ?? null,
        sourceCurrency,
        originalCurrencyEligible: Boolean(
          (incapable && exclusion.sourcePrice) ||
            (amount && price.sourceCurrency && !corrected && evidence !== 'source-currency'),
        ),
        sourcePrice:
          corrected || evidence === 'source-currency'
            ? null
            : incapable
              ? exclusion.sourcePrice
              : amount,
        ...(tariff
          ? {
              conditions: tariff.conditions,
              tariffEvidence: tariff.source,
              ...(tariff.displaySourcePrice && { displaySourcePrice: tariff.displaySourcePrice }),
            }
          : incapable
            ? { conditions: exception?.conditions ?? exclusion.conditions }
            : {}),
        upstreamReportedCost: model.cost ?? null,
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
          ? (domestic ? exclusion.sourcePrice : undefined)
          : corrected || deferred || evidence
            ? undefined
            : price.cost,
        unit: price.unit,
        billing_expr: status === 'eligible' ? price.expr : undefined,
      };
      records.set(providerModel(providerId, modelId), {
        providerId,
        modelId,
        status,
        reason,
        origin: 'upstream',
        domestic,
        upstreamPrice,
        quoteIds: [],
      });
    }
  }
  return records;
}

// An announced price may leave the quote once the quote's own rate equals the announced amount:
// either the announcement took effect, or the undiscounted price was adopted ahead of it. A charge
// announces under conditions.announcedPrices.<charge>; a priced condition (such as explicit cache
// storage) carries its own conditions.<condition>.announcedPrice.
function announcedPriceInEffect(previous, quote, path) {
  const charge = /^conditions\.announcedPrices\.([^.]+)\.[^.]+$/.exec(path);
  if (charge) {
    const announced = previous.conditions.announcedPrices[charge[1]];
    return (
      announced.currency === quote.currency &&
      Number.isFinite(announced.amount) &&
      quote.cost?.[charge[1]] === announced.amount &&
      quote.conditions?.announcedPrices?.[charge[1]] === undefined
    );
  }
  const condition = /^conditions\.([^.]+)\.announcedPrice\.[^.]+$/.exec(path);
  if (!condition) return false;
  const before = previous.conditions[condition[1]];
  const after = quote.conditions?.[condition[1]];
  const announced = before.announcedPrice;
  return (
    after !== undefined &&
    announced.currency === after.currency &&
    before.unit === after.unit &&
    Number.isFinite(announced.amount) &&
    after.amount === announced.amount &&
    after.announcedPrice === undefined
  );
}

// Limited-time-free cache storage or writes cost nothing and are no longer recorded, so a
// selected quote may drop those conditions without losing a charge.
function freeCacheTermDropped(previous, path) {
  const conditions = previous.conditions ?? {};
  if (path === 'conditions.cacheWrite') return conditions.cacheWrite === 'limited-time-free';
  if (path === 'conditions.cacheStorage' || path === 'conditions.cacheStorageUnit')
    return conditions.cacheStorage === 'limited-time-free';
  return false;
}

function requiredShape(quote) {
  const fees = new Set(quote.required ?? []);
  addConditionFields(quote.conditions, 'conditions');

  for (const tier of quote.task?.tiers ?? []) {
    fees.add('task.tiers.' + tier.name);
    for (const key of Object.keys(tier.when ?? {}))
      fees.add('task.tiers.' + tier.name + '.when.' + key);
    for (const { usageKey, freeQuantity } of tier.charges ?? []) {
      const field = 'task.tiers.' + tier.name + '.charges.' + usageKey;
      fees.add(field);
      if (freeQuantity !== undefined) fees.add(field + '.freeQuantity');
    }
  }
  return fees;

  function addConditionFields(value, path) {
    if (value == null || value === '') return;
    if (typeof value !== 'object') {
      fees.add(path);
      return;
    }
    for (const [key, field] of Object.entries(value)) addConditionFields(field, path + '.' + key);
  }
}

function sameRestorationEvidence(source, evidence) {
  return (
    source?.url === evidence.url &&
    source?.sha256 === evidence.sha256 &&
    source?.checkedAt === evidence.checkedAt
  );
}

function officialRows(
  officialRecords,
  selection,
  policy,
  records,
  providers,
  lifecycle,
  previousQuotes,
) {
  // The offered JSON uses one model-level expression for task and ordinary prices.
  const compileSelection = Object.fromEntries(
    entries(selection).filter(([key]) => lifecycle.state.get(key)?.state !== 'withdrawn'),
  );
  // Generate from original quotes even when upstream removes a previously associated model.
  const recordsForCompilation = officialRecords.map(({ upstreamKey, ...quote }) => quote);
  const { output: compiled, expressions } = compileCny({
    upstream: { providers: {} },
    records: recordsForCompilation,
    selection: compileSelection,
  });
  const quoteById = new Map();
  const previousById = new Map(previousQuotes.map((quote) => [quote.id, quote]));
  const selectionById = new Map();
  for (const [key, id] of entries(selection)) {
    if (selectionById.has(id)) throw Error('Quote selected for multiple native keys: ' + id);
    selectionById.set(id, key);
  }
  for (const [index, entry] of compiled.catalog.entries()) {
    const { diagnostic, cnyCost } = entry;
    const quote = officialRecords[index];
    if (
      quote.upstreamKey &&
      (quote.upstreamKey.model !== quote.model ||
        quote.upstreamKey.provider !== (policy.providerAliases[quote.provider] ?? quote.provider))
    )
      throw Error('Conflicting official catalog association: ' + quote.id);
    const providerId = policy.providerAliases[quote.provider] ?? quote.provider;
    const key = selectionById.get(quote.id);
    const tool = quote.kind === 'tool';
    const task = quote.kind === 'task';
    const applicationShapeValid =
      task === Boolean(quote.task) && tool === Boolean(quote.tools?.length);
    const pending =
      quote.effectiveAt !== undefined &&
      effectiveTime(quote.effectiveAt, quote.id) > lifecycle.asOf;
    const event = lifecycle.state.get(quote.model);
    const withdrawn = event?.state === 'withdrawn';
    const notOffered = !tool && policy.notOfferedModels?.includes(quote.model);
    const row = {
      quoteId: quote.id,
      providerId,
      sourceProviderId: quote.provider,
      modelId: quote.model,
      nativeKey: tool ? null : (key ?? quote.model),
      priceList: quote.priceList,
      endpoint: quote.endpoint ?? providers[providerId]?.api ?? null,
      sourceCurrency: quote.currency ?? null,
      sourcePrice: task ? quote.task?.tiers : tool ? quote.tools : quote.cost,
      sourceUnit:
        task || tool
          ? 'per-charge'
          : quote.cost?.per_image !== undefined
            ? 'per_image'
            : 'per_million_tokens',
      source: {
        ...quote.source,
        recordSha256: hash(quote),
        historicalEvidence:
          policy.fixedEvidence?.[quote.id]?.recordSha256 === hash(quote)
            ? policy.fixedEvidence[quote.id]
            : undefined,
      },
      originalQuote: quote,
      status: notOffered
        ? 'not-offered'
        : withdrawn
          ? withdrawalStatus(event)
          : pending
            ? 'pending-effective'
            : diagnostic.status,
      reason: notOffered
        ? 'naoshengyun-service-scope'
        : withdrawn
          ? (event.reason ?? 'official-price-withdrawn')
          : pending
            ? 'official-price-not-yet-effective'
            : diagnostic.fields.join('; ') || null,
      lifecycle: event,
      selected: key !== undefined,
      syncable: false,
      outputKind: tool ? 'tool-reference' : task ? 'task-model' : 'model',
      cnyCost: task || tool || diagnostic.status !== 'ready' ? undefined : cnyCost,
      usagePlugin: task ? quote.task?.plugin : undefined,
      cnyTaskTiers:
        task && diagnostic.status === 'ready'
          ? quote.task.tiers.map((tier) => ({
              ...tier,
              charges: tier.charges.map((charge) => ({
                ...charge,
                amount: charge.amount * CNY_POLICY[charge.currency],
                currency: 'CNY',
              })),
            }))
          : undefined,
      toolPolicy: tool
        ? { customerPrice: 0, operation: 'configure-in-New-API', reference: policy.sources.tools }
        : undefined,
      officialToolCny:
        tool && key
          ? Object.fromEntries((quote.tools ?? []).map(({ key }) => [key, compiled.tools[key]]))
          : undefined,
    };
    quoteById.set(quote.id, row);
    if (!tool) {
      const identity = providerModel(providerId, quote.model);
      if (!records.has(identity)) {
        records.set(identity, {
          providerId,
          modelId: quote.model,
          origin: 'official-addition',
          status: 'not-selected',
          reason: 'official-price-not-selected',
          domestic: quote.origin === 'domestic',
          quoteIds: [],
        });
      }
      records.get(identity).quoteIds.push(quote.id);
    }
    if (!key) continue;
    if (key !== quote.model)
      throw Error('Selected native key does not match exact official model: ' + key);
    if (withdrawn) continue;
    if (pending) throw Error('Selected quote is not yet effective: ' + quote.id);
    if (
      event?.state === 'restored' &&
      !sameRestorationEvidence(quote.source, event.evidence) &&
      !(
        (!lifecycle.hasPrevious || lifecycle.approvedRestorations.has(key)) &&
        sameRestorationEvidence(quote.restorationEvidence, event.evidence)
      )
    )
      throw Error('Restored quote needs matching new official evidence: ' + quote.id);
    if (diagnostic.status !== 'ready' || !applicationShapeValid)
      throw Error(
        'Selected quote incomplete: ' +
          quote.id +
          ' ' +
          (row.reason ?? 'incompatible charge partition'),
      );
    const previous = previousById.get(quote.id);
    if (previous) {
      for (const field of [
        'provider',
        'model',
        'priceList',
        'origin',
        'currency',
        'kind',
        'endpoint',
      ])
        if (previous[field] !== quote[field])
          throw Error('Selected quote changed identity field ' + field + ': ' + quote.id);
      const required = requiredShape(quote);
      for (const path of requiredShape(previous))
        if (
          !required.has(path) &&
          !announcedPriceInEffect(previous, quote, path) &&
          !freeCacheTermDropped(previous, path)
        )
          throw Error('Selected quote dropped charge or condition: ' + quote.id + ' ' + path);
    }
    if (tool) continue;
    const expression = task
      ? compiled.plugins[key]?.[row.usagePlugin]
      : compiled.models[key]?.billing_expr;
    if (!expression) throw Error('Selected quote did not emit a complete price: ' + quote.id);
    row.billing_expr = expression;
    row.unit = quote.cost?.per_image !== undefined ? 'image' : task ? 'task' : 'token';
  }
  for (const [key, id] of entries(selection)) {
    if (!quoteById.has(id) && lifecycle.state.get(key)?.state !== 'withdrawn')
      throw Error('Selected quote missing: ' + key + ' -> ' + id);
  }
  return { quotes: quoteById, expressions };
}

function addSeedanceReference(official, policy, selection, records, quotes) {
  const modelId = 'doubao-seedance-2-5-260628';
  const providerId = 'volcengine';
  const held = official.excludedQuotes.find((entry) => entry.officialModel === modelId);
  if (!held?.rawFees?.rows?.length) throw Error('Missing full Seedance 2.5 reference tariff');
  const quoteId = SEEDANCE_REFERENCE_QUOTE_ID;
  const reason = 'seedance-4k-two-target-billing-cases-unverified';
  const previous = records.get(providerModel(providerId, modelId));
  const record = previous ?? {
    providerId,
    modelId,
    origin: 'requested-addition',
    domestic: true,
    quoteIds: [],
  };
  const selected = record.quoteIds.includes(selection[modelId]);
  if (!selected) {
    record.status = 'validation-held';
    record.reason = reason;
  }
  record.quoteIds.push(quoteId);
  records.set(providerModel(providerId, modelId), record);
  quotes.set(quoteId, {
    quoteId,
    providerId,
    modelId,
    nativeKey: modelId,
    sourceCurrency: 'CNY',
    priceList: 'Volcengine Ark / mainland / online',
    source: { ...held.source, sha256: hash(held) },
    sourcePrice: selected
      ? { ...held.rawFees, rows: held.rawFees.rows.filter(([resolution]) => resolution === '4K') }
      : held.rawFees,
    sourceUnit: held.rawFees.unit,
    status: 'validation-held',
    reason,
    selected: false,
    syncable: false,
    outputKind: 'task-model',
    verification: {
      decision: policy.sources.seedance,
      officialPrice: true,
      modelExpressionImportEvidence: policy.sources.seedance,
      actual4kBillingVerified: false,
    },
  });
}

function selectPrices(records, quotes, selection, policy, lifecycle) {
  const groups = groupBy(records.values(), (row) => row.modelId);
  const selected = Object.create(null);
  for (const [modelId, current] of groups) {
    if (policy.notOfferedModels?.includes(modelId)) {
      for (const row of current) {
        row.status = 'not-offered';
        row.reason = 'naoshengyun-service-scope';
        if (row.upstreamPrice) {
          row.upstreamPrice.status = row.status;
          row.upstreamPrice.reason = row.reason;
          delete row.upstreamPrice.billing_expr;
        }
      }
      continue;
    }
    const official = quotes.get(selection[modelId]);
    const held = current.find(({ status }) => status === 'validation-held');
    if (held) continue;
    const event = lifecycle.state.get(modelId);
    if (event?.state === 'withdrawn') {
      for (const row of current) {
        row.status = withdrawalStatus(event);
        row.reason = event.reason ?? 'official-price-withdrawn';
        row.lifecycle = event;
        if (row.status === 'deprecated' && row.upstreamPrice) {
          row.upstreamPrice.status = row.status;
          row.upstreamPrice.reason = row.reason;
          delete row.upstreamPrice.billing_expr;
        }
      }
      continue;
    }
    const exclusion = policy.nativeCapabilityExclusions?.[modelId];
    const exception = exclusion
      ? weeklyScheduleException(policy, modelId, exclusion.providerId, exclusion.endpoint)
      : null;
    if (exception) {
      const identity = current.find(
        (row) =>
          row.providerId === exclusion.providerId &&
          row.upstreamPrice?.endpoint === exclusion.endpoint &&
          row.upstreamPrice?.status === 'eligible' &&
          row.upstreamPrice?.conditions?.scheduleApplicability ===
            exception.conditions.scheduleApplicability,
      );
      if (!identity) throw Error('Weekly schedule exception identity changed: ' + modelId);
    }
    if (exclusion && !exception) {
      const identity = current.find(
        (row) =>
          row.providerId === exclusion.providerId &&
          row.upstreamPrice?.endpoint === exclusion.endpoint &&
          row.status === 'unsupported',
      );
      if (current.some((row) => row.providerId === exclusion.providerId) && !identity)
        throw Error('Native capability exclusion identity changed: ' + modelId);
      if (official || Object.hasOwn(policy.upstreamSelection, modelId))
        throw Error('Native capability exclusion blocks price selection: ' + modelId);
      for (const row of current) {
        row.status = 'unsupported';
        row.reason = exclusion.reason;
      }
      continue;
    }
    if (official && official.outputKind !== 'tool-reference') {
      const record = records.get(providerModel(official.providerId, modelId));
      if (record.status === 'deferred')
        throw Error(
          'Selected official quote has an excluded catalog identity: ' + official.quoteId,
        );
      if (Object.hasOwn(policy.upstreamSelection, modelId))
        throw Error('Multiple explicit selections for native key: ' + modelId);
      put(modelId, official, record);
      for (const row of current) {
        if (row === record || row.status !== 'eligible') continue;
        row.reason = 'explicit-official-price-selected';
        row.status = 'not-selected';
      }
      continue;
    }
    const domestic = current.filter((row) => row.domestic);
    const pool = domestic.length ? domestic : current;
    const explicit = policy.upstreamSelection[modelId];
    const reservedNativeTarget = nativeBillingRename(policy, modelId)?.nativeKey === modelId;
    const eligible = (explicit ? current : pool).filter((row) => row.status === 'eligible');
    const correction = policy.ineligibleUpstream[modelId];
    if (correction) {
      if (explicit)
        throw Error('Upstream source-currency correction blocks automatic replacement: ' + modelId);
      for (const row of current) {
        if (row.status === 'eligible') {
          row.status = 'excluded';
          row.reason = 'source-currency-correction-requires-explicit-official-quote';
        }
      }
      continue;
    }
    if (!explicit && eligible.length > 1)
      throw Error(
        'Ambiguous upstream price identity for ' +
          modelId +
          ': ' +
          eligible.map((row) => row.upstreamPrice.quoteId).join(', '),
      );
    const winner = explicit
      ? eligible.find((row) => row.upstreamPrice.quoteId === explicit)
      : !reservedNativeTarget && eligible.length === 1
        ? eligible[0]
        : undefined;
    if (explicit && !winner)
      throw Error('Explicit upstream price is no longer eligible: ' + modelId);
    if (
      event?.state === 'restored' &&
      (winner?.upstreamPrice.source.url !== event.evidence.url ||
        winner?.upstreamPrice.source.sha256 !== event.evidence.sha256)
    )
      throw Error('Restored quote needs matching new official evidence: ' + modelId);
    if (winner) put(modelId, winner.upstreamPrice, winner);
    for (const row of current) {
      if (row.upstreamPrice?.status !== 'eligible' || row === winner) continue;
      row.reason = reservedNativeTarget
        ? 'native-rename-target-requires-explicit-official-selection'
        : !explicit && !pool.includes(row)
          ? 'domestic-price-identity-preferred'
          : 'another-price-identity-selected';
      row.status = 'not-selected';
    }
  }
  for (const key of Object.keys(policy.upstreamSelection))
    if (!groups.has(key)) throw Error('Explicit upstream price is missing: ' + key);
  return selected;

  function put(key, price, row) {
    price.selected = true;
    price.syncable = true;
    selected[key] = price;
    row.status = 'selected';
    row.reason = null;
    row.selectedQuoteId = price.quoteId;
    row.syncable = true;
  }
}

function checkSelectionContinuity(previous, selected, records, selection, policy, lifecycle) {
  if (!previous) return;
  const formerModels = new Map(
    previous.coverage.models
      .filter(({ syncable }) => syncable)
      .map((row) => [officialModelKey(previous.policy, row.nativeKey), row]),
  );
  const formerQuotes = new Map(previous.coverage.quotes.map((row) => [row.quoteId, row]));
  const identityFields = [
    'providerId',
    'sourceProviderId',
    'modelId',
    'endpoint',
    'priceList',
    'sourceCurrency',
    'outputKind',
  ];
  for (const [publicKey, quoteId] of entries(previous.selected)) {
    const key = officialModelKey(previous.policy, publicKey);
    const formerUpstream = formerModels.get(key)?.upstreamPrice;
    const former = formerUpstream?.syncable ? formerUpstream : formerQuotes.get(quoteId);
    if (former?.quoteId !== quoteId) throw Error('Missing previous selected identity: ' + key);
    const current = selected[key];
    if (!current) {
      if (policy.notOfferedModels?.includes(key) || lifecycle.state.get(key)?.state === 'withdrawn')
        continue;
      const row = records.get(providerModel(former.providerId, former.modelId))?.upstreamPrice;
      if (former === formerUpstream && row && row.endpoint === former.endpoint) {
        const capability = policy.nativeCapabilityExclusions?.[key];
        const correction = policy.ineligibleUpstream[key];
        if (
          row.quoteId === quoteId &&
          (row.status === 'deferred' ||
            (row.status === 'unsupported' && capability?.providerId === former.providerId))
        )
          continue;
        if (row.status === 'excluded' && correction?.providerId === former.providerId) continue;
      }
      throw Error('Selected price removed without withdrawal or replacement: ' + key);
    }
    if (current.quoteId === quoteId) {
      if (identityFields.some((field) => former[field] !== current[field]))
        throw Error('Selected price identity changed under the same quote ID: ' + key);
    } else if (
      selection[key] !== current.quoteId &&
      policy.upstreamSelection[key] !== current.quoteId
    ) {
      throw Error('Selected price identity changed without explicit replacement: ' + key);
    }
  }
}

function catalogFiles(
  files,
  snapshots,
  records,
  quotes,
  selected,
  releaseDates,
  pricingViews,
) {
  for (const locale of locales) {
    const providers = Object.assign(Object.create(null), structuredClone(snapshots[locale]));
    for (const row of records.values()) {
      const { providerId, modelId, status, reason, upstreamPrice, quoteIds } = row;
      if (
        !providers[providerId] &&
        row.origin === 'official-addition' &&
        !Object.hasOwn(snapshots.en, providerId)
      ) {
        providers[providerId] = { id: providerId, name: providerId, models: Object.create(null) };
      }
      const provider = providers[providerId];
      if (!provider) throw Error('Missing localized provider: ' + locale + '/' + providerId);
      const existing = provider.models[modelId];
      if (row.origin === 'upstream' && !existing)
        throw Error('Missing localized upstream model: ' + locale + '/' + modelId);
      const winner = selected[modelId]?.providerId === providerId ? selected[modelId] : null;
      const model = existing ?? { id: modelId, name: modelId };
      model.pricing_view = structuredClone(
        pricingViews.get(pricingViewIdentity(providerId, modelId)),
      );
      // Legacy cost readers must see the same tariff as the page. Only the winner can publish.
      const displayPrice =
        winner ?? quotes.get(model.pricing_view.summary.quoteId) ?? upstreamPrice;
      const releaseDate = releaseDates.get(providerModel(providerId, modelId));
      if (releaseDate && !model.release_date) model.release_date = releaseDate;
      if (status === 'not-offered' || status === 'deprecated') {
        delete model.cost;
        delete model.sourceCost;
        model.cnyPrice = {
          status,
          reason,
          exported: false,
          outputKind: 'model',
          ...(status === 'deprecated' && { lifecycle: row.lifecycle }),
        };
        provider.models[modelId] = model;
        continue;
      }
      model.sourceCost = model.cost;
      model.cost = {
        ...(displayPrice?.cnyCost ?? {}),
        currency: 'CNY',
        ...(winner ? { publication_expr: winner.billing_expr, publication_unit: winner.unit } : {}),
      };
      model.cnyPrice = {
        status: winner ? 'eligible' : status,
        reason,
        sourceCurrency: displayPrice?.sourceCurrency ?? null,
        exported: Boolean(winner),
        expr: winner?.billing_expr,
        outputKind: winner?.outputKind ?? (status === 'validation-held' ? 'task-model' : 'model'),
        selectedQuoteId: winner?.quoteId ?? null,
        quotes: [
          ...quoteIds.map((quoteId) => quotes.get(quoteId)),
          ...(upstreamPrice
            ? [
                {
                  ...upstreamPrice,
                  reason: upstreamPrice.syncable
                    ? null
                    : winner
                      ? 'explicit-official-price-selected'
                      : reason,
                },
              ]
            : []),
        ],
      };
      provider.models[modelId] = model;
    }
    const prefix = 'api/' + (locale === 'en' ? '' : 'i18n/' + locale + '/');
    files[prefix + 'all.json'] = json(providers);
    files[prefix + 'providers.json'] = json({
      providers: Object.values(providers).map(({ models, ...provider }) => ({
        ...provider,
        modelCount: Object.keys(models).length,
      })),
    });
    files[prefix + 'index.json'] = json({
      models: Object.values(providers).flatMap((provider) =>
        Object.values(provider.models).map((model) => ({
          id: model.id,
          name: model.name ?? model.id,
          providerId: provider.id,
        })),
      ),
    });
    for (const [id, provider] of entries(providers))
      files[prefix + 'providers/' + id + '.json'] = json(provider);
  }
}

function quoteTerms(quote) {
  if (!quote) return undefined;
  return {
    sourcePrice: quote.sourcePrice,
    sourceCurrency: quote.sourceCurrency,
    sourceUnit: quote.originalQuote?.unit ?? quote.sourceUnit,
    sourceUrl: quote.source?.url,
    conditions: quote.originalQuote?.conditions ?? quote.conditions,
    description: quote.originalQuote?.description,
    cnyPrice: quote.cnyTaskTiers ?? quote.cnyCost,
  };
}

function priceDiff(prior, selected, models, policy, lifecycle, previousCandidate) {
  const baseline = previousCandidate
    ? { candidateId: previousCandidate.candidateId }
    : {
        releaseId: prior.releaseId,
        manifestSha256: prior.manifestSha256,
        ratioConfigSha256: sha(prior.files['ratio_config.json']),
      };
  const { billing_expr: previous } = (
    previousCandidate?.config ?? JSON.parse(prior.files['ratio_config.json'])
  ).data;
  const formerRows = new Map(
    (previousCandidate?.coverage.models ?? [])
      .filter(({ syncable }) => syncable)
      .map((row) => [row.nativeKey, row]),
  );
  const formerQuotes = new Map(
    (previousCandidate?.coverage.quotes ?? []).map((quote) => [quote.quoteId, quote]),
  );
  const keys = [...new Set([...Object.keys(previous), ...Object.keys(selected)])].sort();
  const changes = [];
  const byKey = groupBy(models, (row) => row.nativeKey);
  for (const key of keys) {
    const before = previous[key];
    const after = selected[key];
    const former = previousCandidate ? formerRows.get(key) : prior.datasets.en.selected[key];
    const underlying = byKey.get(key) ?? [];
    const changedIdentity =
      after &&
      former &&
      after.quoteId !==
        (previousCandidate
          ? previousCandidate.selected[key]
          : underlying.find((row) => row.providerId === former.providerId)?.upstreamPrice?.quoteId);
    const formerQuoteId = previousCandidate?.selected[key];
    const formerQuote = formerQuotes.get(formerQuoteId) ?? former?.upstreamPrice;
    const beforeTerms = quoteTerms(formerQuote);
    const afterTerms = quoteTerms(after);
    const changedTerms =
      beforeTerms && afterTerms && canonical(beforeTerms) !== canonical(afterTerms);
    if (before === after?.billing_expr && !changedIdentity && !changedTerms) continue;
    const policyKey = officialModelKey(policy, key);
    const renamed = nativeBillingRename(policy, key);
    const renameMigration = Boolean(
      renamed &&
      Object.hasOwn(previous, renamed.officialModelId) &&
      !Object.hasOwn(previous, renamed.nativeKey) &&
      !Object.hasOwn(selected, renamed.officialModelId) &&
      Object.hasOwn(selected, renamed.nativeKey) &&
      ((key === renamed.officialModelId && before && !after) ||
        (key === renamed.nativeKey && !before && after)),
    );
    const correction = policy.ineligibleUpstream[policyKey];
    const event = lifecycle.state.get(policyKey);
    const capability = policy.nativeCapabilityExclusions?.[policyKey];
    const priorRow = underlying.find((row) => row.providerId === former?.providerId);
    const notOffered = policy.notOfferedModels?.includes(policyKey);
    const reason = renameMigration
      ? NATIVE_RENAME_REASON
      : notOffered
      ? 'naoshengyun-service-scope'
      : event?.state === 'withdrawn'
        ? (event.reason ?? 'formal-withdrawal')
        : correction && former?.providerId === correction.providerId
          ? 'source-currency-correction'
          : !after && capability && former?.providerId === capability.providerId
            ? 'native-capability-exclusion'
            : after
              ? 'candidate-selection'
              : (priorRow?.reason ?? 'no-eligible-price-identity');
    changes.push({
      nativeKey: key,
      type: before && after ? 'changed' : before ? 'removed' : 'added',
      reason,
      evidence: renameMigration
        ? { detail: 'User-approved public billing identity rename', rename: renamed }
        : notOffered
        ? { url: policy.sources.notOffered }
        : correction
          ? { url: correction.source, detail: correction.reason }
          : (event?.evidence ??
            (!after && capability
              ? { ...capability.source, detail: capability.reason }
              : undefined) ??
            (priorRow?.status === 'deferred' ? { url: policy.sources.deferred } : undefined)),
      before: before
        ? {
            quoteId: formerQuoteId,
            providerId: former.providerId,
            billing_mode: 'tiered_expr',
            billing_expr: before,
            ...beforeTerms,
          }
        : null,
      after: after
        ? {
            quoteId: after.quoteId,
            providerId: after.providerId,
            billing_mode: 'tiered_expr',
            billing_expr: after.billing_expr,
            ...afterTerms,
          }
        : null,
    });
  }
  return {
    baseline,
    changes,
  };
}

function buildCandidate({
  source,
  snapshots: upstreamSnapshots,
  inputs,
  official,
  selection,
  policy,
  sourceSha,
  codeSha256,
  legacy,
  prior,
  previous,
}) {
  validateServiceScope(policy, selection);
  const lifecycle = lifecycleState(policy, selection, legacy.selection, previous);
  const excludedProviderIds = new Set(policy.outOfScopeProviders);
  for (const providers of Object.values(upstreamSnapshots))
    for (const [id, provider] of Object.entries(providers))
      if (provider.subscription) excludedProviderIds.add(id);
  const snapshots = Object.fromEntries(
    locales.map((locale) => [
      locale,
      Object.fromEntries(
        Object.entries(upstreamSnapshots[locale]).filter(([id]) => !excludedProviderIds.has(id)),
      ),
    ]),
  );
  validateNativeBillingRenames(policy, snapshots, previous);
  const officialRecords = official.records.filter(
    ({ provider }) =>
      !excludedProviderIds.has(provider) &&
      !excludedProviderIds.has(policy.providerAliases[provider]),
  );
  const records = upstreamRows(snapshots.en, policy, source);
  const { quotes, expressions } = officialRows(
    officialRecords,
    selection,
    policy,
    records,
    snapshots.en,
    lifecycle,
    [
      ...legacy.quotes.records,
      ...(previous?.coverage.quotes ?? []).flatMap(({ originalQuote }) =>
        originalQuote ? [originalQuote] : [],
      ),
    ],
  );
  addSeedanceReference(official, policy, selection, records, quotes);
  const selected = selectPrices(records, quotes, selection, policy, lifecycle);
  const publicSelected = publicSelectedPrices(selected, policy);
  checkSelectionContinuity(previous, selected, records, selection, policy, lifecycle);
  const zaiPricingEvidence = trustedZaiPricingEvidence(previous?.policy, process.env.CNY_ZAI_EVIDENCE_DIR);
  const display = buildDisplayData({
    records,
    quotes,
    selected,
    official,
    policy,
    expressions,
    upstream: snapshots.en,
    zaiPricingEvidence,
  });
  const billing_mode = Object.fromEntries(entries(publicSelected).map(([key]) => [key, 'tiered_expr']));
  const billing_expr = Object.fromEntries(
    entries(publicSelected).map(([key, row]) => [key, row.billing_expr]),
  );
  const models = [...records.values()].map((row) => ({
    endpoint: snapshots.en[row.providerId]?.api ?? null,
    ...row,
    nativeKey: row.modelId,
    outputKind:
      selected[row.modelId]?.providerId === row.providerId
        ? selected[row.modelId].outputKind
        : row.status === 'validation-held'
          ? 'task-model'
          : 'model',
    selected: Boolean(row.syncable),
    syncable: Boolean(row.syncable),
  }));
  const publicModels = publicModelRows(models, policy);
  const coverage = {
    models,
    quotes: [...quotes.values()],
    toolReferences: official.optionalToolFees ?? [],
    excludedProviderIds: [...excludedProviderIds].sort(),
  };
  const files = {
    'api/newapi/ratio_config.json': json({
      success: true,
      message: '',
      data: { billing_mode, billing_expr },
    }),
    'coverage.json': json(coverage),
    'display-coverage.json': json(display.coverage),
    'api/cny-tools.json': json({
      official: coverage.quotes.filter((quote) => quote.outputKind === 'tool-reference'),
      optional: coverage.toolReferences,
    }),
    'price-diff.json': json(priceDiff(prior, publicSelected, publicModels, policy, lifecycle, previous)),
    'policy.json': json(policy),
    'official-selection.json': json(selection),
    'selection.json': json(
      Object.fromEntries(entries(publicSelected).map(([key, row]) => [key, row.quoteId])),
    ),
  };
  const releaseDates = new Map(
    (policy.modelReleaseDates ?? []).flatMap(({ providers, dates }) =>
      providers.flatMap((provider) =>
        Object.entries(dates).map(([model, date]) => [providerModel(provider, model), date]),
      ),
    ),
  );
  catalogFiles(files, snapshots, records, quotes, selected, releaseDates, display.views);
  renameNativeBillingOutputs(files, policy);
  const reconciledDisplay = reconcileDisplayCoverage({
    zaiPricingEvidence,
    official,
    policy,
    selection,
    upstream: snapshots.en,
    source,
    coverage: JSON.parse(files['coverage.json']),
    displayCoverage: JSON.parse(files['display-coverage.json']),
    catalogs: Object.fromEntries(
      locales.map((locale) => {
        const prefix = 'api/' + (locale === 'en' ? '' : 'i18n/' + locale + '/');
        return [locale, JSON.parse(files[prefix + 'all.json'])];
      }),
    ),
  });
  if (reconciledDisplay.status !== 'passed')
    throw Error(
      'Display coverage reconciliation failed: ' +
        reconciledDisplay.failures.map(({ message }) => message).join('; '),
    );
  files['display-coverage.json'] = json(reconciledDisplay);
  files['display-price-diff.json'] = json(
    buildDisplayPriceDiff({
      previous,
      currentCatalog: JSON.parse(files['api/all.json']),
      currentDisplayCoverage: reconciledDisplay,
      currentCoverage: JSON.parse(files['coverage.json']),
    }),
  );
  const providerIds = new Set([
    ...Object.keys(snapshots.en),
    ...models.map(({ providerId }) => providerId),
  ]);
  const base = {
    schemaVersion: 1,
    sourceSha,
    codeSha256,
    upstreamSha: source.upstreamSha,
    inputs,
    policy: { ...CNY_POLICY, domesticFallback: false, asOf: policy.asOf },
    stats: {
      providers: providerIds.size,
      models: models.length,
      subscriptions: 0,
      apiModels: Object.keys(billing_expr).length,
      officialQuotes: officialRecords.length,
      statuses: Object.fromEntries(
        [...groupBy(models, (row) => row.status)].map(([status, rows]) => [status, rows.length]),
      ),
    },
    files: Object.fromEntries(
      entries(files).map(([name, body]) => [
        name,
        { sha256: sha(body), bytes: Buffer.byteLength(body) },
      ]),
    ),
  };
  const manifest = { ...base, candidateId: hash(base) };
  files['manifest.json'] = json(manifest);
  return { files, manifest };
}

function codeIdentity() {
  const files = [
    ...['scripts', 'src', 'web/src', '.cache/cny-build'].flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true })
        .filter((name) => /\.(?:[cm]?js|tsx?|css)$/.test(name))
        .map((name) => join(dir, name)),
    ),
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'web/index.html',
    'web/package.json',
    'web/package-lock.json',
    'web/tsconfig.json',
    'web/vite.config.ts',
  ].sort();
  return hash(Object.fromEntries(files.map((name) => [name, sha(readFileSync(join(root, name)))])));
}

const [
  output,
  policyPath = 'data/cny/unified-policy.json',
  officialPath = 'data/cny/official-catalog.json',
  selectionPath = 'data/cny/proposed-selection.json',
  upstreamPath,
  previousPath,
] = process.argv.slice(2);
if (!output)
  throw Error(
    'Usage: build-unified-cny.mjs <exclusive-output> [policy [official-catalog [selection [upstream-directory [previous-candidate]]]]]',
  );
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
}).trim();
const candidate = buildCandidate({
  ...readInputs(policyPath, officialPath, selectionPath, upstreamPath, previousPath),
  sourceSha,
  codeSha256: codeIdentity(),
});
mkdirSync(output);
for (const [name, body] of entries(candidate.files)) {
  const file = join(output, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body, { flag: 'wx' });
}
console.log(json(candidate.manifest));
