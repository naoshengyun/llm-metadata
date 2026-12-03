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

1. **Verify official pricing source**
   - Consult the official provider pricing page (e.g., https://docs.bigmodel.cn/cn/guide/start/pricing for Zhipu BigModel)
   - Extract exact token prices in CNY
   - Calculate or verify the SHA256 hash of the source page

2. **Add entry to `data/cny/official-catalog.json`**
   - Create a new record following the established format (reference existing entries like GLM 5.3)
   - Include: `id`, `provider`, `model`, `priceList`, `origin`, `currency`, `source` (with URL and SHA256), `required` fields, `cost`, `description`, `officialRegion`, `unit`
   - Add `feeDeclarations` for any free or conditional services (e.g., cache storage)
   - Set `checkedAt` to the verification date in YYYY-MM-DD format

3. **Create a feature branch and PR**
   - Branch name: `add/<model>-official-price` (e.g., `add/glm-5.4-official-price`)
   - Push to `naoshengyun` remote
   - Use `gh pr create` to submit the PR with clear description of pricing and source

4. **Verify the build**
   - Run `npm run build` to ensure the catalog generates correctly
   - Check that output files appear in `dist/api/models/` with expected structure
   - Confirm no new build warnings introduced

5. **Review and merge**
   - PR is reviewed by agent following established approval process
   - Merge via agent to maintain audit trail (do not use "Squash and merge")

**Example:** Adding GLM 5.4 at 8/28/2 CNY per million tokens input/output/cache_read
