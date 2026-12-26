import type { ModelInfo, SessionInfo, SessionMessageInfo, SessionMessageAssistantTool } from "@opencode/client"
import type { Context, Data } from "@opencode/plugin/tui/context"
import type { Role } from "./art.ts"
import { isOdinCommand } from "./commands.ts"

export type Status = "Working" | "Needs you" | "Done" | "Failed" | "Stopped" | "Idle"
export type Call = {
  name: string
  target: string
  start: number
  end?: number
  status: "running" | "completed" | "error" | "stopped"
}
export type Agent = {
  id: string
  parentID?: string
  name: string
  role?: Role
  model: string
  modelID?: string
  variant?: string
  task: string
  status: Status
  activity: string
  used?: number
  limit?: number
  calls: Call[]
  spans: [number, number][]
  start: number
  end: number
  depth: number
  children: number
  roundStart?: number
}

export const active = (node: Agent) => node.status === "Working" || node.status === "Needs you"

export function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, "0")
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`
}

const profiles = new Map<string, Role>([
  ["Odin", "Odin"], ["OdinDeep", "Odin"],
  ["Huginn", "Huginn"], ["HuginnDeep", "Huginn"],
  ["Muninn", "Muninn"], ["MuninnDeep", "Muninn"],
  ["Mimir", "Mimir"], ["MimirDeep", "Mimir"], ["MimirReview", "Mimir"],
])

// Only expose short labels. Tool output, shell arguments, request headers and
// reasoning never enter the view model.
function label(value: string) {
  return value.slice(0, 512).replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim()
    .replace(/\b(bearer|password|token|secret|api[_-]?key)\b[\s=:]+\S+/gi, "$1 …")
}

function target(tool: SessionMessageAssistantTool, directory: string) {
  if (tool.state.status === "streaming") return ""
  const input = tool.state.input
  const field = (...names: string[]) => {
    for (const key of names) {
      const value = input[key]
      if (typeof value === "string") return label(value)
    }
    return ""
  }
  switch (tool.name) {
    case "grep": case "glob": return field("pattern", "path")
    case "read": case "edit": case "write": {
      const path = field("path", "filePath")
      const prefix = directory.replace(/\/$/, "") + "/"
      return path.startsWith(prefix) ? path.slice(prefix.length) : path
    }
    case "webfetch": return field("url").replace(/^https?:\/\/([^/]*@)?/i, "").split(/[?#]/)[0]
    case "websearch": return field("query")
    case "skill": return field("id", "name")
    case "subagent": case "task": return field("description", "agent")
    default: return field("description")
  }
}

function callInfo(tool: SessionMessageAssistantTool, running: boolean, directory: string): Call {
  const status = tool.state.status
  return {
    name: label(tool.name), target: target(tool, directory),
    start: tool.time.ran ?? tool.time.created, end: tool.time.completed,
    status: status === "streaming" || status === "running" ? (running ? "running" : "stopped") : status,
  }
}

export function summarize(
  session: SessionInfo, history: SessionMessageInfo[], models: ModelInfo[],
  running: boolean, waiting: boolean, now: number,
): Agent {
  const { id, parentID, time } = session
  const boundary = session.revert?.messageID
  const endIndex = boundary ? history.findIndex(m => m.id === boundary) : history.length
  const calls: Call[] = []
  const spans: Agent["spans"] = []
  let turn: number | undefined
  let prompt: number | undefined
  let roundStart: number | undefined
  let latest: Extract<SessionMessageInfo, { type: "assistant" }> | undefined
  let measured: typeof latest
  for (let i = 0; i < endIndex; i++) {
    const m = history[i]
    // Reconstruct the round from delivered root messages, including after a
    // panel remount. A queued command must not clear the running round.
    if (!parentID && m.type === "user") {
      prompt = m.time.created
      if (isOdinCommand(m.text)) roundStart = prompt
    }
    if (m.type === "compaction" && m.status === "completed") measured = undefined
    if (m.type === "user" || m.type === "assistant") turn ??= m.time.created
    if (m.type === "idle") {
      if (turn !== undefined) spans.push([turn, m.time.created])
      for (let j = calls.length - 1; j >= 0 && calls[j].start >= (turn ?? m.time.created); j--) {
        if (calls[j].status === "running") calls[j].status = "stopped"
      }
      turn = undefined
    }
    if (m.type !== "assistant") continue
    latest = m
    if (m.tokens) measured = m
    for (const part of m.content) {
      if (part.type !== "tool") continue
      // Plain follow-ups keep the previous results until they delegate again.
      if (prompt !== undefined && (part.name === "subagent" || part.name === "task") && part.state.status !== "streaming") {
        roundStart = prompt
      }
      calls.push(callInfo(part, running || waiting, session.location.directory))
    }
  }

  const end = running || waiting ? now : time.idle ?? latest?.time.completed ?? time.updated
  if (turn !== undefined || running || waiting) {
    spans.push([turn ?? time.busy ?? time.created, end])
  } else if (!spans.length && time.busy) spans.push([time.busy, end])
  const start = Math.min(time.created, spans[0]?.[0] ?? time.created)

  // Match OpenCode's Context sidebar: last measured step after compaction,
  // never the cumulative token counter on Session.Info.
  const tokens = measured?.tokens
  const used = tokens && tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write
  const findModel = (ref?: SessionInfo["model"]) =>
    ref && models.find(m => m.id === ref.id && m.providerID === ref.providerID)
  const ref = latest?.model ?? session.model
  // The coordinator can switch to Plan/Build before another message arrives.
  const name = label(parentID ? latest?.agent ?? session.agent ?? "Agent" : session.agent ?? latest?.agent ?? "Session")
  const status = waiting ? "Needs you" : running ? "Working"
    : session.outcome === "failed" ? "Failed" : session.outcome === "interrupted" ? "Stopped"
    : session.outcome === "succeeded" ? "Done" : "Idle"
  const last = latest?.content.at(-1)
  const activity = latest?.retry ? "Retrying" : last?.type === "text" ? "Writing reply"
    : last?.type === "reasoning" ? "Thinking" : "Working"
  return {
    id, parentID, name, role: profiles.get(name),
    model: label(findModel(ref)?.name ?? ref?.id ?? "Model unknown"),
    modelID: ref && label(`${ref.providerID}/${ref.id}`), variant: ref?.variant && label(ref.variant),
    task: label(session.title ?? "") || "Untitled session",
    status, activity: status === "Working" ? activity : status,
    used: used || undefined, limit: findModel(measured?.model ?? ref)?.limit.context || undefined,
    calls, spans, start, end: Math.max(start, end), depth: 0, children: 0, roundStart,
  }
}

// Preorder lets both the timeline and the keyboard walk the whole tree, even
// when several children share an agent profile or resume a previous turn.
export function hierarchy(root: string, nodes: Agent[]) {
  const byID = new Map(nodes.map(node => [node.id, node]))
  const children = new Map<string, Agent[]>()
  for (const node of byID.values()) {
    if (!node.parentID) continue
    const group = children.get(node.parentID) ?? []
    group.push(node)
    children.set(node.parentID, group)
  }
  const result: Agent[] = []
  function visit(id: string, depth: number) {
    const node = byID.get(id)
    if (!node) return
    byID.delete(id)
    const group = children.get(id) ?? []
    result.push({ ...node, depth, children: group.length })
    for (const sub of group) visit(sub.id, depth + 1)
  }
  visit(root, 0)
  return result
}

export function snapshot(data: Data, current: string, now: number) {
  const session = data.session
  const root = session.root(current)
  const ids = new Set([root, ...session.family(root), current])
  const jobs = new Map<string, string>()
  for (const job of data.job.list(root)) {
    if (job.status !== "running") continue
    // A delegation belongs to its worker, not to the waiting coordinator.
    const owner = job.kind === "subagent" ? job.childSessionID : job.sessionID
    jobs.set(owner, job.kind)
  }
  const nodes: Agent[] = []
  for (const id of ids) {
    const info = session.get(id)
    if (!info) continue
    const waiting = Boolean(session.permission.list(id)?.length || session.form.list(id, info.location)?.length)
    const job = jobs.get(id)
    const agent = summarize(info, session.message.list(id), data.location.model.list(info.location) ?? [],
      session.status(id) === "running" || Boolean(job), waiting, now)
    if (job && job !== "subagent" && !waiting) agent.activity = `Background: ${job}`
    nodes.push(agent)
  }
  nodes.sort((a, b) => session.get(a.id)!.time.created - session.get(b.id)!.time.created || a.id.localeCompare(b.id))
  return hierarchy(root, nodes)
}

// The TUI restores the direct children on session open. Older grandchildren
// are not necessarily in its store yet. Discover them once, in bounded batches.
// The host handles subsequent session.created events and streamed tool updates.
export async function hydrate(ctx: Pick<Context, "data" | "client">, root: string, signal: AbortSignal) {
  const { session } = ctx.data
  const queue = [...new Set([root, ...session.family(root)])]
  const seen = new Set(queue)
  let failed = false
  async function load(id: string) {
    if (!session.get(id)) await session.sync(id)
    if (signal.aborted) return
    const reads = [session.message.sync(id)]
    if (session.status(id) === "running") reads.push(session.permission.sync(id), session.form.sync(id))
    await Promise.all(reads)
    let cursor: string | undefined
    while (!signal.aborted) {
      const page = await ctx.client.session.list(cursor ? { cursor, limit: 100 } : { parentID: id, limit: 100 }, { signal })
      for (const child of page.data) {
        if (child.parentID !== id || seen.has(child.id)) continue
        seen.add(child.id)
        queue.push(child.id)
      }
      if (!page.cursor.next || page.cursor.next === cursor || !page.data.length) break
      cursor = page.cursor.next
    }
  }
  for (let i = 0; i < queue.length && !signal.aborted;) {
    const batch = queue.slice(i, i + 3)
    i += batch.length
    const results = await Promise.allSettled(batch.map(load))
    failed ||= results.some(r => r.status === "rejected")
  }
  return !failed
}
