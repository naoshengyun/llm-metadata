# Exa MCP quota policy

- Exa has a limited paid monthly quota. Do not use it for routine discovery or ordinary searches.
- Use Exa only to verify high-value, current external facts when local code, provided material, or primary official sources are insufficient.
- When Exa is necessary, narrow the query and request the minimum useful number of results and content tokens.

## Agent skills

### Issue tracker

Track issues and specs in `naoshengyun/llm-metadata` on GitHub. Before tracker operations, read `docs/agents/issue-tracker.md`.

### Triage labels

Use the five canonical triage labels. Before triage or changing issue status, read `docs/agents/triage-labels.md`.

### Domain docs

Use the single-context layout. Before codebase exploration or changing domain terminology or decisions, read `docs/agents/domain.md`.

### CNY requirements and decisions

Before interpreting CNY scope, acceptance criteria or decision status, read `docs/requirements/CNY-SOURCE-REGISTRY.md`. Use its fixed source hashes and tracker links; historical tickets are not a new implementation queue.

### Business context and quotation display

For business onboarding, read `docs/domain/README.md`; for historical decisions and superseded rules, follow `docs/domain/DECISION-HISTORY.md`. Before changing price lists, detail cards, currency labels or unavailable states, read `docs/requirements/CNY-PRICE-DISPLAY.md`. Use the knowledge graph as a navigation index and verify conclusions against its linked source documents.

### Official price maintenance workflow

**Process for adding new domestic models to the official CNY catalog:**

1. **Verify official pricing evidence**
   - Consult the official provider pricing page (for example, https://docs.bigmodel.cn/cn/guide/start/pricing for Zhipu BigModel).
   - Record the exact model ID, undiscounted source prices, currency, billing unit, modalities and applicable conditions. Promotional prices are reference-only; future prices require their effective date and a separate reviewed selection.
   - Calculate the SHA-256 hash of the actual response bytes and set `checkedAt` to the actual verification date in YYYY-MM-DD format.

2. **Add the complete record to `data/cny/official-catalog.json`**
   - Follow the established structure: `id`, `provider`, `model`, `priceList`, `origin`, `currency`, `source`, `required`, `cost`, `description`, `officialRegion`, `unit` and evidence-backed `conditions`.
   - Do not add amounts, fee declarations, charging conditions or display text for limited-time-free cache storage or writes. The official-source adapter must still verify the free wording and fail for review if the source starts charging.

3. **Wire up selection, localization and recurring checks**
   - Add an explicit selection to `data/cny/proposed-selection.json` for a new official addition.
   - Register the quote in the relevant `scripts/official-sources/` adapter and add fixed-response tests for normal, malformed and newly charged responses.
   - Add reviewed English, Simplified Chinese and Japanese summaries for every new description in `web/src/lib/pricing-description.ts`.

4. **Verify the reviewed CNY candidate**
   - Run `npm run test:cny`.
   - Build into a new directory with `npm run cny:unified:build -- <new-candidate-dir>`.
   - Run `npm run cny:official:check -- <new-candidate-dir> <new-official-check-dir>` when performing live official verification; the output directory must not exist.
   - Inspect `coverage.json`, `price-diff.json` and `api/newapi/ratio_config.json`: the exact model must be selected and syncable, with the expected expression and no unrelated price changes.

5. **Create and review the PR**
   - Use branch `add/<model>-official-price`, push to the `naoshengyun` remote and submit with `gh pr create`.
   - An agent reviews the fixed candidate and check evidence. Merge through the established approval process with a merge commit, not "Squash and merge".

**Example:** GLM-5.4 uses the official undiscounted CNY rates 8/28/2 per million tokens for input/output/cache_read. Its limited-time-free cache storage is verified at the source but is not recorded as a charge or display condition.
