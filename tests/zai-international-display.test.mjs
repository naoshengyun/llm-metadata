import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { hash } from '../.cache/cny-build/cny/generate.js';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';
import { prepareOfficialChanges, validateOfficialBuild } from '../scripts/prepare-official-cny.mjs';
import {
  adapter,
  isZaiStandardDisplayOnlyIdentity,
  readZaiStandardPrices,
  zaiPricingShapeSha256,
} from '../scripts/official-sources/zai-international-standard.mjs';
import { adapter as domesticAdapter } from '../scripts/official-sources/zhipu-cn.mjs';
import { readZaiCheckEvidence } from '../scripts/zai-evidence-artifacts.mjs';
import { stageZaiEvidence } from '../scripts/zai-price-evidence.mjs';

const endpoint = 'https://api.z.ai/api/paas/v4';
const priceList = 'Z.AI international standard Chat pay-as-you-go';
const pricingUrl = 'https://docs.z.ai/guides/overview/pricing.md';
const cacheUrl = 'https://docs.z.ai/guides/capabilities/cache.md';
const chatUrl = 'https://docs.z.ai/api-reference/llm/chat-completion.md';
const conditions = {
  region: 'International',
  cacheMode: 'implicit',
  cacheWriteIncludedInInput: true,
};
const tariffs = [
  ['glm-4.5-air', { input: 0.2, output: 1.1, cache_read: 0.03 }],
  ['glm-4.5v', { input: 0.6, output: 1.8, cache_read: 0.11 }],
  ['glm-4.6v', { input: 0.3, output: 0.9, cache_read: 0.05 }],
  ['glm-4.7', { input: 0.6, output: 2.2, cache_read: 0.11 }],
  ['glm-4.7-flashx', { input: 0.07, output: 0.4, cache_read: 0.01 }],
  ['glm-5', { input: 1, output: 3.2, cache_read: 0.2 }],
  ['glm-5.1', { input: 1.4, output: 4.4, cache_read: 0.26 }],
  ['glm-5.2', { input: 1.4, output: 4.4, cache_read: 0.26 }],
  ['glm-5.3', { input: 1.4, output: 4.4, cache_read: 0.26 }],
  ['glm-5.3-flash', { input: 0.15, output: 0.5, cache_read: 0.03 }],
  ['glm-5.3-flashx', { input: 0.37, output: 1.25, cache_read: 0.075 }],
  ['glm-5.4', { input: 1.4, output: 4.4, cache_read: 0.26 }],
];
const quoteId = (model) => `us-zai-${model}-international-standard`;
const fixture = (name) =>
  gunzipSync(readFileSync(new URL(`./fixtures/official-check/${name}.gz`, import.meta.url)));
const pricing = fixture('zai-2026-12-04');
const cache = fixture('zai-cache-2026-12-07');
const chat = fixture('zai-chat-2026-12-07');
const zhipuPricing = fixture('domestic/zhipu-2026-12-03');
const sha256 = (body) => createHash('sha256').update(body).digest('hex');
const zaiApproval = (policy) =>
  policy.regionalDisplayPolicy.officialPrimaries.find(
    (approval) => approval.providerId === 'zai' && approval.priceList === priceList,
  );
const readInputs = () => ({
  catalog: JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8')),
  selection: JSON.parse(readFileSync('data/cny/proposed-selection.json', 'utf8')),
  policy: JSON.parse(readFileSync('data/cny/unified-policy.json', 'utf8')),
});
const cny = (amount) => Number((amount * 7).toPrecision(15));
const cnyRates = (rates) => ({
  input: cny(rates.input),
  output: cny(rates.output),
  cache_read: cny(rates.cache_read),
  currency: 'CNY',
});
const formula = ({ input, output, cache_read }) =>
  `tier("standard", p * ${cny(input)} + cr * ${cny(cache_read)} + c * ${cny(output)})`;

function parse(mutate = (_, body) => body) {
  const bodies = new Map([
    ['pricing', mutate('pricing', pricing)],
    ['cache', mutate('cache', cache)],
    ['chat', mutate('chat', chat)],
  ]);
  return adapter.parse({
    body: bodies.get('pricing'),
    supplemental: new Map(
      ['cache', 'chat'].map((id) => [
        id,
        {
          body: bodies.get(id),
          evidence: { sha256: createHash('sha256').update(bodies.get(id)).digest('hex') },
        },
      ]),
    ),
  });
}

function withoutZaiEvidence() {
  const env = { ...process.env };
  delete env.CNY_ZAI_EVIDENCE_DIR;
  return env;
}

function buildCandidate(t, editOfficial, editPolicy) {
  const directory = mkdtempSync(join(tmpdir(), 'zai-international-display-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const candidate = join(directory, 'candidate');
  let policyPath = 'data/cny/unified-policy.json';
  let officialPath = 'data/cny/official-catalog.json';
  if (editPolicy) {
    const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
    editPolicy(policy);
    policyPath = join(directory, 'policy.json');
    writeFileSync(policyPath, JSON.stringify(policy));
  }
  if (editOfficial) {
    const official = JSON.parse(readFileSync(officialPath, 'utf8'));
    editOfficial(official);
    officialPath = join(directory, 'official.json');
    writeFileSync(officialPath, JSON.stringify(official));
  }
  const args = editOfficial || editPolicy ? [policyPath, officialPath] : [];
  // These regressions use the actual checkout's rates and may need the CI review receipt.
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', candidate, ...args], {
    stdio: 'pipe',
  });
  return {
    candidate,
    read: (name) => JSON.parse(readFileSync(join(candidate, name), 'utf8')),
    bytes: (name) => readFileSync(join(candidate, name)),
  };
}

