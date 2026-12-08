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

### Model onboarding and official price maintenance

Before adding a foreign or domestic model, changing its official price, or accepting an upstream model PR, read `docs/agents/model-onboarding.md`. That runbook is the operational entry for metadata synchronization, official evidence, explicit selection, fixed-candidate checks, target-model browser verification and public release evidence.

Always verify model metadata and quotation independently. A selected price does not supply the model's display name, release date, context, output limit or modalities. If the fixed upstream catalog lacks a conventional upstream model, synchronize or fix that metadata before accepting its price-only publication.

Use official undiscounted prices. Foreign original USD is normalized to CNY once at the approved factor of 7; domestic original CNY stays unchanged. Limited-time-free cache storage or writes have no recorded amount, charging condition, formula term or display text, while the official-source adapter must still fail for review if the source starts charging.

All changes use the reviewed PR path, including documentation. Automated upstream and official-price candidates are opened by their App/bot; manual changes may be opened by a User or agent. An agent reviews the actual candidate and evidence, and a User merges with a merge commit after `CNY reviewed build` succeeds. Neither a merged PR nor a deployment response alone proves public release acceptance.
