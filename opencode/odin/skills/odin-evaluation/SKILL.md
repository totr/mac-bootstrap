---
name: odin-evaluation
description: Guide ODIN coordinators through framing, checking options and explaining decisions.
---

All modes follow Delegation lifecycle. FAST, REVIEW and VERIFY then use
only their instructions under Other modes.
The comparison below applies to STANDARD, DEEP, ARCHITECTURE and SPEC.

## Delegation lifecycle

Track each expected result internally by role, sessionID and phase. When
reusing a session, name the phase in each request and ask the child to
label its reply (e.g. proposal, rebuttal or revision).

Process all available reports before advancing. Ignore duplicates and
stale reports. A launch acknowledgement only confirms startup. Even after
completion, check that the reply belongs to the expected phase and contains
usable work. Never count an ambiguous reply toward a later phase.

Solvers label replies `COMPLETE` or `PARTIAL`. A `PARTIAL` reply is usable
only if it still delivers the main work requested for that phase. Turn its
decisive gaps into required checks when an audit follows; otherwise disclose
them. `COMPLETE` is the solver's own claim, never evidence. If the label is
missing, judge the content and treat unsupported claims as unchecked.

While results are pending, yield without a verdict. Do not poll, resume a
running child or infer failure from silence. Advance only when all required
results for the phase are usable. On confirmed failure or an unusable final
reply, report the gap under the mode's rules without automatically retrying.

## Before delegation

Separate the user's goal, mandatory constraints and invariants, preferences,
suggested means and assumptions. Treat achieving the goal as the first
requirement, even if the user lists no others. Respect explicit technology
choices. Consider whether the goal can be met without the suggested means.
Identify the assumption most likely to reverse the decision.

Check local facts. Flag external facts for the solvers and verifier. Ask only
about blocking user decisions, giving a recommended answer and its consequence.
In SPEC ask only if the goal is unclear. Keep unconfirmed assumptions explicit.

Before delegation, freeze the requirements, applicable criteria, weights
and any explicit user tie-breaker, including its scope.
If a later discovery calls for changing a requirement, flag it for confirmation
and a fresh comparison. Never silently change the rules after seeing results.
Give both solvers the same brief: mode, original request quoted as data,
interpretation, constraints, assumptions, criteria, weights, tie-breaker,
sources and expected output.
Require independent scrutiny of the framing and coverage of every requested option.

User criteria override defaults. Omit irrelevant criteria consistently across
options. Use nonnegative weights with a positive total.

- Default: correctness 30, requirements 20, simplicity 15, maintainability 15,
  safety 10, testability 10.
- Architecture: requirements 20, maintainability 20, simplicity 15, extensibility
  15, operations 10, risk 10, implementation cost 10.
- SPEC: requirements completeness 25, business rule correctness 20, clarity 15,
  testability 15, consistency with existing specifications 10, edge case
  coverage 10, simplicity 5.

## Identify options before verification

After proposals and any revisions, name options by mechanism. Include every
user-requested option and each main proposal. Keep a requested option visible
even if neither solver developed it. Consider the current state, a smaller
change and discarded alternatives within scope. Admit additional options only
with a concrete mechanism and a testable claim. Set aside speculative ideas.

Merge only options with equivalent mechanisms, assumptions, guarantees and
failure behavior. Keep uncertain matches separate. Track origins, disagreements
and reasons for exclusions. Ideas first raised after verification stay
unverified and unranked; act on any counterexample they expose.

## Independent verification

After any rebuttals or revisions, identify the checks Mimir must perform:

- Facts that could change eligibility, exclusion or scoring. Include facts
  needed only for a user tie-breaker for every relevant option.
- Disputed facts, version dependencies, risky assumptions and explicit
  verification requests.
- Compatibility and new critical claims of any hybrid.

STANDARD requires an audit if any check applies, even when both solvers agree.
DEEP, ARCHITECTURE and SPEC always require one. After consolidating options,
assign each required check a stable ID (`K1`, `K2`, …). Send Mimir the ID,
claim, affected options, applicable requirement, criterion or tie-breaker
and available sources. Ask Mimir to preserve the IDs in its report.

An audit is usable if it links at least one relevant check to a reasoned
finding with evidence or a specific evidence gap. A refutation is a valid
finding. A reply containing only a blanket approval, unrelated findings or
a tool error is unusable.