function buildPreparedCandidate(t, previous, proposal, independentResponse) {
  const directory = mkdtempSync(join(tmpdir(), 'zai-official-review-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const candidate = join(directory, 'candidate');
  const policyPath = join(directory, 'policy.json');
  const catalogPath = join(directory, 'catalog.json');
  const selectionPath = join(directory, 'selection.json');
  writeFileSync(policyPath, JSON.stringify(proposal.policy));
  writeFileSync(catalogPath, JSON.stringify(proposal.catalog));
  writeFileSync(selectionPath, JSON.stringify(proposal.selection));
  const env = withoutZaiEvidence();
  if (independentResponse) {
    const evidence = join(directory, 'evidence');
    mkdirSync(evidence);
    const digest = sha256(independentResponse);
    const checkedAt = '2026-12-07';
    writeFileSync(join(evidence, digest + '.md'), independentResponse);
    writeFileSync(join(evidence, 'evidence.json'), JSON.stringify([{
      sha256: digest,
      shapeSha256: zaiPricingShapeSha256(independentResponse),
      sources: [{
        url: pricingUrl, sha256: digest, checkedAt,
        supplemental: [
          { url: cacheUrl, sha256: sha256(cache), checkedAt },
          { url: chatUrl, sha256: sha256(chat), checkedAt },
        ],
      }],
    }]));
    env.CNY_ZAI_EVIDENCE_DIR = evidence;
  }
  execFileSync(
    process.execPath,
    [
      'scripts/build-unified-cny.mjs',
      candidate,
      policyPath,
      catalogPath,
      selectionPath,
      proposal.policy.upstreamDirectory,
      ...(previous ? [previous] : []),
    ],
    { stdio: 'pipe', env },
  );
  return {
    candidate,
    read: (name) => JSON.parse(readFileSync(join(candidate, name), 'utf8')),
    bytes: (name) => readFileSync(join(candidate, name)),
  };
}

function fixtureInputs() {
  const inputs = readInputs();
  // Captured-response scenarios own their formal selection independently of the checkout.
  for (const [modelId] of tariffs) {
    const id = `cn-zhipu-${modelId}-standard`;
    assert.ok(inputs.catalog.records.some((record) => record.id === id), id);
    inputs.selection.selection[modelId] = id;
  }
  const approval = zaiApproval(inputs.policy);
  const source = {
    url: pricingUrl,
    checkedAt: '2026-12-07',
    sha256: sha256(pricing),
    supplemental: [
      { url: cacheUrl, checkedAt: '2026-12-07', sha256: sha256(cache) },
      { url: chatUrl, checkedAt: '2026-12-07', sha256: sha256(chat) },
    ],
  };
  approval.reviewedPricingResponses = {
    [source.sha256]: {
      body: pricing.toString('utf8'),
      shapeSha256: zaiPricingShapeSha256(pricing),
    },
  };
  for (const [model, cost] of tariffs) {
    const quote = inputs.catalog.records.find(({ id }) => id === quoteId(model));
    quote.cost = cost;
    quote.source = source;
    approval.sourcePriceByModel[model] = cost;
    approval.reviewedSourceByModel[model] = source;
  }
  return inputs;
}

function publishedCandidate({ candidate, read }) {
  const manifest = read('manifest.json');
  return {
    root: candidate,
    version: {
      candidateId: manifest.candidateId,
      sourceSha: manifest.sourceSha,
      coverageSha256: manifest.files['coverage.json'].sha256,
    },
    policy: read('policy.json'),
    selection: read('selection.json'),
    config: read('api/newapi/ratio_config.json').data,
  };
}

function check(baseline, { pricingBody = pricing, domesticBody } = {}) {
  return checkOfficialPrices({
    baseline,
    adapters: domesticBody
      ? [
          adapter,
          {
            ...domesticAdapter,
            targets: domesticAdapter.targets.filter(({ modelId }) => modelId === 'glm-5.4'),
          },
        ]
      : [adapter],
    attemptedAt: '2026-12-07T05:00:00Z',
    getResponse: async ({ id, url }) => {
      const bodies = {
        [adapter.id]: pricingBody,
        [adapter.id + '--cache']: cache,
        [adapter.id + '--chat']: chat,
        [domesticAdapter.id]: domesticBody,
      };
      return { body: bodies[id], url, obtainedAt: '2026-12-07T05:00:00Z' };
    },
  });
}

test('Z.AI standard Chat adapter verifies exactly 12 three-rate tariffs without storage charges or invented cache bounds', () => {
  const parsed = parse();
  assert.deepEqual([...parsed.keys()].sort(), tariffs.map(([model]) => quoteId(model)).sort());
  assert.ok(!adapter.targets.some(({ modelId }) => modelId === 'glm-5v-turbo'));
  for (const [model, rates] of tariffs) {
    const price = parsed.get(quoteId(model));
    assert.equal(price.error, undefined, model);
    assert.deepEqual(price.identity, {
      providerId: 'zai',
      endpoint,
      modelId: model,
      priceList,
      currency: 'USD',
    });
    assert.deepEqual(price.sourcePrice, rates, model);
    assert.equal(price.sourceUnit, 'per_million_tokens');
    assert.deepEqual(price.required, ['input', 'output', 'cache_read']);
    assert.deepEqual(price.conditions, conditions);
    assert.equal(price.sourcePrice.cache_write, undefined);
    assert.equal(price.conditions.cacheMinimumInputTokens, undefined);
    assert.equal(price.conditions.cacheTtl, undefined);
    assert.doesNotMatch(JSON.stringify(price), /Limited-time Free|cacheStorage|cachedInputStorage/);
  }
});

test('Z.AI standard Chat rejects charged storage, missing rows, changed usage semantics and newly published cache bounds', async (t) => {
  const glm53Row = '| GLM-5.3 | \\$1.4 | \\$0.26 | Limited-time Free | \\$4.4 |';
  for (const [label, source, original, changed, reason] of [
    [
      'storage starts charging',
      'pricing',
      glm53Row,
      '| GLM-5.3 | \\$1.4 | \\$0.26 | \\$0.10 | \\$4.4 |',
      /no longer limited-time free/,
    ],
    [
      'input rate becomes zero',
      'pricing',
      glm53Row,
      '| GLM-5.3 | \\$0.00 | \\$0.26 | Limited-time Free | \\$4.4 |',
      /rates must be positive/,
    ],
    ['price row disappears', 'pricing', glm53Row + '\n', '', /Exact price row/],
    [
      'amount becomes malformed',
      'pricing',
      glm53Row,
      '| GLM-5.3 | TBD | \\$0.26 | Limited-time Free | \\$4.4 |',
      /USD/,
    ],
    [
      'pricing prose adds storage and cache threshold conditions',
      'pricing',
      '### Latest Models',
      'GLM-5.4 Cached Input Storage is charged separately. Caching requires at least 4096 tokens.\n\n### Latest Models',
      /pricing text or structure changed/,
    ],
    [
      'minimum cache input appears',
      'cache',
      '## Billing Information',
      'Minimum input for caching is 1024 tokens.\n\n## Billing Information',
      /cache threshold or TTL/,
    ],
    [
      'fixed TTL appears',
      'cache',
      '## Billing Information',
      'Cache entries have a fixed TTL of 5 minutes.\n\n## Billing Information',
      /cache threshold or TTL/,
    ],
    [
      'minimum cache input appears with alternate wording',
      'cache',
      '## Billing Information',
      'At least 1024 tokens are required for caching.\n\n## Billing Information',
      /supplemental evidence changed/,
    ],
    [
      'expiry appears with alternate wording',
      'cache',
      '## Billing Information',
      'Cache entries expire after 5 minutes.\n\n## Billing Information',
      /supplemental evidence changed/,
    ],
    [
      'prompt token meaning changes',
      'chat',
      'description: Number of tokens in user input',
      'description: Number of non-cached input tokens',
      /supplemental evidence changed/,
    ],
    [
      'worked arithmetic changes',
      'cache',
      'New content cost: 800 × 0.01/1000 = 0.008',
      'New content cost: 2000 × 0.01/1000 = 0.008',
      /supplemental evidence changed/,
    ],
    ['cached usage field disappears', 'chat', 'cached_tokens:', 'removed_tokens:', /cached_tokens/],
    [
      'new content billing changes',
      'cache',
      'New content tokens: Billed at standard prices',
      'New content tokens: Billed at a separate write price',
      /New content tokens/,
    ],
  ]) {
    await t.test(label, () => {
      const parsed = parse((id, body) => {
        if (id !== source) return body;
        const text = body.toString('utf8');
        assert.ok(text.includes(original), label);
        return Buffer.from(text.replace(original, changed));
      });
      if (source === 'pricing') assert.match(parsed.get(quoteId('glm-5.3')).error, reason);
      else {
        for (const [model] of tariffs) assert.match(parsed.get(quoteId(model)).error, reason);
      }
    });
  }
});

test('all approved Z.AI tariffs follow formal selection in three locales while display approval leaves billing byte-identical', (t) => {
  const { read, bytes } = buildCandidate(t);
  const { sourcePriceByModel } = zaiApproval(read('policy.json'));
  const withoutZaiDisplay = buildCandidate(t, undefined, (policy) => {
    const approvals = policy.regionalDisplayPolicy.officialPrimaries;
    const index = approvals.indexOf(zaiApproval(policy));
    assert.ok(index >= 0);
    approvals.splice(index, 1);
  });
  assert.deepEqual(
    bytes('api/newapi/ratio_config.json'),
    withoutZaiDisplay.bytes('api/newapi/ratio_config.json'),
  );
  assert.deepEqual(bytes('selection.json'), withoutZaiDisplay.bytes('selection.json'));
  const config = read('api/newapi/ratio_config.json').data.billing_expr;
  const selection = read('selection.json');
  for (const file of ['api/all.json', 'api/i18n/zh/all.json', 'api/i18n/ja/all.json']) {
    const catalog = read(file);
    for (const [modelId] of tariffs) {
      const rates = sourcePriceByModel[modelId];
      const model = catalog.zai.models[modelId];
      const view = model.pricing_view;
      const id = quoteId(modelId);
      const formallySelected = view.selectedQuoteId !== null;
      assert.equal(view.summary.quoteId, formallySelected ? selection[modelId] : id, `${file} ${modelId}`);
      assert.equal(model.cnyPrice.exported, formallySelected);
      assert.equal(model.cost.publication_expr, formallySelected ? config[modelId] : undefined);
      const quotes = view.groups.flatMap(({ quotes }) => quotes);
      const quote = quotes.find((entry) => entry.quoteId === id);
      assert.ok(quote, `${file} ${modelId}`);
      if (formallySelected) {
        assert.equal(quotes.filter((entry) => entry.quoteId === selection[modelId] && entry.selected).length, 1);
      }
      assert.equal(quote.quoteId, id);
      assert.equal(quote.endpoint, endpoint);
      assert.equal(quote.priceList, priceList);
      assert.equal(quote.originalQuote.officialServiceTier, 'standard');
      assert.equal(quote.selected, false);
      assert.equal(quote.syncable, false);
      assert.equal(quote.source.url, pricingUrl);
      assert.deepEqual(
        quote.source.supplemental.map(({ url }) => url),
        [cacheUrl, chatUrl],
      );
      assert.deepEqual(quote.sourcePrice, rates);
      assert.deepEqual(quote.cnyCost, cnyRates(rates));
      assert.deepEqual(quote.originalQuote.conditions, conditions);
      assert.deepEqual(
        quote.displayRows.map(({ usageKey }) => usageKey),
        ['input', 'output', 'cache_read'],
      );
      assert.equal(quote.billing_expr, formallySelected ? undefined : formula(rates));
      if (quote.billing_expr) assert.doesNotMatch(quote.billing_expr, /\bcc\s*\*/);
      assert.doesNotMatch(
        JSON.stringify(quote),
        /Limited-time Free|cacheStorage|cachedInputStorage|cacheMinimumInputTokens|cacheTtl|cache_write/,
      );
      const domestic = catalog.zhipuai.models[modelId];
      const domesticSelected = domestic.pricing_view.selectedQuoteId !== null;
      assert.equal(domestic.pricing_view.selectedQuoteId, domesticSelected ? selection[modelId] : null);
      assert.equal(domestic.cost.publication_expr, domesticSelected ? config[modelId] : undefined);
    }
    assert.equal(catalog.zai.models['glm-5v-turbo'].pricing_view.summary.quoteId, undefined);
    assert.equal(catalog.zai.models['glm-5v-turbo'].pricing_view.groups.length, 0);
    assert.equal(catalog.zai.models['glm-5.3-flashx-legal'].pricing_view.status, 'deferred');
    for (const free of ['glm-4.6v-flash', 'glm-4.7-flash']) {
      assert.equal(
        catalog.zai.models[free].pricing_view.summary.quoteId,
        `upstream:zai:${free}:USD`,
      );
    }
  }
});

test('Z.AI display guard rejects incomplete rates, substituted evidence and unverified cache fields', async (t) => {
  for (const [label, edit] of [
    [
      'missing output rate',
      (quote) => {
        delete quote.cost.output;
      },
    ],
    [
      'unapproved input rate',
      (quote) => {
        quote.cost.input *= 2;
      },
    ],
    [
      'unverified cache availability note',
      (quote) => {
        quote.cache = { reason: 'Limited-time Free storage' };
      },
    ],
    [
      'unverified source-detail note',
      (quote) => {
        quote.source.detail = 'Limited-time Free storage';
      },
    ],
    [
      'unverified nested supplemental TTL',
      (quote) => {
        quote.source.supplemental[0].cacheTtl = '5m';
      },
    ],
    [
      'unverified context note',
      (quote) => {
        quote.contextNote = 'Fixed 5-minute TTL';
      },
    ],
    [
      'minimum input',
      (quote) => {
        quote.conditions.cacheMinimumInputTokens = 1024;
      },
    ],
    [
      'TTL',
      (quote) => {
        quote.conditions.cacheTtl = 'no fixed TTL';
      },
    ],
    [
      'limited-free storage',
      (quote) => {
        quote.conditions.cacheStorage = 'limited-time-free';
      },
    ],
    [
      'zero write rate',
      (quote) => {
        quote.cost.cache_write = 0;
        quote.required.push('cache_write');
      },
    ],
    [
      'primary evidence substitution',
      (quote) => {
        quote.source.sha256 = '0'.repeat(64);
      },
    ],
    [
      'supplemental evidence substitution',
      (quote) => {
        quote.source.supplemental[0].sha256 = '0'.repeat(64);
      },
    ],
    [
      'evidence date substitution',
      (quote) => {
        quote.source.checkedAt = '2026-12-06';
      },
    ],
    [
      'missing cache evidence',
      (quote) => {
        quote.source.supplemental.shift();
      },
    ],
  ]) {
    await t.test(label, () => {
      assert.throws(
        () =>
          buildCandidate(t, (official) => {
            edit(official.records.find(({ id }) => id === quoteId('glm-5.4')));
          }),
        /Unverified official display tariff/,
      );
    });
  }
});

test('Z.AI cache omission exception cannot be reused by glm-5v-turbo', (t) => {
  assert.throws(
    () =>
      buildCandidate(
        t,
        (official) => {
          const source = official.records.find(({ id }) => id === quoteId('glm-5.4'));
          official.records.push({
            ...structuredClone(source),
            id: quoteId('glm-5v-turbo'),
            model: 'glm-5v-turbo',
          });
        },
        (policy) => {
          const approval = policy.regionalDisplayPolicy.officialPrimaries.find(
            ({ providerId }) => providerId === 'zai',
          );
          approval.byModel['glm-5v-turbo'] = quoteId('glm-5v-turbo');
        },
      ),
    /Unverified official display tariff/,
  );
});

test('a complete Z.AI tariff outside the cache omission exception uses the generic display rules', (t) => {
  const model = 'glm-5v-turbo';
  const id = 'synthetic-zai-complete-cache-terms';
  const completeConditions = {
    ...conditions,
    cacheMinimumInputTokens: 1024,
    cacheTtl: '5m',
  };
  const { read } = buildCandidate(
    t,
    (catalog) => {
      const source = catalog.records.find(({ id }) => id === quoteId('glm-5.4'));
      catalog.records.push({
        ...structuredClone(source),
        id,
        model,
        priceList: 'Synthetic reviewed cache tariff',
        conditions: completeConditions,
      });
    },
    (policy) => {
      policy.regionalDisplayPolicy.officialPrimaries.push({
        providerId: 'zai',
        endpoint,
        priceList: 'Synthetic reviewed cache tariff',
        officialServiceTier: 'standard',
        conditions: completeConditions,
        byModel: { [model]: id },
      });
    },
  );
  assert.equal(read('api/all.json').zai.models[model].pricing_view.summary.quoteId, id);
});

test('Z.AI display approval must match the exact official response and supplemental sources', async (t) => {
  const model = 'glm-5.4';
  for (const [label, edit] of [
    [
      'rates changed in both places',
      (rates) => {
        rates.input *= 2;
      },
    ],
    [
      'primary URL changed in both places',
      (_, source) => {
        source.url = 'https://example.com/pricing.md';
      },
    ],
    [
      'supplemental hash changed in both places',
      (_, source) => {
        source.supplemental[0].sha256 = '0'.repeat(64);
      },
    ],
  ]) {
    await t.test(label, (t) => {
      assert.throws(
        () =>
          buildCandidate(
            t,
            (catalog) => {
              const quote = catalog.records.find(({ id }) => id === quoteId(model));
              edit(quote.cost, quote.source);
            },
            (policy) => {
              const { sourcePriceByModel, reviewedSourceByModel } = zaiApproval(policy);
              edit(sourcePriceByModel[model], reviewedSourceByModel[model]);
            },
          ),
        /Unverified official display tariff/,
      );
    });
  }
});

function reviseZaiFixture(inputs, model, body) {
  const id = quoteId(model);
  const digest = sha256(body);
  const shapeSha256 = zaiPricingShapeSha256(body);
  const { sourcePrice } = readZaiStandardPrices(body, shapeSha256).get(id);
  assert.ok(sourcePrice);
  const record = inputs.catalog.records.find((quote) => quote.id === id);
  const source = { ...record.source, sha256: digest };
  record.cost = sourcePrice;
  record.source = source;
  const approval = zaiApproval(inputs.policy);
  approval.sourcePriceByModel[model] = sourcePrice;
  approval.reviewedSourceByModel[model] = source;
  approval.reviewedPricingResponses[digest] = { body: body.toString('utf8'), shapeSha256 };
  return digest;
}

test('coordinated approval edits cannot change the independently reviewed source dates', (t) => {
  const inputs = fixtureInputs();
  const edited = structuredClone(inputs);
  const model = 'glm-5.4';
  const record = edited.catalog.records.find(({ id }) => id === quoteId(model));
  record.source = structuredClone(record.source);
  record.source.checkedAt = '2026-12-06';
  record.source.supplemental[0].checkedAt = '2026-12-06';
  zaiApproval(edited.policy).reviewedSourceByModel[model] = record.source;
  assert.throws(
    () => buildPreparedCandidate(t, undefined, edited),
    /Unverified official display tariff: us-zai-glm-5.4/,
  );
});

test('coordinated replacement of a Z.AI response and rates requires an independent receipt', (t) => {
  const inputs = fixtureInputs();
  const before = buildPreparedCandidate(t, undefined, inputs);
  const forged = Buffer.from(
    pricing.toString().replace('| GLM-5.4 | \\$1.4 |', '| GLM-5.4 | \\$14 |'),
  );
  const candidate = structuredClone(inputs);
  reviseZaiFixture(candidate, 'glm-5.4', forged);
  assert.throws(
    () => buildPreparedCandidate(t, before.candidate, candidate, pricing),
    /Unverified official display tariff evidence/,
  );
});

function selectIndependentZai(inputs, model = 'glm-5.4') {
  const standard = inputs.catalog.records.find(({ id }) => id === quoteId(model));
  const alternative = {
    ...structuredClone(standard),
    id: `zai-${model}-independently-reviewed`,
    priceList: 'Independent service',
    cost: { ...standard.cost, input: 2 },
    source: { ...standard.source, url: 'https://docs.z.ai/enterprise-pricing', sha256: 'a'.repeat(64) },
  };
  const prior = inputs.catalog.records.findIndex((record) => record.id === alternative.id);
  if (prior < 0) inputs.catalog.records.push(alternative);
  else inputs.catalog.records[prior] = alternative;
  inputs.selection.selection[model] = alternative.id;
  return alternative;
}

test('a display-only Z.AI price cannot enter formal selection', (t) => {
  const inputs = fixtureInputs();
  const baseline = buildPreparedCandidate(t, undefined, inputs);
  const model = 'glm-5.4';
  const id = quoteId(model);
  assert.equal(baseline.read('selection.json')[model], 'cn-zhipu-glm-5.4-standard');
  inputs.selection.selection[model] = id;
  const record = inputs.catalog.records.find((entry) => entry.id === id);
  record.cost = { ...record.cost, input: 14 };
  assert.throws(
    () => buildPreparedCandidate(t, baseline.candidate, inputs),
    /Display-only Z.AI tariff cannot be selected for formal billing: glm-5.4/,
  );
  // Retain all twelve originals. Equivalent labels and endpoints cannot authorize a selected copy.
  for (const [label, edit] of [
    ['missing endpoint', (copy) => { delete copy.endpoint; }],
    ['missing service tier', (copy) => { delete copy.officialServiceTier; }],
    ['uppercase host', (copy) => { copy.endpoint = copy.endpoint.replace('api.z.ai', 'API.Z.AI'); }],
    ['trailing slash', (copy) => { copy.endpoint += '/'; }],
    ['price-list whitespace', (copy) => { copy.priceList += ' '; }],
    ['a new label on the same reviewed tariff', (copy) => { copy.priceList = 'Unverified alias'; }],
    ['HTML version of the same price table', (copy) => {
      copy.priceList = 'Unverified alias';
      copy.source.url = pricingUrl.slice(0, -3);
    }],
    ['document query, fragment and encoded path', (copy) => {
      copy.priceList = 'Unverified alias';
      copy.source.url = 'https://DOCS.Z.AI/guides/overview/%70ricing.md/?version=old#latest-models';
    }],
    ['older response from the same price table', (copy) => {
      copy.priceList = 'Unverified alias';
      const oldBody = pricing.toString().replace('| GLM-5.4 | \\$1.4 |', '| GLM-5.4 | \\$1.6 |');
      copy.source.sha256 = sha256(oldBody);
      copy.source.checkedAt = '2026-12-06';
      copy.cost.input = 1.6;
    }],
  ]) {
    const candidate = fixtureInputs();
    const original = candidate.catalog.records.find((entry) => entry.id === id);
    const copy = { ...structuredClone(original), id: 'zai-glm-5.4-copied' };
    edit(copy);
    candidate.catalog.records.push(copy);
    candidate.selection.selection[model] = copy.id;
    assert.throws(
      () => buildPreparedCandidate(t, baseline.candidate, candidate),
      /Display-only Z.AI tariff cannot be selected for formal billing: glm-5.4/,
      label,
    );
  }
  const identity = { providerId: 'zai', modelId: model, endpoint, priceList };
  assert.equal(isZaiStandardDisplayOnlyIdentity({ ...identity, priceList: 'Independent service' }), false);
  assert.equal(isZaiStandardDisplayOnlyIdentity({ ...identity, endpoint: endpoint + '/enterprise' }), false);
  const independent = fixtureInputs();
  const alternative = selectIndependentZai(independent);
  const approved = buildPreparedCandidate(t, baseline.candidate, independent);
  assert.equal(approved.read('selection.json')[model], alternative.id);
});

test('a newly reviewed price table structure keeps separate historical evidence for unchanged models', (t) => {
  const inputs = fixtureInputs();
  const older = Buffer.from(
    pricing.toString().replace('| GLM-5.3 | \\$1.4 |', '| GLM-5.3 | \\$1.5 |'),
  );
  const olderSha = reviseZaiFixture(inputs, 'glm-5.3', older);
  const before = buildPreparedCandidate(t, undefined, inputs, older);
  const next = Buffer.from(
    older
      .toString()
      .replace('### Latest Models\n', '### Latest Models\n\n')
      .replace('| GLM-5.4 | \\$1.4 |', '| GLM-5.4 | \\$1.6 |'),
  );
  assert.match(readZaiStandardPrices(next).get(quoteId('glm-5.4')).error, /structure changed/);
  const proposed = structuredClone(inputs);
  const nextSha = reviseZaiFixture(proposed, 'glm-5.4', next);
  assert.notEqual(zaiPricingShapeSha256(older), zaiPricingShapeSha256(next));
  const after = buildPreparedCandidate(t, before.candidate, proposed, next);
  const records = after.read('api/all.json').zai.models;
  const quoteFor = (model) =>
    records[model].pricing_view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ quoteId: id }) => id === quoteId(model));
  assert.equal(quoteFor('glm-5.3').sourcePrice.input, 1.5);
  assert.equal(quoteFor('glm-5.3').source.sha256, olderSha);
  assert.equal(quoteFor('glm-5.4').sourcePrice.input, 1.6);
  assert.equal(quoteFor('glm-5.4').source.sha256, nextSha);
  assert.deepEqual(
    after.bytes('api/newapi/ratio_config.json'),
    before.bytes('api/newapi/ratio_config.json'),
  );
});

