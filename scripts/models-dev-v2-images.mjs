import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

function modalities(types) {
  return [
    ...new Set(
      types.map((type) => {
        if (type === 'text') return type;
        if (type.startsWith('image/')) return 'image';
        if (type.startsWith('video/')) return 'video';
        throw Error('Unreviewed image model modality: ' + type);
      }),
    ),
  ];
}

export function imageMetadata(providerId, id, model) {
  const canonicalId = providerId + '/' + id;
  if (
    model?.id !== id ||
    model.canonical_id !== canonicalId ||
    model.type !== 'image' ||
    !model.name?.trim() ||
    !model.description?.trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(model.release_date) ||
    model.status ||
    !model.api?.images
  )
    throw Error('Invalid v2 image model: ' + canonicalId);
  const input = modalities(model.modalities.input);
  const output = modalities(model.modalities.output);
  if (!input.length || !output.includes('image'))
    throw Error('Invalid v2 image modalities: ' + canonicalId);
  const { context, output: maximum } = model.limit;
  if (![context, maximum].every((value) => Number.isSafeInteger(value) && value >= 0))
    throw Error('Invalid v2 image limits: ' + canonicalId);
  const { reasoning, tools, structured_output, temperature } = model.capabilities;
  return {
    id,
    canonical_model_id: canonicalId,
    name: model.name,
    type: model.type,
    family: model.family,
    release_date: model.release_date,
    last_updated: model.last_updated,
    knowledge: model.knowledge,
    open_weights: model.open_weights,
    modalities: { input, output },
    ...(context || maximum
      ? {
          limit: { ...(context && { context }), ...(maximum && { output: maximum }) },
        }
      : {}),
    attachment: input.includes('image'),
    reasoning: reasoning.supported,
    ...(reasoning.effort && { reasoning_options: [{ type: 'effort', values: reasoning.effort }] }),
    tool_call: tools.supported,
    structured_output,
    temperature,
  };
}

export function addV2ImageMetadata(additions, inputs) {
  for (const [providerId, source] of Object.entries(additions.v2Images)) {
    if (
      !['google', 'openai'].includes(providerId) ||
      source.url !== 'https://models.dev/experimental/v2.0/providers/' + providerId + '.json'
    )
      throw Error('Invalid v2 provider: ' + providerId);
    const path = 'naoshengyun/models-dev-v2/' + providerId + '.json';
    const bytes = gunzipSync(readFileSync(new URL('../data/' + path + '.gz', import.meta.url)));
    inputs[path] = createHash('sha256').update(bytes).digest('hex');
    if (inputs[path] !== source.sha256) throw Error('V2 source hash mismatch: ' + providerId);
    const catalog = JSON.parse(bytes);
    if (catalog.id !== providerId) throw Error('V2 provider identity mismatch: ' + providerId);
    for (const [id, entry] of Object.entries(source.models)) {
      const model = catalog.models[id];
      const metadata = imageMetadata(providerId, id, model);
      for (const locale of ['en', 'zh', 'ja']) {
        const models = (additions.locales[locale][providerId] ??= {});
        const description = locale === 'en' ? model.description : entry[locale];
        if (Object.hasOwn(models, id) || !description?.trim())
          throw Error('Duplicate or untranslated v2 image model: ' + locale + '/' + id);
        models[id] = { ...metadata, description };
      }
    }
  }
}
