export const longContextGroup = 'flagship-standard';

// This text-only note describes the length threshold, not cache eligibility.
export const contextNote =
  /^For models and service tiers with \*\*Long\*\* rates, use \*\*Short\*\* for requests with up to ([1-9]\d{0,2}(?:,\d{3})*|[1-9]\d*) input tokens, including cached input\. Above \1 input tokens, Long rates apply to all input and output tokens in that request\.$/;

export function contextThreshold(text) {
  const thresholds = [];
  for (const line of text.split('\n')) {
    const legacy =
      /^Short context: ≤([1-9]\d*)K input tokens\. Long context: >\1K input tokens\.$/.exec(line);
    const current = contextNote.exec(line);
    if (legacy) thresholds.push(Number(legacy[1]) * 1000);
    if (current) thresholds.push(Number(current[1].replaceAll(',', '')));
  }
  if (thresholds.length !== 1 || !Number.isSafeInteger(thresholds[0]))
    throw Error('Missing or inconsistent OpenAI context threshold');
  return thresholds[0];
}