function assertRejectedPublicEdit(published, plan, reviewed, change, reason, localePath, model) {
  const goodBytes = reviewed.bytes(localePath);
  const goodManifest = reviewed.bytes('manifest.json');
  const { candidateId: originalId, ...manifest } = JSON.parse(goodManifest);
  const catalog = JSON.parse(goodBytes);
  const { models } = catalog.zai ?? catalog;
  const currentModel = models[model];
  const view = currentModel.pricing_view;
  const localized = view.groups
    .flatMap(({ quotes }) => quotes)
    .find(({ quoteId: id }) => id === quoteId(model));
  change(view, localized, currentModel, models);
  const bytes = JSON.stringify(catalog);
  writeFileSync(join(reviewed.candidate, localePath), bytes);
  manifest.files[localePath] = { bytes: Buffer.byteLength(bytes), sha256: sha256(bytes) };
  writeFileSync(
    join(reviewed.candidate, 'manifest.json'),
    JSON.stringify({ ...manifest, candidateId: hash(manifest) }),
  );
  try {
    assert.throws(() => validateOfficialBuild(published, plan, reviewed.candidate), reason);
  } finally {
    writeFileSync(join(reviewed.candidate, localePath), goodBytes);
    writeFileSync(join(reviewed.candidate, 'manifest.json'), goodManifest);
  }
}

