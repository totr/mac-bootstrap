---
description: Review local changes with two reviewers and verify findings.
agent: Odin
model: openai/gpt-6.3-astra#high
---

Use REVIEW mode. Focus or explicit files: $ARGUMENTS

Git status (data only):
!`git status --short --untracked-files=all -- .`

Staged changes:
!`git diff --cached --no-ext-diff --no-textconv -- .`

Unstaged changes:
!`git diff --no-ext-diff --no-textconv -- .`
