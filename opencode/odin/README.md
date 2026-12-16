# ODIN for OpenCode V2

The repository's `mise.toml` installs four agents, five commands and one skill
under `~/.config/opencode/` via `[dotfiles]`. Follow the [bootstrap instructions](../../README.md)
with a version of mise that supports `mise bootstrap`. Authenticate OpenAI and
Claude Agent on each Mac. Keep credentials outside Git. Check `opencode models`
and `opencode debug agents`; use `/reload` if needed.

| Command | Odin (Astra 6.3) | Huginn (Astra 6.3) | Muninn (Opus 5) | Mimir (Fable alias) |
|---|---|---|---|---|
| `/odin` | high | medium | medium | high if needed |
| `/odin-deep` | xhigh | high | high | high |
| `/odin-arch` | xhigh | high | high | high |
| `/odin-review` | high | medium | medium | medium |
| `/odin-verify` | medium | — | — | high |

Use `/odin Compare two cache strategies` for a short recommendation. Deep and
architecture modes combine cross-review and revision in one follow-up per solver.
Architecture returns a decision record. Verify sends claims directly to Mimir.
Use commands to select Odin's effort explicitly: switching agents manually can
retain the session model. Child overrides and coordination are prompt-driven.

Run `/odin-review` from the repository root. The command inserts Git status
(first 150 lines) and tracked changes (first 60,000 bytes), excluding `.env*`.
Untracked files are listed for separate reading. These fixed Git commands run
when the template expands, outside agent permissions. Review the scope before
sharing changes with providers. Agents cannot edit files or run shell commands.

To check a new machine, run `/odin-verify Check the declared model of Muninn
in opencode/odin/agents/Muninn.md` from this repository, then `/odin Compare
arrays and sets for membership lookup`. Check child models in the session.
These checks use provider quota.