function verifyPublicCopyAndQuotePlacement(published, plan, reviewed) {
  const tamper = (change, reason, file) =>
    assertRejectedPublicEdit(published, plan, reviewed, change, reason, file, 'glm-5.4');
  tamper((_, quote, model) => {
    model.cost.publication_expr = quote.billing_expr;
  }, /Wrong provider copy expression/, 'api/i18n/zh/providers/zai.json');
  tamper((_, quote, model) => {
    model.cnyPrice.expr = quote.billing_expr;
    model.cnyPrice.exported = true;
  }, /Wrong public billing expression/, 'api/all.json');
  tamper((view, quote, _, models) => {
    const copy = structuredClone(quote);
    copy.originalQuote.cache = { reason: 'Limited-time Free' };
    models['glm-5v-turbo'].pricing_view.groups = [{ ...view.groups[0], quotes: [copy] }];
  }, /Misplaced Z.AI regional quote/, 'api/i18n/ja/providers/zai.json');
  tamper((_, quote) => {
    quote.unit = 'image';
  }, /Wrong public regional quote fields/, 'api/i18n/zh/providers/zai.json');
  for (const [sourceUrl, reason] of [
    [pricingUrl, /Expected one regional display quote/],
    ['https://docs.z.ai/enterprise-pricing', /Unexpected public Z.AI quote/],
  ]) {
    tamper((view, quote) => {
      const copy = {
        ...structuredClone(quote),
        quoteId: 'zai-glm-5.4-other',
        sourceRecordId: 'official-record:zai-glm-5.4-other',
        priceList: 'Additional public offer',
        source: { ...quote.source, url: sourceUrl },
      };
      Object.assign(copy.originalQuote, {
        id: copy.quoteId,
        priceList: copy.priceList,
        source: { ...copy.originalQuote.source, url: sourceUrl },
        cache: { reason: 'Limited-time Free' },
      });
      view.groups[0].quotes.push(copy);
    }, reason, 'api/i18n/ja/all.json');
  }
}

