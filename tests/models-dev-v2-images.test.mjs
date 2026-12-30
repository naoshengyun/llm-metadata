import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { addV2ImageMetadata, imageMetadata } from '../scripts/models-dev-v2-images.mjs';
import { imageBillingVectors } from '../scripts/newapi-image-acceptance.mjs';

const registry = JSON.parse(readFileSync('data/naoshengyun/model-additions.json'));
const banana = 'gemini-nano-banana-3';
const targets = [
  ['google', banana, 'Nano Banana 3', 'banana'],
  ['openai', 'gpt-image-2.6-flare', 'GPT Image 2.6 Flare', 'flare'],
  ['openai', 'gpt-image-2.6-sunburst', 'GPT Image 2.6 Sunburst', 'sunburst'],
];

test('pinned image supplements require matching native identities and never import rates', () => {
  const additions = structuredClone(registry);
  additions.v2Images.google.sha256 = '0'.repeat(64);
  assert.throws(() => addV2ImageMetadata(additions, {}), /hash mismatch/);
  const model = JSON.parse(
    gunzipSync(readFileSync('data/naoshengyun/models-dev-v2/google.json.gz')),
  ).models[banana];
  for (const change of [
    { id: 'other' },
    { canonical_id: 'openrouter/' + banana },
    { type: 'chat' },
    { modalities: { input: ['image/png'], output: ['text'] } },
  ])
    assert.throws(() => imageMetadata('google', banana, { ...model, ...change }), /Invalid v2/);
  const metadata = imageMetadata('google', banana, model);
  assert.equal(Object.hasOwn(metadata, 'cost'), false);
  assert.deepEqual(imageMetadata('google', banana, { ...model, cost: { input: 999 } }), metadata);
  assert.deepEqual(metadata.reasoning_options, [
    { type: 'effort', values: ['minimal', 'medium', 'high'] },
  ]);
});

