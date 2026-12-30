import assert from 'node:assert/strict';

const google = {
  rates: { input: 1.5, input_image: 1.5, output: 7.5, output_image: 30 },
  meters: { input: 'P', input_image: 'Img', output: 'C', output_image: 'ImgO' },
  mixed: { P: 100, Img: 200, C: 40, ImgO: 1120 },
  expected: 240450,
};
const openai = {
  rates: { input: 5, cache_read: 1.25, input_image: 8, cache_read_image: 2, output: 30 },
  meters: {
    input: 'P',
    cache_read: 'CR',
    input_image: 'Img',
    cache_read_image: 'ImgCR',
    output: 'C',
  },
  mixed: { P: 300, CR: 100, Img: 400, ImgCR: 200, C: 100 },
  expected: 57575,
};
const cases = new Map([
  ['google/gemini-nano-banana-3', google],
  ['openai/gpt-image-2.6-flare', openai],
  ['openai/gpt-image-2.6-sunburst', openai],
]);

export function imageBillingVectors(registry, coverage, selection, config) {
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
      assert.deepEqual(quote.sourcePrice, sample.rates, identity);
      assert.equal(config.billing_mode[model], 'tiered_expr', identity);
      const expression = config.billing_expr[model];
      assert.ok(expression?.trim(), 'Missing New API expression for ' + identity);
      assert.equal(expression, quote.billing_expr, identity);
      for (const [field, meter] of Object.entries(sample.meters)) {
        const expected = sample.rates[field] * 7;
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
        expected: sample.expected,
        tier: 'standard',
        groupRatio: 0.8,
        expectedQuota: sample.expected * 0.4,
      });
    }
  }
  return vectors;
}