test('an official Z.AI rate change advances the quote and display approval in the same review candidate', async (t) => {
  const inputs = fixtureInputs();
  const baseline = buildPreparedCandidate(t, undefined, inputs);
  const repriced = Buffer.from(
    pricing
      .toString('utf8')
      .replace(
        '| GLM-5.3 | \\$1.4 | \\$0.26 | Limited-time Free | \\$4.4 |',
        '| GLM-5.3 | \\$1.5 | \\$0.26 | Limited-time Free | \\$4.4 |',
      ),
  );
  const report = await check(baseline.candidate, { pricingBody: repriced });
  const target = report.results.find(({ id }) => id === quoteId('glm-5.3'));
  assert.equal(target.status, 'changed', target.reason);
  const change = report.changes.find(({ id }) => id === quoteId('glm-5.3'));
  assert.ok(change);
  assert.equal(change.candidate.record.cost.input, 1.5);
  const published = publishedCandidate(baseline);
  const proposal = prepareOfficialChanges(published, report, inputs, {
    readResponse: () => repriced,
  });
  assert.equal(proposal.plan.changes.length, 1);
  const approval = proposal.policy.regionalDisplayPolicy.officialPrimaries.find(
    ({ providerId }) => providerId === 'zai',
  );
  assert.equal(approval.sourcePriceByModel['glm-5.3'].input, 1.5);
  assert.equal(approval.reviewedSourceByModel['glm-5.3'].sha256, target.evidence.sha256);
  assert.equal(
    proposal.catalog.records.find(({ id }) => id === quoteId('glm-5.3')).cost.input,
    1.5,
  );

  const stale = buildPreparedCandidate(t, baseline.candidate, inputs);
  assert.throws(
    () => validateOfficialBuild(published, proposal.plan, stale.candidate),
    /Wrong reviewed display rates/,
  );
  assert.throws(
    () => buildPreparedCandidate(t, baseline.candidate, proposal),
    /Unverified official display tariff evidence/,
  );
  const reviewed = buildPreparedCandidate(t, baseline.candidate, proposal, repriced);
  assert.equal(
    validateOfficialBuild(published, proposal.plan, reviewed.candidate),
    reviewed.read('manifest.json').candidateId,
  );
  assert.equal(
    approval.reviewedPricingResponses[target.evidence.sha256].body,
    repriced.toString('utf8'),
  );
  const quote = reviewed
    .read('api/all.json')
    .zai.models['glm-5.3'].pricing_view.groups.flatMap(({ quotes }) => quotes)
    .find(({ quoteId }) => quoteId === target.id);
  assert.equal(quote.sourcePrice.input, 1.5);
  assert.equal(quote.source.sha256, target.evidence.sha256);
  assert.equal(quote.billing_expr, formula({ input: 1.5, output: 4.4, cache_read: 0.26 }));
  assert.deepEqual(
    reviewed.bytes('api/newapi/ratio_config.json'),
    baseline.bytes('api/newapi/ratio_config.json'),
  );

  const tamper = (edit, reason, file = 'api/i18n/zh/all.json', model = 'glm-5.3') =>
    assertRejectedPublicEdit(published, proposal.plan, reviewed, edit, reason, file, model);
  tamper((view) => {
    view.summary.input = 9.8;
  }, /Wrong regional summary/);
  tamper((_, quote) => {
    const input = quote.displayRows.find(({ usageKey }) => usageKey === 'input');
    input.amount = 1.4;
    input.cnyAmount = 9.8;
  }, /Wrong regional amount rows/);
  tamper((_, quote) => {
    quote.sourcePrice.input = 1.4;
  }, /Candidate still displays the old tariff/);
  tamper((_, quote) => {
    quote.sourcePrice.input = 1.4;
    quote.displayRows.find(({ usageKey }) => usageKey === 'input').amount = 1.4;
  }, /Candidate still displays the old tariff/, 'api/i18n/zh/providers/zai.json');
  for (const name of ['api/i18n/zh/all.json', 'api/i18n/zh/providers/zai.json']) {
    tamper((_, quote) => {
      quote.originalQuote.conditions.cacheTtl = '5m';
    }, /Wrong regional original quote conditions/, name);
  }

  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    tamper((_, quote) => {
      quote.originalQuote.cache = { reason: 'Limited-time Free storage with a fixed 5 minute TTL' };
      quote.source.recordSha256 = hash(quote.originalQuote);
    }, /Unexpected public regional record fields/, prefix + 'providers/zai.json');
    tamper((_, quote) => {
      quote.originalQuote.contextNote = 'Limited-time Free storage with a fixed 5 minute TTL';
      quote.source.recordSha256 = hash(quote.originalQuote);
    }, /Unexpected public regional record fields/, prefix + 'all.json', 'glm-5.4');
  }

  tamper((_, quote) => {
    quote.displayFeeTerms = [{
      usageKey: 'cache_read', condition: 'Limited-time Free storage', retentionMinutes: 5,
    }];
  }, /Wrong regional fee terms/, 'api/i18n/zh/providers/zai.json');
  tamper((_, quote) => {
    quote.displayRows[0].conditions.cacheTtl = '5m';
  }, /Wrong regional amount rows/, 'api/i18n/ja/all.json', 'glm-5.4');

  verifyPublicCopyAndQuotePlacement(published, proposal.plan, reviewed);

  const crlf = Buffer.from(repriced.toString('utf8').replaceAll('\n', '\r\n'));
  const laterReport = await check(baseline.candidate, { pricingBody: crlf });
  const later = prepareOfficialChanges(published, laterReport, inputs, {
    readResponse: () => crlf,
  });
  assert.equal(later.plan.digest, proposal.plan.digest);
  assert.notEqual(sha256(crlf), sha256(repriced));
  const staged = mkdtempSync(join(tmpdir(), 'zai-old-proposal-'));
  t.after(() => rmSync(staged, { recursive: true, force: true }));
  const evidenceDir = join(staged, 'receipts');
  await stageZaiEvidence(evidenceDir, {
    policy: proposal.policy,
    previousPolicy: inputs.policy,
    reviewHead: 'a'.repeat(40),
    readProducer: async () => ({
      bytes: repriced,
      checks: report.changes,
      source: proposal.plan.changes[0].candidate.record.source,
      runId: '31',
      attempt: '1',
      artifact: 'cny-official-check-31-1',
    }),
    getResponse: async () => assert.fail('An existing proposal must use its producer artifact'),
  });
  assert.deepEqual(readFileSync(join(evidenceDir, sha256(repriced) + '.md')), repriced);
  assert.equal(JSON.parse(readFileSync(join(evidenceDir, 'evidence.json'))).at(-1).runId, '31');
});

