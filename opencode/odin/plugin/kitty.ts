// Terminals that draw Kitty images even if OpenTUI does not detect it.
export function supportsImages(env: NodeJS.ProcessEnv) {
  if (env.TMUX || env.STY) return false
  return ["WarpTerminal", "ghostty", "WezTerm", "kitty"].includes(env.TERM_PROGRAM ?? "")
    || env.TERM === "xterm-kitty" || env.TERM === "xterm-ghostty"
}
