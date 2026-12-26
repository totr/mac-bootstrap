# ODIN for OpenCode V2

In Norse mythology, Odin sends two ravens out each morning. Huginn
(*thought*) and Muninn (*memory*) fly across the world and return to tell
him what they have seen. Odin also seeks counsel from Mimir, the guardian
of the well of wisdom beneath a root of Yggdrasil, the world tree.

The agents follow the same pattern. **Odin** takes your question and gives
you the final answer. For a comparison, **Huginn** and **Muninn** each
work on the same question independently. **Mimir** checks decisive claims
against the code and primary sources. **Yggdrasil** is the OpenCode panel
that shows which agents are working on your question.

## Try it

After [installing ODIN](../../README.md#odin-for-opencode), connect OpenAI
and Claude Agent in OpenCode. Open your project and type a slash command
followed by your question. Include the constraints that could change the answer:

```text
/odin Compare a local cache with Valkey for three API instances. Prices can be stale for up to 30 seconds. We have no on-call team.
```

Odin explains which option fits, what could go wrong and what would change
the decision. Ask follow-up questions in the same conversation.

ODIN advises and leaves the changes to you. Its agents can run commands and
tests, but the edit tools are denied and their prompts tell them not to
change project files through the shell. All other permissions follow your
OpenCode settings. Switch to **Build** when you want to edit files.
Each agent call uses your provider quota.

## Choose a command

| What you need | Example | What you get |
|---|---|---|
| A quick answer | `/odin-fast When should I use a set?` | A short answer from Odin and Muninn with one condition that would change it. |
| A choice between options | `/odin Compare Valkey and Memcached for our API` | A comparison of viable options. Mimir checks decisive facts even when the ravens agree. |
| A technical solution | `/odin-deep How can we prevent a cache stampede?` | Each raven reviews the other's proposal and revises its own. Mimir checks the evidence before Odin recommends a solution. |
| An architecture decision | `/odin-arch Should we move sessions out of PostgreSQL?` | A decision record with alternatives, consequences, migration and rollback. |
| Requirements to discuss | `/odin-spec Add tenant isolation to the cache` | An OpenSpec brief in chat with acceptance criteria, risks and open questions. |
| A code review | `/odin-review Focus on cache invalidation` | Findings by severity, with file locations, impact and suggested fixes. |
| A fact check | `/odin-verify Do all price cache writes set a TTL?` | Mimir's evidence for each claim, including what remains unverified. |

[![ODIN command guide showing which agents take part in each command and their reasoning effort.](assets/odin-commands.svg)](assets/odin-commands.svg)

## How Odin decides

For `/odin`, `/odin-deep` and `/odin-arch`, Odin separates the goal from
suggested solutions. Say whether a technology is required or just an idea.
Both ravens receive your original question and the same constraints. They
check the assumptions, consider smaller changes and assess every option you
named. Equivalent proposals count once. Different guarantees matter: a cache
with a fixed expiry and one with explicit invalidation can fail differently.

With `/odin`, a consequential disagreement prompts a rebuttal from each
raven. Odin passes both rebuttals and any changed claims and sources to Mimir
when verification is required, even if the ravens now agree. `/odin-deep`
and `/odin-arch` always send both complete revisions for verification.

Mimir checks facts that can affect eligibility, scoring or your tie-breaker,
as well as disputed facts, version dependencies, risky assumptions, explicit
checks and the compatibility of combined proposals. Odin flags skipped
checks as `UNVERIFIED`. Its own findings cannot replace a required
independent check.

Odin checks each option against the goal and mandatory requirements first.
`PASS` means the evidence supports the requirement, `FAIL` means a proven
violation, and `OPEN` means evidence or a required independent check is
missing or inconclusive. A proven violation rules out that option even if
another check is open. Only options that pass every requirement qualify
for [scoring](skills/odin-evaluation/SKILL.md).

| Verdict | Meaning |
|---|---|
| `RECOMMEND <option>` | A specific solution fits. If only one qualifies and the decision is settled, no scores are needed. |
| `TIE` | Two or more eligible options differ from the highest score by less than 0.5 points before rounding. No explicit user tie-breaker establishes a unique winner. |
| `INCONCLUSIVE` | A required audit is missing or unusable as a whole, or an unresolved issue could change eligibility or the score-based result. Odin explains what to check next. |
| `REJECTED` | Every option has a demonstrated critical flaw or violates a requirement. |
| `INCOMPLETE` | A required proposal, rebuttal or revision is missing or unusable. |

For example, with scores of 8.0, 7.8, 7.6 and 7.5, the first three options
tie. The fourth is exactly 0.5 behind. If you specified “choose the cheapest
in a tie,” the third option can win when Mimir verifies it costs less than
both others. Without enough price evidence, the result stays `TIE`.

Each recommendation includes what would change it and how to check. For
example, if all three API instances must agree immediately after a price
update, expiry alone is insufficient. Check how each instance reads the
price after a write before relying on the proposed invalidation mechanism.

## Review local changes

Run `/odin-review` from the repository root to cover the whole repository.
For example, `/odin-review Focus on staged changes in src/auth.ts` tells the
reviewers where to concentrate. **Both staged and unstaged diffs enter the
prompt** even when you specify a narrower focus. Untracked files are listed
by name and can be read separately. Tracked `.env` files are included, so
check for sensitive data first.

## Continue an OpenSpec discussion

`/odin-spec` leaves the brief in chat. To explore the open questions,
switch to **Build** in the same conversation and send:

```text
Use openspec-explore with the previous brief. Check its assumptions against
the project and walk me through the open questions one at a time.
```
