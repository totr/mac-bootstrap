---
description: Prepare a read-only brief for a later OpenSpec exploration.
agent: OdinDeep
model: openai/gpt-6.3-astra#xhigh
---

Use SPEC mode to prepare a discussion brief for OpenSpec exploration.
Proposed change: $ARGUMENTS

Inspect relevant code, tests, architecture and any available specifications.
Distinguish confirmed requirements, verified facts (cite sources), proposed
behavior and assumptions. Leave unresolved business decisions to the user.
Only ask now if the goal itself is unclear.

Use the SPEC criteria internally. Return only one self-contained brief in
the user's language, without a winner or scoring matrix. Use these sections:

1. Goal, scope and explicit exclusions
2. Verified current behavior with sources
3. Confirmed functional and non-functional requirements
4. Proposed requirements and testable acceptance criteria
5. Business rules and invariants
6. Alternatives, conflicts between proposals and trade-offs
7. Recommended decisions, evidence, strongest objection and what would change each decision
8. Impact on existing behavior and integrations
9. Edge cases, failure scenarios, risks and assumptions
10. Open questions for the user, most consequential first

Stop after the brief. Do not invoke OpenSpec, create files or implement changes.