test('a same-provider formal primary stays in place when another Z.AI tariff changes', async (t) => {
  const inputs = fixtureInputs();
  const formal = selectIndependentZai(inputs);
  const baseline = buildPreparedCandidate(t, undefined, inputs);
  const published = publishedCandidate(baseline);
  const pricingBody = Buffer.from(
    pricing.toString().replace('| GLM-5.3 | \\$1.4 |', '| GLM-5.3 | \\$1.5 |'),
  );
  const report = await check(baseline.candidate, { pricingBody });
  const proposal = prepareOfficialChanges(published, report, inputs, { readResponse: () => pricingBody });
  assert.deepEqual(proposal.plan.changes.map(({ id }) => id), [quoteId('glm-5.3')]);
  assert.deepEqual(proposal.plan.changedKeys, []);
  const reviewed = buildPreparedCandidate(t, baseline.candidate, proposal, pricingBody);
  assert.equal(validateOfficialBuild(published, proposal.plan, reviewed.candidate),
    reviewed.read('manifest.json').candidateId);
  assert.deepEqual(reviewed.bytes('selection.json'), baseline.bytes('selection.json'));
  assert.deepEqual(reviewed.bytes('api/newapi/ratio_config.json'), baseline.bytes('api/newapi/ratio_config.json'));
  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    const catalog = reviewed.read(prefix + 'all.json').zai;
    const supplier = reviewed.read(prefix + 'providers/zai.json');
    for (const { models } of [catalog, supplier]) {
      assert.equal(models['glm-5.4'].pricing_view.summary.quoteId, formal.id);
      const [primary, reference] = models['glm-5.4'].pricing_view.groups.flatMap(({ quotes }) => quotes);
      assert.equal(primary.quoteId, formal.id);
      assert.equal(reference.quoteId, quoteId('glm-5.4'));
      assert.equal(reference.selected, false);
      assert.equal(reference.syncable, false);
      assert.equal(reference.billing_expr, undefined);
      assert.equal(models['glm-5.3'].cost.input, 10.5);
    }
  }
  const formalChange = structuredClone(proposal);
  const revisedFormal = formalChange.catalog.records.find((record) => record.id === formal.id);
  revisedFormal.cost.input = 2.1;
  const revisedExpression = formula(revisedFormal.cost);
  formalChange.plan.changedKeys.push('glm-5.4');
  formalChange.plan.changes.push({
    id: formal.id, nativeKey: 'glm-5.4', status: 'changed', selected: true,
    observed: { identity: { providerId: 'zai', modelId: 'glm-5.4' } },
    candidate: { record: revisedFormal, expression: revisedExpression },
  });
  const bothChanged = buildPreparedCandidate(t, baseline.candidate, formalChange, pricingBody);
  assert.equal(validateOfficialBuild(published, formalChange.plan, bothChanged.candidate),
    bothChanged.read('manifest.json').candidateId);
  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    for (const file of [prefix + 'all.json', prefix + 'providers/zai.json']) {
      assertRejectedPublicEdit(published, formalChange.plan, bothChanged, (view) => {
        const primary = view.groups.flatMap((group) => group.quotes).find((q) => q.quoteId === formal.id);
        primary.sourceCurrency = 'CNY';
      }, /Wrong formal primary entry/, file, 'glm-5.4');
      assertRejectedPublicEdit(published, proposal.plan, reviewed, (view) => {
        for (const group of view.groups) group.quotes = group.quotes.filter((q) => q.quoteId !== formal.id);
      }, /Missing formal primary entry/, file, 'glm-5.4');
      assertRejectedPublicEdit(published, proposal.plan, reviewed, (view) => {
        view.summary.input = 999;
      }, /Wrong formal primary summary/, file, 'glm-5.4');
      assertRejectedPublicEdit(published, proposal.plan, reviewed, (_, __, model) => {
        model.cost.input = 999;
      }, /Wrong formal model cost/, file, 'glm-5.4');
      assertRejectedPublicEdit(published, proposal.plan, reviewed, (view) => {
        const quote = view.groups.flatMap((group) => group.quotes).find((q) => q.quoteId === formal.id);
        quote.originalQuote.cost.input = 999;
      }, /Wrong formal primary entry|Unreviewed change to a public Z.AI quote/, file, 'glm-5.4');
    }
  }
  assertRejectedPublicEdit(
    published, proposal.plan, reviewed,
    (view) => { view.summary.quoteId = quoteId('glm-5.4'); },
    /Missing formal primary quote/, 'api/i18n/zh/providers/zai.json', 'glm-5.4',
  );
  assertRejectedPublicEdit(
    published, proposal.plan, reviewed,
    (_, reference) => { reference.billing_expr = formula(reference.sourcePrice); },
    /Wrong regional formula/, 'api/i18n/zh/providers/zai.json', 'glm-5.4',
  );
});

