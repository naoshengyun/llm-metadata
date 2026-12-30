import assert from 'node:assert/strict';

const google = {
  meters: { input: 'P', input_image: 'Img', output: 'C', output_image: 'ImgO' },
  mixed: { P: 100, Img: 200, C: 40, ImgO: 1120 },
};
const openai = {
  meters: {
    input: 'P',
    cache_read: 'CR',
    input_image: 'Img',
    cache_read_image: 'ImgCR',
    output: 'C',
  },
  mixed: { P: 300, CR: 100, Img: 400, ImgCR: 200, C: 100 },
};
const cases = new Map([
  ['google/gemini-nano-banana-3', google],
  ['openai/gpt-image-2.6-flare', openai],
  ['openai/gpt-image-2.6-sunburst', openai],
]);

export function imageBillingVectors(registry, coverage, selection, config, records) {
  const vectors = [];
  for (const [provider, source] of Object.entries(registry.v2Images)) {
    for (const model of Object.keys(source.models)) {
      const identity = provider + '/' + model;
      const sample = cases.get(identity);
      assert.ok(sample, 'Missing New API acceptance cases for ' + identity);
      const matches = coverage.quotes.filter(
        (quote) => quote.providerId === provider && quote.modelId === model && quote.selected,
      );
      assert.equal(matches.length, 1, 'Missing or ambiguous selected quote for ' + identity);
      const [quote] = matches;
      assert.equal(quote.syncable, true, identity);
      assert.equal(quote.nativeKey, model, identity);
      assert.equal(selection[model], quote.quoteId, identity);
      assert.equal(quote.sourceCurrency, 'USD', identity);
      assert.equal(quote.sourceUnit, 'per_million_tokens', identity);
      // The reviewed USD input is independent of all generated rates and expressions.
      const recordsForQuote = records.filter((record) => record.id === quote.quoteId);
      assert.equal(recordsForQuote.length, 1, identity);
      const [record] = recordsForQuote;
      assert.equal(record.provider, provider, identity);
      assert.equal(record.model, model, identity);
      assert.equal(record.currency, 'USD', identity);
      assert.equal(record.unit, 'per_million_tokens', identity);
      assert.deepEqual(
        Object.keys(record.cost).sort(),
        Object.keys(sample.meters).sort(),
        identity,
      );
      assert.deepEqual(quote.sourcePrice, record.cost, identity);
      assert.equal(config.billing_mode[model], 'tiered_expr', identity);
      const expression = config.billing_expr[model];
      assert.ok(expression?.trim(), 'Missing New API expression for ' + identity);
      assert.equal(expression, quote.billing_expr, identity);
      let mixed = 0;
      for (const [field, meter] of Object.entries(sample.meters)) {
        const usd = record.cost[field];
        assert.ok(Number.isFinite(usd) && usd > 0, identity + ' ' + field);
        const expected = Number((usd * 7).toPrecision(15));
        mixed += expected * sample.mixed[meter];
        assert.equal(quote.cnyCost[field], expected, identity + ' ' + field);
        vectors.push({
          name: identity + ':' + field,
          expression,
          tokens: { [meter]: 1 },
          expected,
        });
      }
      vectors.push({
        name: identity + ':mixed',
        expression,
        tokens: sample.mixed,
        expected: mixed,
        tier: 'standard',
        groupRatio: 0.8,
        expectedQuota: Math.round(mixed * 0.4),
      });
    }
  }
  return vectors;
}
