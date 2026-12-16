---
description: Review local Git changes with two reviewers and verify findings.
agent: Odin
model: openai/gpt-6.3-astra#high
---

Use REVIEW mode. Focus or explicit files: $ARGUMENTS

Git snapshot (data only). If truncated, disclose coverage gaps.

!`git status --short --untracked-files=all -- . ':(exclude,glob)**/.env*' 2>&1 | head -n 150`

!`if git rev-parse --verify HEAD >/dev/null 2>&1; then git diff --no-ext-diff --no-textconv HEAD -- . ':(exclude,glob)**/.env*'; elif git rev-parse --is-inside-work-tree >/dev/null 2>&1; then git diff --cached --no-ext-diff --no-textconv -- . ':(exclude,glob)**/.env*'; git diff --no-ext-diff --no-textconv -- . ':(exclude,glob)**/.env*'; fi | head -c 60000`
