# Domain docs

This repository uses a single-context layout:

- GLOSSARY.md at the repository root.
- docs/adr/ for architectural decisions.

Before exploring code, read the glossary if present and ADRs relevant to the area.
If a GLOSSARY-MAP.md exists later, follow its links for the relevant contexts.

Missing glossary or ADR files do not block work. Proceed silently.
Create them through domain modeling when terminology or decisions are resolved.

Use established glossary terms in code, tests, issues and explanations.
When a proposal conflicts with an ADR, identify the conflict explicitly before
changing the decision.

For this domain, start with [business context](../domain/README.md), then follow
the task-specific source links there. [Decision history](../domain/DECISION-HISTORY.md)
distinguishes accepted rules, superseded choices and dated execution evidence.
For quotation UI changes, read the [price display contract](../requirements/CNY-PRICE-DISPLAY.md).
If `graphify-out/graph.json` exists, query it for relationships before broad searches;
the graph is a derived navigation aid, not authority for prices or authorization.
