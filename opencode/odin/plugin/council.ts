import { active, type Agent } from "./tracker.ts"

// Retain the last round, including resumed sessions, without pulling older
// workers back into view just because their completion arrived late.
export function liveCouncil(agents: Agent[]) {
  const since = agents[0]?.roundStart
  return agents.filter((a, i) => i === 0 || active(a)
    || (since !== undefined && (a.start >= since || a.spans.some(([start]) => start >= since))))
}

// Only disambiguate instances that actually occur in this view.
export function instanceNumbers(agents: Agent[]) {
  const groups = new Map<string, Agent[]>()
  for (const agent of agents.slice(1)) {
    const key = agent.role ?? agent.name
    const group = groups.get(key) ?? []
    group.push(agent)
    groups.set(key, group)
  }
  const numbers = new Map<Agent, string>()
  for (const members of groups.values()) {
    if (members.length < 2) continue
    members.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
    members.forEach((a, i) => numbers.set(a, `#${i + 1}`))
  }
  return numbers
}