test('reviewed v2 images require matching selected CNY rates and New API exports in every locale', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'v2-images-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const candidate = join(directory, 'candidate');
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', candidate]);
  const read = (file) => JSON.parse(readFileSync(join(candidate, file)));
  const manifest = read('manifest.json');
  const selected = read('selection.json');
  const config = read('api/newapi/ratio_config.json').data;
  const coverage = read('coverage.json');
  const { records } = JSON.parse(readFileSync('data/cny/official-catalog.json'));
  const vectors = imageBillingVectors(registry, coverage, selected, config, records);
  const wrongRate = structuredClone(coverage);
  wrongRate.quotes.find((quote) => quote.quoteId === selected[banana]).sourcePrice.input_image =
    999;
  assert.throws(
    () => imageBillingVectors(registry, wrongRate, selected, config, records),
    /nano-banana/,
  );
  assert.equal(vectors.length, 17);
  const incomplete = structuredClone(config);
  delete incomplete.billing_expr[banana];
  assert.throws(
    () => imageBillingVectors(registry, coverage, selected, incomplete, records),
    /Missing New API/,
  );
  const unpriced = structuredClone(registry);
  unpriced.v2Images.google.models.newImage = {};
  assert.throws(
    () => imageBillingVectors(unpriced, coverage, selected, config, records),
    /Missing New API acceptance/,
  );
  const additions = structuredClone(registry);
  addV2ImageMetadata(additions, {});
  for (const provider of ['google', 'openai']) {
    assert.equal(
      manifest.inputs['naoshengyun/models-dev-v2/' + provider + '.json'],
      registry.v2Images[provider].sha256,
    );
    assert.deepEqual(
      Object.keys(additions.locales.en[provider]),
      targets.filter(([owner]) => owner === provider).map(([, id]) => id),
    );
  }
  for (const [provider, id, , fixture] of targets) {
    const evidence = registry.v2Images[provider].models[id].official;
    const document = gunzipSync(readFileSync('tests/fixtures/image-models/' + fixture + '.md.gz'));
    assert.equal(createHash('sha256').update(document).digest('hex'), evidence.sha256);
    assert.ok(evidence.url.endsWith('/' + id + '.md'));
    assert.ok(document.includes('`' + id + '`'));
    if (id === banana) {
      assert.ok(document.includes('Text, Image, and Video'));
      assert.ok(document.includes('Image and Text'));
      assert.ok(document.includes('**Input token limit**\n131,072'));
      assert.ok(document.includes('**Output token limit**\n65,536'));
    } else {
      assert.ok(document.includes('Input modalities: text, image'));
      assert.ok(document.includes('Output modalities: image'));
    }
    assert.equal(
      selected[id],
      id === banana
        ? 'us-google-' + id + '-developer-standard'
        : 'us-openai-' + id + '-direct-images-standard',
    );
    const rates = records.find((record) => record.id === selected[id]).cost;
    const cny = (key) => Number((rates[key] * 7).toPrecision(15));
    assert.equal(
      config.billing_expr[id],
      id === banana
        ? `tier("standard", p * ${cny('input')} + img * ${cny('input_image')} + c * ${cny('output')} + img_o * ${cny('output_image')})`
        : `tier("standard", p * ${cny('input')} + cr * ${cny('cache_read')} + img * ${cny('input_image')} + img_cr * ${cny('cache_read_image')} + c * ${cny('output')})`,
    );
    assert.equal(config.billing_mode[id], 'tiered_expr');
  }
  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    const catalog = read(prefix + 'all.json');
    const index = read(prefix + 'index.json').models;
    for (const [provider, id, name] of targets) {
      const model = catalog[provider].models[id];
      assert.equal(model.name, name);
      assert.equal(model.release_date, id === banana ? '2026-12-08' : '2026-10-28');
      assert.deepEqual(model.limit, id === banana ? { context: 131072, output: 65536 } : undefined);
      assert.deepEqual(
        model.modalities,
        id === banana
          ? { input: ['text', 'image', 'video'], output: ['text', 'image'] }
          : { input: ['text', 'image'], output: ['image'] },
      );
      assert.ok(model.description);
      assert.deepEqual(
        index.filter((row) => row.providerId === provider && row.id === id),
        [{ providerId: provider, id, name }],
      );
      assert.equal(model.cnyPrice.exported, true);
      assert.equal(model.sourceCost, undefined);
      assert.equal(model.cost.currency, 'CNY');
      assert.equal(model.cost.publication_expr, config.billing_expr[id]);
      assert.equal(model.cnyPrice.expr, config.billing_expr[id]);
      assert.equal(model.pricing_view.summary.quoteId, selected[id]);
      const quotes = model.pricing_view.groups.flatMap((group) => group.quotes);
      assert.equal(quotes.length, id === banana ? 1 : 2);
      assert.deepEqual(
        quotes.filter((quote) => quote.selected).map((quote) => quote.quoteId),
        [selected[id]],
      );
      for (const quote of quotes) {
        assert.equal(quote.syncable, quote.selected);
        assert.equal(quote.billing_expr, quote.selected ? config.billing_expr[id] : undefined);
        if (!quote.selected) assert.match(quote.priceList, /^Batch/);
      }
    }
  }
});

test('a native upstream entry takes precedence over the v2 supplement in every locale', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'v2-upstream-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const candidate = join(directory, 'candidate');
  const upstream = join(directory, 'upstream');
  const policy = 'data/cny/unified-policy.json';
  cpSync(JSON.parse(readFileSync(policy)).upstreamDirectory, upstream, { recursive: true });
  const sourcePath = join(upstream, 'source.json');
  const source = JSON.parse(readFileSync(sourcePath));
  const additions = structuredClone(registry);
  addV2ImageMetadata(additions, {});
  for (const locale of ['en', 'zh', 'ja']) {
    const file = locale + '.json';
    const snapshot = JSON.parse(readFileSync(join(upstream, file)));
    snapshot.google.models[banana] = {
      ...additions.locales[locale].google[banana],
      name: 'Upstream ' + locale,
    };
    const bytes = JSON.stringify(snapshot);
    writeFileSync(join(upstream, file), bytes);
    source.files[file].sha256 = createHash('sha256').update(bytes).digest('hex');
  }
  writeFileSync(sourcePath, JSON.stringify(source));
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    candidate,
    policy,
    'data/cny/official-catalog.json',
    'data/cny/proposed-selection.json',
    upstream,
  ]);
  for (const locale of ['en', 'zh', 'ja']) {
    const path = locale === 'en' ? 'api' : 'api/i18n/' + locale;
    const catalog = JSON.parse(readFileSync(join(candidate, path, 'all.json')));
    assert.equal(catalog.google.models[banana].name, 'Upstream ' + locale);
  }
});
