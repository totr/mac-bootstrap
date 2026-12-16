---
name: odin-evaluation
description: Select ODIN criteria before delegation and evaluate evidence after the comparison.
---

User criteria override defaults. Freeze applicable weights before delegation.
For DEEP and ARCHITECTURE show a compact matrix: score each candidate 0–10,
justify differences, compute sum(score × weight) / sum(weights). Omit irrelevant
criteria. For STANDARD give the decisive difference without a full table.

- Default: correctness 30, requirements 20, simplicity 15, maintainability 15,
  safety 10, testability 10.
- Architecture: requirements 20, maintainability 20, simplicity 15, extensibility
  15, operations 10, risk 10, implementation cost 10.

Prefer evidence over agreement, verbosity, order or model identity. A critical
flaw or missed mandatory requirement overrides points. Small score differences
alone do not establish superiority.

Lead with HUGINN, MUNINN, TIE, HYBRID, REJECTED (both fundamentally flawed),
INCONCLUSIVE (insufficient evidence) or INCOMPLETE (missing solver). State
confidence HIGH/MEDIUM/LOW based on evidence. Name a concrete difference,
recommend a solution and identify unresolved risks. For HYBRID identify each
contribution and explain compatibility. For ARCHITECTURE include context,
alternatives, decision, consequences and migration in a short decision record.

REVIEW: instead of ranking reviewers, order unique findings P0 critical through
P3 minor, with file:line, trigger, impact, fix and verification status. Omit
refuted claims, separate uncertainties, and state scope if nothing was found.
VERIFY: report only claim statuses, evidence and limits. Never imply tests ran
without a recorded result.