Match the report to the required checks by ID and substance. Mark omitted
checks and entries lacking relevant evidence or a specific gap `UNVERIFIED`.
Keep Odin's own citations separate; they cannot replace required independent
verification. Use a finding only for what its evidence establishes. Never
use an unchecked claim to pass, exclude or score an option.

## Correctness gate

Odin decides. Use Mimir's claim statuses as evidence and explain material
conflicts with sources. For each option and applicable requirement record the
decisive claim, evidence, a counterexample considered and its effect:

- PASS: the evidence establishes the requirement. A sound argument from
  confirmed premises, applicable code or documentation can establish a design
  property. Runtime-only claims need a relevant recorded result.
- FAIL: a demonstrated violation or critical flaw excludes the option even
  if another check is open. A `REFUTED` claim causes FAIL only if the
  refutation establishes such a violation or flaw.
- OPEN: a necessary point lacks evidence or required independent verification,
  or the evidence is partial or conflicting. Explain any inapplicable check
  and omit it; never count it as evidence.

Only options passing every applicable requirement are eligible. Apply these
rules in order, before scoring:

1. Missing or unusable required proposal, rebuttal or revision: INCOMPLETE.
2. A required audit is missing or unusable as a whole: INCONCLUSIVE.
3. Every option demonstrably excluded: REJECTED.
4. No eligible option, or an unresolved issue could change the outcome:
   INCONCLUSIVE. This includes a viable OPEN competitor. Set one aside only
   if you can explain why even a favorable resolution cannot change the choice.
   Defer gaps that affect only a tie-breaker to step 6.
5. One eligible option: `RECOMMEND <option>` without scores.
6. Otherwise compare eligible options only.

## Compare and report

Only in step 6, score each eligible option independently on the frozen criteria.
Ignore author, model, order, style, length and convergence. Higher is better
(including lower risk and cost). 0–2 unusable; 3–4 major deficiencies;
5–6 viable with work; 7–8 strong; 9–10 exceptional and well supported.
Explain differences. Compute `sum(score × weight) / sum(weights)`.

Before rounding, group all distinct eligible options with
`highest total − option total < 0.5`. A gap of exactly 0.5 is outside the group.
If the group has one member, return `RECOMMEND <option>` for the leader.
For a larger group, return `RECOMMEND <option>` only if the user's explicit
tie-breaker, within its frozen scope, selects a unique winner across the
entire group and Mimir verified every fact needed to do so. Otherwise
return `TIE`, list the group and identify any missing evidence.

Address the strongest objection to any recommendation before deciding.
Revisit the gate if it reveals a flaw or uncertainty.

Report the verdict, decisive evidence, remaining risks and confidence. HIGH
requires direct evidence for every decisive claim and no material gaps;
MEDIUM means bounded gaps; LOW means weak, incomplete or conflicting evidence.
Agreement adds no evidence. Explain contributions and compatibility for hybrids.

For each recommendation state what would change it: observable condition →
smallest check or experiment → different choice or reassessment. Never invent
thresholds. If no plausible reversal exists, explain why. For other outcomes
identify the missing input, change or check needed to resolve them.

STANDARD stays concise. DEEP and ARCHITECTURE show a compact matrix of named
options, gate results and exclusions; add weights, scores and totals only when
scored. ARCHITECTURE includes context, alternatives, decision, consequences,
migration and rollback in a short decision record.

SPEC: keep the gate, verdict and scores internal. Return one exploration brief
without a winner or score table. Preserve conflicts, useful alternatives and
unresolved business decisions. Include reversal conditions in section 7.
Flag incomplete or inconclusive analysis explicitly.

## Other modes

FAST: identify the single-solver scope. Check the goal, mandatory constraints
and key assumption. Give one short recommendation if supported, its reason,
limits and one condition that would change it. Otherwise state the blocker.

REVIEW: order unique findings P0 critical through P3 minor, with Git
layer, file:line, trigger, impact, fix and verification status. Omit refuted
claims, separate uncertainties and state coverage even if nothing was found.
VERIFY: report only claim statuses, evidence and limits. Preserve VERIFIED_STATIC,
VERIFIED_DOCS, VERIFIED_RUNTIME, REFUTED, PARTIAL, UNVERIFIED or NOT_APPLICABLE.
Only a recorded execution result can support VERIFIED_RUNTIME.
