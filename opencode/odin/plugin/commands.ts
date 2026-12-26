// OpenCode 2.6 emits the expanded user message, without a command name.
// Match only the opening of our command templates, never their arguments.
const prefixes = [
  "Use STANDARD mode. Task:",
  "Use FAST mode. Task:",
  "Use DEEP mode. Task:",
  "Use ARCHITECTURE mode. Decision:",
  "Use SPEC mode to prepare a discussion brief for OpenSpec exploration.",
  "Use REVIEW mode. Focus or explicit files:",
  "Use VERIFY mode. Claims:",
]

export function isOdinCommand(text: string) {
  return prefixes.some(prefix => text.startsWith(prefix))
}

const coordinators = new Set(["Odin", "OdinDeep"])

// Switching between the two coordinators keeps the council in view.
export function leavesOdin(previous: string | undefined, agent: string) {
  return previous !== undefined && coordinators.has(previous) && !coordinators.has(agent)
}