for (const associated of [false, true]) {
  test('independent formal tariff reprices, withdraws and restores' + (associated ? ' with upstream association' : ''), async (t) => {
    const inputs = fixtureInputs();
    const formal = selectIndependentZai(inputs);
    if (associated) formal.upstreamKey = { provider: 'zai', model: 'glm-5.4' };
    const baseline = buildPreparedCandidate(t, undefined, inputs);
    const identity = {
      providerId: 'zai', modelId: formal.model, endpoint: formal.endpoint,
      priceList: formal.priceList, currency: formal.currency,
    };
    const source = {
      id: 'independent-formal-test',
      url: formal.source.url,
      targets: [{ ...identity, quoteId: formal.id, group: 'model', checkWithdrawn: true }],
      parse: ({ body }) => new Map([[formal.id, JSON.parse(body)]]),
    };
    const row = {
      identity, sourcePrice: { ...formal.cost, input: 2.1 },
      sourceUnit: formal.unit, required: formal.required, conditions: formal.conditions,
    };
    async function advance(previous, state, observed, hour) {
      const published = publishedCandidate(previous);
      const body = Buffer.from(JSON.stringify(observed));
      const at = '2026-12-07T' + hour + ':00:00Z';
      const report = await checkOfficialPrices({
        baseline: previous.candidate, adapters: [source], attemptedAt: at,
        getResponse: async () => ({ body, url: source.url, obtainedAt: at }),
      });
      assert.notEqual(report.results[0].status, 'failed', report.results[0].reason);
      const proposal = prepareOfficialChanges(published, report, state);
      const candidate = buildPreparedCandidate(t, previous.candidate, proposal);
      assert.equal(validateOfficialBuild(published, proposal.plan, candidate.candidate),
        candidate.read('manifest.json').candidateId);
      return { proposal, candidate };
    }
    const repriced = await advance(baseline, inputs, row, '08');
    assert.equal(repriced.candidate.read('api/all.json').zai.models[formal.model].cost.input, 14.7);
    const stopped = await advance(repriced.candidate, repriced.proposal, {
      identity, withdrawal: { statement: 'Independent formal tariff withdrawn.' },
    }, '09');
    const restored = await advance(stopped.candidate, stopped.proposal, {
      ...row, restoration: { statement: 'Independent formal tariff restored.' },
    }, '10');
    assert.equal(restored.proposal.plan.changes[0].status, 'restoration');
    assert.equal(restored.proposal.plan.changes[0].selected, false);
    for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
      for (const file of [prefix + 'all.json', prefix + 'providers/zai.json']) {
        assertRejectedPublicEdit(publishedCandidate(stopped.candidate), restored.proposal.plan,
          restored.candidate, (view) => {
            const primary = view.groups.flatMap((group) => group.quotes)
              .find((quote) => quote.quoteId === formal.id);
            primary.lifecycle.state = 'withdrawn';
          }, /Wrong formal primary entry/, file, formal.model);
      }
    }
    const later = await advance(restored.candidate, restored.proposal, {
      ...row, sourcePrice: { ...row.sourcePrice, input: 2.2 },
    }, '11');
    for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
      for (const provider of [later.candidate.read(prefix + 'all.json').zai,
        later.candidate.read(prefix + 'providers/zai.json')]) {
        const model = provider.models[formal.model];
        assert.equal(model.cost.input, 15.4);
        const primary = model.pricing_view.groups.flatMap((group) => group.quotes)
          .find((quote) => quote.quoteId === formal.id);
        assert.equal(primary.lifecycle.state, 'restored');
        assert.deepEqual(primary.originalQuote.upstreamKey, formal.upstreamKey);
        assert.deepEqual(primary.originalQuote.restorationEvidence,
          restored.proposal.policy.lifecycle[formal.model].at(-1).evidence);
      }
    }
  });
}

function repriceDomesticGlm54(inputs) {
  const domesticId = 'cn-zhipu-glm-5.4-standard';
  const domesticRecord = inputs.catalog.records.find(({ id }) => id === domesticId);
  const domesticRates = domesticAdapter.parse({ body: zhipuPricing }).get(domesticId);
  domesticRecord.cost = domesticRates.sourcePrice;
  domesticRecord.conditions = domesticRates.conditions;
  return Buffer.from(
    zhipuPricing
      .toString('utf8')
      .replace(
        '<td>GLM-5.4</td><td data-numeric="true">1M</td><td data-numeric="true">8</td>',
        '<td>GLM-5.4</td><td data-numeric="true">1M</td><td data-numeric="true">9</td>',
      ),
  );
}

test('one daily candidate can update the domestic selection and the foreign display of the same model', async (t) => {
  const model = 'glm-5.4';
  const domesticId = 'cn-zhipu-glm-5.4-standard';
  const foreignId = quoteId(model);
  const inputs = fixtureInputs();
  const domesticBody = repriceDomesticGlm54(inputs);
  const baseline = buildPreparedCandidate(t, undefined, inputs);
  const pricingBody = Buffer.from(
    pricing.toString('utf8').replace('| GLM-5.4 | \\$1.4 |', '| GLM-5.4 | \\$1.5 |'),
  );
  const published = publishedCandidate(baseline);
  const report = await check(baseline.candidate, { pricingBody, domesticBody });
  const proposal = prepareOfficialChanges(published, report, inputs, {
    readResponse: (file) =>
      file === 'responses/' + adapter.id + '.body' ? pricingBody : domesticBody,
  });
  assert.deepEqual(
    proposal.plan.changes.map(({ id, selected }) => [id, selected]),
    [
      [domesticId, true],
      [foreignId, false],
    ],
  );
  assert.deepEqual(proposal.plan.changedKeys, [model]);
  const domesticOnly = structuredClone(proposal);
  const oldInternational = inputs.catalog.records.find(({ id }) => id === foreignId);
  domesticOnly.catalog.records = domesticOnly.catalog.records.map((record) =>
    record.id === foreignId ? oldInternational : record,
  );
  Object.assign(zaiApproval(domesticOnly.policy), zaiApproval(inputs.policy));
  const stale = buildPreparedCandidate(t, baseline.candidate, domesticOnly);
  assert.equal(stale.read('selection.json')[model], domesticId);
  assert.throws(
    () => validateOfficialBuild(published, proposal.plan, stale.candidate),
    /Wrong reviewed display rates/,
  );
  const reviewed = buildPreparedCandidate(t, baseline.candidate, proposal, pricingBody);
  assert.equal(
    validateOfficialBuild(published, proposal.plan, reviewed.candidate),
    reviewed.read('manifest.json').candidateId,
  );
  assert.equal(reviewed.read('selection.json')[model], domesticId);
  const { zai } = reviewed.read('api/all.json');
  const quote = zai.models[model].pricing_view.groups[0].quotes[0];
  assert.equal(quote.quoteId, foreignId);
  assert.equal(quote.sourcePrice.input, 1.5);
});

test('an invalid Z.AI shared table blocks its other change while domestic repricing continues', async (t) => {
  const inputs = fixtureInputs();
  const domesticBody = repriceDomesticGlm54(inputs);
  const baseline = buildPreparedCandidate(t, undefined, inputs);
  const pricingBody = Buffer.from(
    pricing.toString('utf8')
      .replace('| GLM-5.4 | \\$1.4 |', '| GLM-5.4 | \\$0.00 |')
      .replace('| GLM-5.3 | \\$1.4 |', '| GLM-5.3 | \\$1.5 |'),
  );
  const published = publishedCandidate(baseline);
  const report = await check(baseline.candidate, { pricingBody, domesticBody });
  const international = report.results.filter(({ sourceId }) => sourceId === adapter.id);
  assert.equal(international.length, 12);
  assert.ok(international.every(({ status }) => status === 'failed'));
  const results = new Map(report.results.map((result) => [result.id, result]));
  assert.match(results.get(quoteId('glm-5.4')).reason, /rates must be positive/);
  assert.match(results.get(quoteId('glm-5.3')).reason, /shared pricing response requires review/);
  const domesticId = 'cn-zhipu-glm-5.4-standard';
  assert.equal(results.get(domesticId).status, 'changed');
  assert.deepEqual(report.changes.map(({ id }) => id), [domesticId]);

  const proposal = prepareOfficialChanges(published, report, inputs);
  assert.deepEqual(proposal.plan.changedKeys, ['glm-5.4']);
  assert.deepEqual(zaiApproval(proposal.policy), zaiApproval(inputs.policy));

  const work = mkdtempSync(join(tmpdir(), 'zai-mixed-check-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const reportPath = join(work, 'official-check.json');
  writeFileSync(reportPath, JSON.stringify(report));
  const checkReceipt = readZaiCheckEvidence(reportPath, published.version.sourceSha);
  assert.deepEqual(checkReceipt, { bytes: null, checks: [], source: null });
  await stageZaiEvidence(join(work, 'zai-evidence'), {
    policy: proposal.policy,
    previousPolicy: published.policy,
    checkReceipt,
    getResponse: async () => assert.fail('An independent domestic change needs no live Z.AI response'),
  });

  const reviewed = buildPreparedCandidate(t, baseline.candidate, proposal);
  assert.equal(validateOfficialBuild(published, proposal.plan, reviewed.candidate), reviewed.read('manifest.json').candidateId);
  assert.equal(reviewed.read('selection.json')['glm-5.4'], domesticId);
  assert.notEqual(
    reviewed.read('api/newapi/ratio_config.json').data.billing_expr['glm-5.4'],
    published.config.billing_expr['glm-5.4'],
  );
  const view = reviewed.read('api/providers/zai.json').models['glm-5.3'].pricing_view;
  assert.equal(view.groups[0].quotes[0].sourcePrice.input, 1.4);

  const tamper = (change, reason, file) =>
    assertRejectedPublicEdit(published, proposal.plan, reviewed, change, reason, file, 'glm-5.3');
  tamper((_, quote) => {
    quote.displayFeeTerms = [{ usageKey: 'cache_read', retentionMinutes: 5 }];
  }, /Wrong regional fee terms/, 'api/i18n/zh/providers/zai.json');
  tamper((_, quote) => {
    quote.displayRows[0].conditions.cacheTtl = '5m';
  }, /Wrong regional amount rows/, 'api/i18n/ja/all.json');
  tamper((view, quote) => {
    const renamed = 'zai-glm-5.3-renamed-public';
    quote.quoteId = renamed;
    quote.sourceRecordId = renamed;
    quote.originalQuote.id = renamed;
    quote.source.recordSha256 = hash(quote.originalQuote);
    view.summary.quoteId = renamed;
  }, /Missing primary regional quote/, 'api/i18n/zh/providers/zai.json');
  verifyPublicCopyAndQuotePlacement(published, proposal.plan, reviewed);
});

test('official checking keeps all 12 display-only tariffs unchanged and fails closed when storage starts charging', async (t) => {
  const { candidate, read } = buildPreparedCandidate(t, undefined, fixtureInputs());
  const report = await check(candidate);
  const results = report.results.filter(({ sourceId }) => sourceId === adapter.id);
  assert.equal(results.length, tariffs.length);
  for (const [model, rates] of tariffs) {
    const id = quoteId(model);
    const result = results.find((row) => row.id === id);
    assert.equal(result.status, 'unchanged', result.reason);
    assert.equal(result.selected, false);
    assert.deepEqual(result.observed.sourcePrice, rates);
    assert.deepEqual(result.observed.conditions, conditions);
    assert.equal(result.evidence.sha256, createHash('sha256').update(pricing).digest('hex'));
    assert.equal(
      result.evidence.supplemental.cache.sha256,
      createHash('sha256').update(cache).digest('hex'),
    );
    assert.equal(
      result.evidence.supplemental.chat.sha256,
      createHash('sha256').update(chat).digest('hex'),
    );
    const quote = read('api/all.json')
      .zai.models[model].pricing_view.groups.flatMap(({ quotes }) => quotes)
      .find((row) => row.quoteId === id);
    assert.equal(quote.billing_expr, formula(rates));
  }
  assert.equal(
    report.changes.filter(({ id }) => tariffs.some(([model]) => quoteId(model) === id)).length,
    0,
  );

  const charged = Buffer.from(
    pricing
      .toString('utf8')
      .replace(
        '| GLM-5.3 | \\$1.4 | \\$0.26 | Limited-time Free | \\$4.4 |',
        '| GLM-5.3 | \\$1.4 | \\$0.26 | \\$0.10 | \\$4.4 |',
      ),
  );
  const changed = await check(candidate, { pricingBody: charged });
  const target = changed.results.find(({ id }) => id === quoteId('glm-5.3'));
  assert.equal(target.status, 'failed');
  assert.match(target.reason, /no longer limited-time free/);
  assert.ok(!changed.changes.some(({ id }) => id === quoteId('glm-5.3')));

  const pricingWithNewConditions = Buffer.from(
    pricing
      .toString('utf8')
      .replace(
        '### Latest Models',
        'GLM-5.4 Cached Input Storage is charged separately. Caching requires at least 4096 tokens.\n\n### Latest Models',
      ),
  );
  const notice = await check(candidate, { pricingBody: pricingWithNewConditions });
  const noticeTarget = notice.results.find(({ id }) => id === quoteId('glm-5.4'));
  assert.equal(noticeTarget.status, 'failed');
  assert.match(noticeTarget.reason, /pricing text or structure changed/);
  assert.ok(!notice.changes.some(({ id }) => id === quoteId('glm-5.4')));

  const combined = Buffer.from(
    pricingWithNewConditions
      .toString('utf8')
      .replace(
        '| GLM-5.3 | \\$1.4 | \\$0.26 | Limited-time Free | \\$4.4 |',
        '| GLM-5.3 | \\$1.4 | \\$0.26 | \\$0.10 | \\$4.4 |',
      )
      .replace('| GLM-5.4 | \\$1.4 |', '| GLM-5.4 | \\$1.5 |'),
  );
  const mixed = await check(candidate, { pricingBody: combined });
  const failedTariffs = mixed.results.filter(({ sourceId }) => sourceId === adapter.id);
  assert.equal(failedTariffs.length, tariffs.length);
  assert(failedTariffs.every(({ status }) => status === 'failed'));
  assert.match(
    failedTariffs.find(({ id }) => id === quoteId('glm-5.4')).reason,
    /pricing text or structure changed/,
  );
  assert.deepEqual(mixed.changes, []);

  const zeroBody = Buffer.from(
    pricing.toString('utf8').replace('| GLM-5.4 | \\$1.4 |', '| GLM-5.4 | \\$0.00 |'),
  );
  const zero = await check(candidate, { pricingBody: zeroBody });
  const invalid = zero.results.find(({ id }) => id === quoteId('glm-5.4'));
  assert.equal(invalid.status, 'failed');
  assert.equal(invalid.latestSuccessfulAt, null);
  assert.match(invalid.reason, /rates must be positive/);
  assert.deepEqual(zero.changes, []);
});
