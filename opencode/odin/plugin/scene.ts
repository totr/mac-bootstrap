import { fitImage, mix, roles, runes, type Placement } from "./art.ts"
import { instanceNumbers, liveCouncil } from "./council.ts"
import { active, duration, type Agent, type Call } from "./tracker.ts"

export const night = "#081521"
const light = "#f4eddd", text = "#c5d6e2", muted = "#8ca7bb"
const gold = "#f4d396", bronze = "#987440", line = "#334b5b", red = "#ff8983"
const green = "#76e5a5", orange = "#ffad60"
const tint = (a: Agent) => a.role ? roles[a.role] : "#9bc5ec"
const name = (a: Agent) => a.role ?? a.name
const spaced = (s: string) => Array.from(s.toUpperCase()).join(" ")
const count = (n: number, title: string) => `${n} ${title}${n === 1 ? "" : "s"}`
const tokens = (n?: number) => n === undefined ? "—" : n >= 10000 ? `${Math.round(n / 1000)}k` : String(n)
const diamonds = (v?: string) => {
  const effort = ["low", "medium", "high", "xhigh"].indexOf(v ?? "") + 1
  return effort ? "◆".repeat(effort) + "◇".repeat(4 - effort) : ""
}
const icons = { Working: "▆", "Needs you": "!", Awaiting: "▃", Done: "✓", Stopped: "■", Failed: "×", Idle: "○" }
const equalizers = {
  Working: { ticks: 1, frames: ["▂▅▇▃", "▄▇▅▂", "▆▅▃▄", "▇▃▂▆", "▅▂▄▇", "▃▄▆▅", "▂▆▄▃", "▁▄▅▂"] },
  Awaiting: { ticks: 4, frames: ["▂▃▂▁", "▂▄▃▂", "▃▄▅▂", "▂▃▄▂", "▁▂▃▁", "▁▂▂▁"] },
}
const badgeWidth = 4 + 1 + "Needs you".length
const flowTicks = 14 // ~1.5 s at the panel's 110 ms cadence
type Segment = [x: number, y: number, stroke: string, arrow: string]
const colors = { Working: green, "Needs you": orange, Awaiting: gold, Done: green, Stopped: muted, Failed: red, Idle: muted }
const statusColor = (a: Agent) => colors[a.status]
const callIcon = { completed: "✓", running: "▸", stopped: "■", error: "×" }

function activity(a: Agent) {
  const pending = a.calls.filter(c => c.status === "running")
  const call = pending[0] ?? a.calls.at(-1)
  if (!call || (!pending.length && active(a))) return a.activity
  const also = pending.length > 1 ? ` +${pending.length - 1}` : ""
  return `${callIcon[call.status]} ${call.name}${also}  ${call.target}`
}

function spark(a: Agent, width: number) {
  const counts = Array<number>(width).fill(0)
  for (const c of a.calls) {
    const pos = Math.floor(width * (c.start - a.start) / Math.max(1, a.end - a.start))
    counts[Math.min(width - 1, Math.max(0, pos))]++
  }
  const max = Math.max(1, ...counts)
  return counts.map(n => "▁▂▃▄▅▆▇█"[Math.ceil(7 * n / max)]).join("")
}

export type Cell = { ch: string; fg: string; bg: string; bold: boolean }
export type View = "graph" | "detail" | "timeline" | "activity"
export type Options = {
  agents: Agent[]
  selected?: string
  view?: View
  offset?: number
  demo?: boolean
  sidePanel?: boolean
  historyDetail?: boolean
  warning?: string
}

// Keep terminal cell offsets independent of UTF-16 indices in titles and paths.
const widthOf = (globalThis as { Bun?: { stringWidth(s: string): number } }).Bun?.stringWidth
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

// Status and focus must not redistribute height among visible cards.
function panelCards(agents: Agent[], selected: number, rows: number) {
  const first = Math.max(1, selected - rows + 2)
  const visible = [agents[0], ...agents.slice(first, first + rows - 1)]
  const order = visible.map(a => ({ a, height: 1 }))
  let free = rows - order.length
  for (const height of [4, 5, 6, 7, 8]) {
    for (const card of order) {
      if (free < height - card.height) break
      free -= height - card.height
      card.height = height
    }
  }
  for (const card of order) {
    if (card.height === 1 && free > 0) {
      card.height++
      free--
    }
  }
  return order
}

export function scene(columns: number, rows: number, graphics: boolean, options: Options) {
  const { view = "graph" } = options
  const live = view === "graph" || (view === "detail" && !options.historyDetail)
  const agents = live ? liveCouncil(options.agents) : options.agents
  const overview = options.sidePanel && view === "graph"
  const images: Placement[] = []
  const width = Math.max(1, Math.min(177, columns))
  const side = view === "graph" && (options.sidePanel || (live && (agents.length > 4 || width < 76)))
  const vertical = side && (width < 45 || rows < 22)
  const topMargin = overview && rows > 9 ? 1 : 0
  const fillHeight = options.sidePanel || side || view === "activity" || view === "timeline"
  const height = Math.max(1, fillHeight ? rows - topMargin : Math.min(graphics || view !== "graph" ? 47 : 34, rows))
  let maxOffset = 0
  const mid = Math.floor(width / 2)
  const footer = height - 1
  const blank = { ch: " ", fg: text, bg: night, bold: false }
  const canvas = Array.from({ length: height }, () => Array<Cell>(width).fill(blank))
  const current = agents.find(a => a.id === options.selected) ?? agents.find(a => a.status === "Needs you")
    ?? agents.find(a => a.parentID && active(a)) ?? agents[0]
  const selected = Math.max(0, agents.indexOf(current))
  const numbers = instanceNumbers(agents)
  const sessionName = (a: Agent, label = a.name) => numbers.has(a) ? `${label} ${numbers.get(a)}` : label
  const root = agents[0]
  const workers = agents.slice(1).filter(active)
  const stateOf = (a: Agent) => a === root && workers.length > 0 && (a.status === "Idle" || a.status === "Done")
    ? "Awaiting" : a.status
  const origin = overview && root
    ? root.roundStart ?? root.spans.at(-1)?.[0] ?? root.start
    : agents.reduce((t, a) => Math.min(t, a.start), Infinity)
  const end = agents.reduce((t, a) => Math.max(t, a.end), 0)
  const elapsed = (a: Agent) => duration(a.end - Math.max(origin, a.start))
  const lights: [number, number, string, string][] = []
  const indicators: { x: number; y: number; state: keyof typeof equalizers; bars: number }[] = []
  const borders: { x: number; y: number; w: number; h: number; color: string }[] = []
  const paths: { segments: Segment[]; start: number; stop: number; turn: number }[] = []

  function write(x: number, y: number, s: string, fg = text, max = width - x, bold = false, bg?: string) {
    if (!canvas[y] || x < 0 || max < 1) return
    const stop = Math.min(width, x + max)
    const put = (ch: string) => {
      canvas[y][x] = { ch, fg, bg: bg ?? canvas[y][x].bg, bold }
      x++
    }
    if (/^[\x20-\x7e]*$/.test(s) || !widthOf) {
      const chars = Array.from(s)
      const room = stop - x
      for (let i = 0; i < Math.min(room, chars.length); i++) put(i === room - 1 && chars.length > room ? "…" : chars[i])
      return
    }
    const clip = widthOf(s) > stop - x
    for (const { segment } of graphemes.segment(s)) {
      const size = widthOf(segment)
      if (x + size > stop - Number(clip)) break
      if (size === 0) continue
      put(segment)
      for (let i = 1; i < size; i++) put("")
    }
    if (clip) put("…")
  }
  function center(x: number, y: number, s: string, color = gold) {
    write(Math.max(0, x - Math.floor(s.length / 2)), y, s, color, width, true)
  }
  function statusIcon(right: number, y: number, state: keyof typeof icons, bars: number) {
    if (state === "Working" || state === "Awaiting") {
      indicators.push({ x: right - bars + 1, y, state, bars })
      return
    }
    write(right, y, icons[state], colors[state], 1, true)
    if (state === "Needs you") lights.push([right, y, icons[state], colors[state]])
  }
  function statusBadge(a: Agent, x: number, y: number, room: number) {
    const state = stateOf(a)
    // Anchor the label and indicator independently, like the metrics below.
    let bars = Math.min(4, room - "Needs you".length - 1)
    write(x, y, state, colors[state], room, true)
    // A resumed worker can have runs from earlier prompts in the same session.
    const since = root.roundStart ?? root.start
    const runs = a === root ? 0 : a.spans.filter(([start]) => start >= since).length
    if (runs > 1) {
      const label = `R${runs}`
      const free = room - state.length - 1 // gap before the indicator
      const icon = state === "Working" ? bars : 1
      const suffix = free >= icon + 3 + label.length ? ` · ${label}` : ` ${label}`
      if (free > suffix.length) {
        write(x + state.length, y, suffix, muted)
        bars = Math.min(bars, free - suffix.length)
      }
    }
    if (bars > 0) statusIcon(x + room - 1, y, state, bars)
  }
  function frame(x: number, y: number, w: number, h: number, a: Agent) {
    const focus = a === current
    const color = a === root ? roles.Odin : tint(a)
    const state = stateOf(a)
    const accent = state === "Failed" || state === "Needs you" ? colors[state]
      : a === root || state === "Working" ? color : colors[state]
    const edge = state === "Failed" || state === "Needs you" ? accent : mix(line, accent, focus ? 0.76 : 0.42)
    if (active(a) || state === "Awaiting") borders.push({ x, y, w, h, color: accent })
    for (let j = 1; j < h - 1; j++) {
      write(x, y + j, "│", edge)
      write(x + w - 1, y + j, "│", edge)
    }
    for (const bottom of [false, true]) {
      const row = y + (bottom ? h - 1 : 0)
      write(x, row, (bottom ? "╰" : "╭") + "─".repeat(w - 2) + (bottom ? "╯" : "╮"), edge)
      for (const i of [x + 2, x + w - 3]) write(i, row, focus ? "◆" : "◇", focus ? gold : color)
    }
  }
  function meter(x: number, y: number, w: number, a: Agent, layout: "normal" | "inline" | "labeled" = "normal") {
    const pct = a.used !== undefined && a.limit ? Math.round(100 * a.used / a.limit) : undefined
    const short = w < (layout === "inline" ? 23 : 17)
    const value = short ? tokens(a.used) : `${tokens(a.used)} / ${tokens(a.limit)}`
    const color = pct && pct >= 90 ? red : pct && pct >= 75 ? gold : tint(a)
    const inline = layout === "inline"
    const label = layout === "labeled" ? "Context" : inline ? (w >= 28 ? "CTX " : "") : w >= 26 ? "CONTEXT  " : w >= 21 ? "CTX " : ""
    const percent = pct === undefined ? "—" : `${pct}%`
    write(x, y, label, muted)
    if (layout === "labeled") write(x, y + 1, `${tokens(a.used)} / ${tokens(a.limit)}`, text, w)
    else write(x + label.length, y, value, light, w - label.length - 5)
    write(x + w - percent.length, y, percent, color, percent.length, true)
    const left = inline ? label.length + (short ? 6 : 14) : 0
    const length = inline ? w - left - 5 : w
    if (length < 1) return
    const barY = y + (inline ? 0 : layout === "labeled" ? 2 : 1)
    const n = Math.min(length, Math.round(length * (pct ?? 0) / 100))
    write(x + left, barY, "━".repeat(n), color)
    write(x + left + n, barY, "━".repeat(length - n), line)
  }
  function heading(x: number, y: number, w: number, title: string) {
    write(x, y, "─".repeat(w), bronze)
    write(x + 2, y, `◇  ${spaced(title)}  ◇`, gold, w - 3, true)
  }
  function timeColumn(t: number, w: number) {
    return Math.max(0, Math.min(w - 1, Math.round((t - origin) / Math.max(1, end - origin) * (w - 1))))
  }
  function timeScale(x: number, y: number, w: number) {
    const total = Math.max(0, end - origin)
    const last = duration(total)
    write(x, y, "00:00", muted)
    if (total < 1000) return
    write(x + w - last.length, y, last, muted)
    const minStep = total / 1000 / Math.min(5, Math.max(1, Math.floor(w / 12)))
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]
      .find(seconds => seconds >= minStep) ?? Math.ceil(minStep / 3600) * 3600
    let next = 7
    for (let t = step * 1000; t < total; t += step * 1000) {
      const label = duration(t)
      const left = timeColumn(origin + t, w) - Math.floor(label.length / 2)
      if (left < next || left + label.length + 2 > w - last.length) continue
      write(x + left, y, label, muted)
      next = left + label.length + 2
    }
  }
  function lane(x: number, y: number, w: number, a: Agent) {
    write(x, y, "─".repeat(w), line)
    for (const [start, finish] of a.spans) {
      if (finish <= origin && start < origin) continue
      const left = timeColumn(start, w)
      write(x + left, y, "━".repeat(Math.max(1, timeColumn(finish, w) - left + 1)), tint(a))
    }
  }
  function eventRow(x: number, y: number, w: number, a: Agent, call?: Call) {
    const time = overview ? call?.end ?? call?.start ?? a.end : call?.start ?? a.end
    const state = call ? call.status === "completed" && call.end !== undefined
      ? `${Math.max(0, call.end - call.start)} ms` : call.status : a.status
    const color = !call ? statusColor(a) : state === "running" ? tint(a) : state === "error" ? red : muted
    write(x, y, duration(time - origin), muted, 7)
    let tx = x + 8
    if (view !== "detail" && (w >= 48 || view === "activity" || overview)) {
      const size = (overview || view === "activity") && w < 60 && !numbers.has(a) ? 6 : 10
      write(tx, y, overview && a === root ? "Odin" : sessionName(a, name(a)), tint(a), size, true)
      tx += size + 1
    }
    write(tx, y, call ? callIcon[call.status] : icons[a.status], color)
    const showState = x + w - tx >= state.length + 12 && !(overview && !call)
    const value = call ? `${call.name}  ${call.target}` : overview ? a.status : a.task
    write(tx + 2, y, value, overview && !call ? color : light, x + w - tx - (showState ? state.length + 3 : 2))
    if (showState) write(x + w - state.length, y, state, color)
  }
  function log(y: number) {
    const count = footer - y - 1
    if (count < 1) return
    const history = view === "activity"
    heading(overview ? 1 : 3, y, width - (overview ? 2 : 6), "Activity")
    const events = agents.flatMap(a => {
      const calls = overview ? a.calls.filter(c => c.start >= origin || c.status === "running")
        : history ? a.calls : a.calls.slice(-count)
      const list: { a: Agent; time: number; call?: Call }[] = calls.map(call => ({ a, call, time: call.end ?? call.start }))
      if (!active(a) && a.status !== "Idle" && (!overview || (a.end >= origin && stateOf(a) !== "Awaiting"))) {
        list.push({ a, time: a.end })
      }
      return list
    })
    const pad = history || overview ? 2 : 5
    if (history) maxOffset = Math.max(0, events.length - count)
    const offset = Math.min(options.offset ?? 0, maxOffset)
    if (history && width >= 45 && events.length) {
      const range = ` ${offset + 1}–${Math.min(events.length, offset + count)}/${events.length} `
      write(width - range.length - 4, y, range, text)
    }
    events.sort((a, b) => {
      if (overview) {
        const running = Number(b.call?.status === "running") - Number(a.call?.status === "running")
        if (running) return running
      }
      return b.time - a.time
    }).slice(offset, offset + count).forEach(({ a, call }, i) => eventRow(pad, y + i + 1, width - 2 * pad, a, call))
    if (!events.length) write(pad, y + 1, "No tool calls yet", muted)
  }
  // Cards always get first claim on the height. Never show a partial timeline.
  function roundSummary(y: number) {
    const free = footer - y
    if (!overview || free < 3) return
    const timeline = free >= 7 && free >= agents.length + 3
    if (free >= 15 && free >= agents.length + 5) y++
    if (timeline) {
      heading(1, y, width - 2, "Timeline")
      const time = ` ${duration(end - origin)} `
      if (width >= 40) write(width - time.length - 2, y, time, light)
      y++
      const size = width >= 50 ? 13 : 10
      if (footer - y >= agents.length + 3) timeScale(size + 2, y++, width - size - 6)
      for (const a of agents) {
        const state = stateOf(a)
        const label = a === root ? "Odin" : sessionName(a, name(a))
        write(2, y, label, tint(a), size - 1, true)
        lane(size + 2, y, width - size - 6, a)
        if (state !== "Working" && state !== "Awaiting") statusIcon(width - 2, y, state, 1)
        y++
      }
      if (footer - y >= 5) y++
    }
    log(y)
  }
  function detail(a: Agent) {
    const picture = graphics && a.role && width >= 68 && height >= 18
    const x = picture ? 23 : 2
    const w = width - x - 2
    if (picture && a.role) images.push(fitImage(a.role, 2, 1, 18, 9))
    heading(0, 0, width, "Agent")
    write(x, 1, `${sessionName(a)} · ${a.status} · ${elapsed(a)}`, tint(a), w, true)
    write(x, 2, `${a.modelID ?? a.model}  ${a.variant ?? ""}`, light, w)
    write(x, 3, a.task, text, w)
    meter(x, 5, w, a)
    const left = a.used !== undefined && a.limit ? `${Math.max(0, a.limit - a.used).toLocaleString("en-US")} left` : "remaining unknown"
    write(x, 7, `${a.used?.toLocaleString("en-US") ?? "—"} used · ${left}`, muted, w)
    write(x, 9, `${a.activity}  ·  ${count(a.calls.length, "call")}  ·  ${count(a.spans.length, "run")}`, statusColor(a), w)
    if (footer < 12) return
    const counts = new Map<string, number>()
    for (const c of a.calls) counts.set(c.name, (counts.get(c.name) ?? 0) + 1)
    write(2, 10, Array.from(counts, ([tool, n]) => `${tool} ×${n}`).join("   "), muted, width - 4)
    heading(0, 11, width, "Tool calls")
    maxOffset = Math.max(0, a.calls.length - (footer - 12))
    const offset = Math.min(options.offset ?? 0, maxOffset)
    for (let y = 12; y < footer; y++) {
      const c = a.calls.at(-1 - offset - (y - 12))
      if (!c) break
      eventRow(2, y, width - 4, a, c)
    }
  }
  function timeline() {
    heading(0, 0, width, "Timeline")
    const range = ` ${selected + 1}/${agents.length}  ${duration(end - origin)} `
    if (width >= 26 + range.length) write(width - range.length - 2, 0, range, light)
    timeScale(2, 1, width - 4)

    // Keep lanes on one axis regardless of nesting. Drop task descriptions
    // before scrolling agents, and cap whitespace in very tall terminals.
    const available = footer - 2
    const rows = available >= agents.length * 3 ? 3 : 2
    const size = Math.floor(available / rows)
    const start = Math.max(0, selected - size + 1)
    const visible = agents.slice(start, start + size)
    const spare = available - visible.length * rows
    const gap = Math.min(3, Math.floor(spare / visible.length))
    let y = 2 + Number(gap > 0)
    for (const a of visible) {
      const state = stateOf(a)
      const clock = elapsed(a)
      const right = width - 2 - clock.length
      const x = 2 + Math.min(a.depth * 2, Math.max(0, right - 24))
      const label = sessionName(a)
      if (a === current) write(0, y, "▸", gold, 1, true)
      const room = right - x - 12
      write(x, y, label.length <= room ? label : sessionName(a, name(a)), tint(a), room, true)
      write(right - 2 - state.length, y, state, colors[state], state.length, true)
      write(right, y++, clock, light, clock.length)
      if (rows === 3) write(x, y++, a.task, muted, width - x - 2)
      lane(2, y++, width - 4, a)
      y += gap
    }
  }
  function tree() {
    heading(0, 0, width, "Yggdrasil")
    if (width > 45) write(width - 15, 0, ` ${selected + 1}/${agents.length}  ${duration(end - origin)} `, light)
    const step = height >= 14 ? 4 : 2
    const size = Math.floor((footer - 1) / step)
    const start = Math.max(0, selected - size + 1)
    agents.slice(start, start + size).forEach((a, i) => {
      const y = 1 + i * step
      const x = 2 + Math.min(a.depth * 2, Math.floor(width / 5))
      if (a === current) write(0, y, "▸", gold, 1, true)
      const branch = a.depth ? (agents.slice(start + i + 1).some(n => n.parentID === a.parentID) ? "├ " : "└ ") : ""
      write(x, y, `${branch}${sessionName(a)} · ${a.status} · ${a.task}`, tint(a), width - x - 8, true)
      write(width - 7, y, elapsed(a), light, 6)
      if (step === 2) lane(x, y + 1, width - x - 2, a)
      else {
        write(x, y + 1, activity(a), text, width - x - 2)
        meter(x, y + 2, width - x - 2, a)
      }
    })
  }
  function actionLabel(a: Agent, room: number) {
    if (stateOf(a) === "Awaiting") return workers.length === 1 ? name(workers[0]) : count(workers.length, "agent")
    if (!active(a)) return ""
    const call = a.calls.find(c => c.status === "running")
    if (!call) return a.activity === a.status ? "" : a.activity
    const label = `▸ ${call.name}`
    const target = call.target.split("/").at(-1)
    return target && label.length + 1 + target.length <= room ? `${label} ${target}` : label
  }
  function panelCard(a: Agent, x: number, y: number, h: number, end = width) {
    const color = tint(a)
    const right = end - 2
    const time = elapsed(a)
    const compact = width - x < 32
    const stateWidth = compact ? 9 : end - x >= 38 ? badgeWidth : 11
    const title = (a === agents[0] && !a.role ? `Odin · ${a.name}` : sessionName(a, name(a))).toUpperCase()
    const calls = count(a.calls.length, "call")
    const marker = a === current ? "▸" : "◆"
    if (h < 4) {
      const usage = a.used !== undefined && a.limit ? `  ${Math.round(100 * a.used / a.limit)}%` : ""
      const stateX = right - stateWidth - 7 - (width - x >= 36 ? 6 : 0)
      write(x, y, marker, a === current ? gold : color)
      const room = stateX - x - 3
      const labelWidth = room >= 22 ? 10 : room
      write(x + 2, y, title, color, labelWidth, true)
      const effort = diamonds(a.variant)
      if (room >= 22) {
        const model = a.model.replace(/^Claude /, "").replace(/^(GPT-\S+) Astra$/, "$1")
        write(x + 3 + labelWidth, y, model, light, room - labelWidth - 2 - effort.length)
        write(stateX - effort.length - 1, y, effort, color)
      }
      statusBadge(a, stateX, y, stateWidth)
      write(stateX + stateWidth + 1, y, time.padStart(6), text, 6)
      write(right - usage.length, y, usage, text, usage.length)
      if (h > 1) {
        const chart = width - x >= 42 ? 10 : 0
        write(x + 2, y + 1, active(a) ? activity(a) : a.task, text, right - x - chart - calls.length - 4)
        write(right - chart - calls.length - 1, y + 1, calls, muted)
        if (chart) write(right - chart, y + 1, spark(a, chart), color)
      }
      if (h === 3) meter(x + 2, y + 2, right - x - 2, a, "inline")
      return
    }

    frame(x, y, end - x, h, a)
    const statusX = right - 6 - stateWidth - 3
    const titleRoom = statusX - x - 5
    const label = a.role && titleRoom >= spaced(title).length ? spaced(title) : title
    if (compact) write(x + 1, y, title, color, statusX - x - 1, true)
    else {
      write(x + 2, y, marker, a === current ? gold : color, 1, true)
      write(x + 3, y, ` ${label} `, color, titleRoom + 2, true)
    }
    write(statusX, y, " ".repeat(stateWidth + 2))
    statusBadge(a, statusX + 1, y, stateWidth)
    write(right - 7, y, ` ${time.padStart(6)} `, light, 8)

    const role = a === agents[0] ? "Odin" : a.role
    const portrait = graphics && role && width >= 45 ? Math.min(3, h - 2, Math.floor((width - x - 27) / 2)) : 0
    if (portrait && role) images.push(fitImage(role, x + 2, y + 1, portrait * 2, h - 2))
    const left = x + 2 + (portrait ? portrait * 2 + 2 : 0)
    const w = right - left
    const rune = !portrait && role ? `${runes[role]} ` : ""
    const effort = diamonds(a.variant) || a.variant?.slice(0, 8) || ""
    write(left, y + 1, rune + a.model, light, w - effort.length - 1)
    write(right - effort.length, y + 1, effort, color)
    const last = y + h - 2
    if (h >= 7) write(left, y + 2, a.task, text, w, true)
    if (h >= 5) meter(left, y + (h >= 7 ? 3 : 2), w, a, h < 8 ? "inline" : "normal")
    if (h >= 6) {
      write(left, last - 1, calls, muted, w)
      write(left + calls.length + 2, last - 1, spark(a, w - calls.length - 2), color)
    }
    const room = h >= 6 ? w : w - calls.length - 1
    write(left, last, actionLabel(a, room), color, room)
    if (h < 6) write(right - calls.length, last, calls, text)
  }
  function panel() {
    const cards = panelCards(agents, selected, footer - 1)
    const position = `${selected + 1}/${agents.length}`
    heading(0, 0, width, width < 40 ? "Odin" : "Yggdrasil")
    const running = agents.filter(active).length
    const summary = width >= 45 ? ` ${running} active  ·  ${position} ` : ` ${position} `
    write(width - summary.length - 1, 0, summary, light)

    // Draw the trunk up to each visible child. Indentation is capped to leave
    // room for the model and status even in deeply nested sessions.
    const maxDepth = Math.floor((width - 28) / 4)
    const branches = new Map<string, { row: number; joint: string }>()
    let y = 1
    for (const { a, height: h } of cards) {
      const x = Math.min(a.depth, maxDepth) * 4
      panelCard(a, x, y, h)
      if (a.parentID && x && a.depth <= maxDepth) {
        const from = branches.get(a.parentID)
        const join = y + (h >= 4 ? 1 : 0)
        if (from) {
          write(x - 3, from.row, from.joint, bronze)
          for (let i = from.row + 1; i < join; i++) write(x - 3, i, "│", bronze)
        }
        write(x - 3, join, !from && !cards.some(c => c.a.id === a.parentID) ? "…" : "╰", bronze)
        connector(a.status, [[x - 2, join, "─", "▶"], [x - 1, join, "─", "▶"]])
        branches.set(a.parentID, { row: join, joint: "├" })
        if (h >= 4) write(x, join, "┤", bronze)
      }
      if (a.children && h >= 4 && a.depth < maxDepth) branches.set(a.id, { row: y + h - 1, joint: "┬" })
      y += h
    }
    roundSummary(y)
  }
  function connector(state: Agent["status"], segments: Segment[], start = 0, stop = flowTicks) {
    if (state === "Working") {
      const turn = segments.findIndex(([, , stroke]) => stroke === "╭" || stroke === "╮")
      paths.push({ segments, start, stop, turn })
      return
    }
    const color = state === "Idle" || state === "Stopped" ? bronze : colors[state]
    for (const [x, y, stroke] of segments) {
      write(x, y, stroke, color)
      if (state === "Needs you") lights.push([x, y, stroke, orange])
    }
  }
  function connect(group: Agent[], stride: number, fork: number, top: number, draw: (index: number, cx: number) => void) {
    const span = (group.length - 1) * stride
    const first = mid - Math.floor(span / 2)
    // Animate the common stem once, then split into independent branches.
    const stem: Segment[] = []
    if (top > fork + 1) stem.push([mid, fork - 1, "│", "▼"])
    stem.push([mid, fork, span ? "◆" : "│", "▼"])
    const split = span ? 3 : 0
    if (span) {
      const state = group.some(a => a.status === "Working") ? "Working"
        : group.some(a => a.status === "Needs you") ? "Needs you"
        : group.every(a => a.status === group[0].status) ? group[0].status : "Idle"
      connector(state, stem, 0, split)
    }
    group.forEach((a, index) => {
      const cx = first + index * stride
      draw(index, cx)
      const branch: Segment[] = span ? [] : stem
      if (cx !== mid) {
        const step = Math.sign(cx - mid)
        for (let x = mid + step; x !== cx; x += step) {
          branch.push([x, fork, "─", step < 0 ? "◀" : "▶"])
        }
        branch.push([cx, fork, step < 0 ? "╭" : "╮", "▼"])
      }
      if (top > fork + 1) branch.push([cx, fork + 1, "│", "▼"])
      branch.push([cx, top, a === current ? "◆" : "◇", "▼"])
      connector(a.status, branch, split)
    })
  }
  // Keep the artwork small even on tall terminals. Use the extra rows for
  // concurrent workers, then compact the grid into one row per instance.
  function council() {
    const [root, ...children] = agents
    const n = children.length
    const rows = Math.ceil(n / 3)
    const cols = n ? Math.ceil(n / rows) : 1
    const gap = width >= 55 ? 2 : 1
    const w = Math.min(31, Math.floor((width - (cols - 1) * gap) / cols))
    const portraitLimit = graphics ? (height >= 36 ? 4 : 3) : 1
    const head = graphics ? portraitLimit + 1 : 1
    // At least seven text rows per card, with a shorter horizontal Odin
    // card if the stacked portraits would crowd out the workers.
    const minimum = head + 9 + rows * (portraitLimit + 9) + Number(n > 0)
    const spare = footer - minimum
    const compact = spare < 0
    const dense = footer < 9 + rows * 10
    if (dense && footer < 9 + n) return panel()
    const reserve = overview && spare >= 7 ? 7 : overview && spare >= 3 ? 3 : 0
    const lines = spare - reserve >= rows + 3 ? 3 : 1
    const extra = Math.min(5, Math.max(0, Math.floor((spare - reserve - lines + 1) / (rows + 1))))
    const rootH = compact ? 8 : head + 9 + extra
    const rootW = Math.max(25, w)
    const top = rootH + lines
    const fork = rootH + (lines === 3 ? 1 : 0)
    const h = compact ? Math.min(14, Math.floor((footer - top) / rows)) : portraitLimit + 9 + extra
    const edge = compact ? Math.max(0, mid - 24) : mid - Math.ceil(rootW / 2) - 1
    if (compact) panelCard(root, edge, 0, rootH, width - edge)
    else card(root, mid, 0, rootW, rootH, head)
    if (graphics && !overview && edge >= 10) {
      images.push(fitImage("wordmark", 0, 0, edge, rootH))
      images.push(fitImage("tree", width - edge, 0, edge, rootH))
    }
    if (!n) return roundSummary(rootH)
    if (dense) {
      heading(1, fork, width - 2, "Subagents")
      const step = Math.min(3, Math.floor((footer - top) / n))
      children.forEach((a, i) => {
        const row = top + i * step
        panelCard(a, 1, row, step)
        connector(a.status, [[0, row, " ", "▶"]])
      })
      roundSummary(top + step * n)
      return
    }
    write(mid, rootH - 1, "┬", roles.Odin)
    function card(a: Agent, cx: number, top: number, w: number, h: number, portrait: number) {
      const inner = w - (w >= 20 ? 4 : 2)
      const x = cx - Math.floor(w / 2)
      const left = cx - Math.floor(inner / 2)
      const role = a === root ? "Odin" : a.role
      const color = role ? roles[role] : tint(a)
      frame(x, top, w, h, a)
      if (a === root) center(cx, top, " Y G G D R A S I L ")
      if (graphics && role) images.push(fitImage(role, cx - portrait, top + 1, portrait * 2, portrait))
      else center(cx, top + Math.ceil(portrait / 2), role ? runes[role] : "◇", color)

      const space = h - portrait - 2
      let row = top + 1 + portrait
      function identity(s: string, fg: string, bold = false) {
        const len = widthOf?.(s) ?? Array.from(s).length
        const pos = Math.max(left, cx - Math.floor(len / 2))
        write(pos, row++, s, fg, left + inner - pos, bold)
      }
      function metric(label: string, value: string) {
        write(left, row, label, muted, inner - value.length - 1)
        write(left + inner - value.length, row++, value, light, value.length, true)
      }
      const title = role && !numbers.has(a) ? spaced(role) : sessionName(a, name(a))
      const mode = a === root && !a.role ? ` · ${a.name.toUpperCase()}` : ""
      const effort = diamonds(a.variant) || a.variant?.slice(0, 8) || ""
      if (space === 7 && a === root) {
        identity(`${title}${mode}  ${effort}`, color, true)
      } else if (space === 7) {
        identity(title, color, true)
        write(cx - Math.floor(effort.length / 2), top + h - 1, effort, color)
      } else {
        identity(title + mode, color, true)
        identity(effort, color)
      }
      const model = inner < 16 ? a.model.replace(/^Claude /, "") : a.model
      identity(model.length > inner ? model.replace(/^(GPT-\S+) Astra$/, "$1") : model, light)

      // Always reserve the action row, including when a worker finishes.
      if (space >= 12) row++
      statusBadge(a, left, row++, inner)
      write(left, row++, actionLabel(a, inner), color, inner)
      metric("Time", elapsed(a))
      if (space >= 10) metric("Calls", String(a.calls.length))
      meter(left, row, inner, a, space >= 11 ? "labeled" : space <= 8 ? "inline" : "normal")
      row = top + h - 2
      const offset = space >= 10 ? 0 : 9
      if (offset) write(left, row, count(a.calls.length, "call"), muted, offset - 1)
      write(left + offset, row, spark(a, inner - offset), color)
    }
    const portrait = Math.min(portraitLimit, h - 9)
    const stride = w + gap
    connect(children.slice(0, cols), stride, fork, top, (i, cx) => card(children[i], cx, top, w, h, portrait))
    for (let i = cols; i < n; i += cols) {
      const group = children.slice(i, i + cols)
      const first = mid - Math.floor((group.length - 1) * stride / 2)
      group.forEach((a, j) => {
        const cx = first + j * stride
        const y = top + h * (i / cols)
        card(a, cx, y, w, h, portrait)
        // Stacked cards touch. Keep their entry marker on the frame.
        connector(a.status, [[cx, y, a === current ? "◆" : "◇", "▼"]])
      })
    }
    roundSummary(top + rows * h)
  }
  function graph() {
    const root = agents[0]
    const title = root.role === "Odin" ? spaced("Odin") : `ODIN · ${root.name.toUpperCase()}`
    const children = agents.slice(1)
    const tall = height >= 38
    const full = tall && width >= 148
    const small = graphics && height >= 29 && !full
    const stack = small && width < 116
    const panorama = graphics && height >= 29 && width >= 96
    const gap = width >= 124 ? 3 : 1
    const w = Math.floor((width - 2 * gap - 4) / 3)
    const stride = w + gap
    const head = full ? 14 : small ? (height >= 34 ? 12 : 10) : height >= 29 ? 8 : 5
    const fork = head + 1
    const top = fork + 2
    const h = full ? 21 : tall ? 18 : height >= 29 ? 15 : 11
    const rw = full ? 53 : small ? 43 : 55
    const rx = mid - Math.floor(rw / 2)
    if (panorama) {
      images.push(fitImage("wordmark", 0, 0, rx, head))
      images.push(fitImage("tree", rx + rw, 0, width - rx - rw, head))
    }
    frame(rx, 0, rw, head, root)
    center(mid, 0, root.name === "OdinDeep" ? "  D E E P   C O U N C I L  " : "  Y G G D R A S I L  ")
    const summary = children.length ? `${children.length} delegated · ${workers.length} active` : root.task
    if (graphics && height >= 29) {
      const y = head === 10 ? 1 : 2
      images.push(fitImage("Odin", rx + 2, full ? 1 : y, full ? 23 : 15, full ? 11 : 7))
      const tx = rx + (full ? 27 : 18)
      const tw = rx + rw - tx - 2
      write(tx, y, title, roles.Odin, tw - 5, true)
      write(tx + tw - 4, y, diamonds(root.variant), tint(root))
      write(tx, y + 1, root.model, light, tw)
      if (full) write(tx, y + 2, "Coordinator", muted)
      const sy = full ? 6 : y + 3
      statusBadge(root, tx, sy, tw - 7)
      write(tx + tw - 6, sy, elapsed(root), light, 6)
      write(tx, sy + 1, summary, text, tw)
      meter(tx, full ? 9 : sy + 2, tw, root)
      if (head >= 12 && active(root)) write(tx, head - 2, activity(root), muted, tw)
    } else {
      if (graphics) images.push(fitImage("Odin", rx + 2, 1, 6, 3))
      const tx = rx + (graphics ? 10 : 3)
      const tw = rx + rw - tx - 2
      const rune = graphics ? "" : runes.Odin + " "
      write(tx, 1, `${rune}${title} ${diamonds(root.variant)}  ${root.model}  ${elapsed(root)}`, roles.Odin, tw, true)
      statusBadge(root, tx, 2, badgeWidth)
      write(tx + badgeWidth, 2, `  ·  ${summary}`, text, tw - badgeWidth)
      if (head === 5) {
        const pct = root.used && root.limit ? `  ${Math.round(100 * root.used / root.limit)}%` : ""
        write(tx, 3, `CTX  ${tokens(root.used)} / ${tokens(root.limit)}${pct}`, text, tw)
      } else meter(rx + 6, 4, rw - 12, root)
    }
    if (!children.length) {
      return
    }
    write(mid, head - 1, "┬", gold)
    connect(children, stride, fork, top, (index, cx) => {
      const a = children[index]
      const x = cx - Math.floor(w / 2)
      const color = tint(a)
      frame(x, top, w, h, a)
      const pad = w >= 38 ? 3 : 2
      const left = x + pad, inner = w - pad * 2, right = left + inner
      const bottom = top + h - 1
      const time = elapsed(a)
      // Move the clock to the calls row if the badge would be squeezed.
      function statusWithTime(tx: number, sy: number, callsY: number) {
        const separate = right - tx < badgeWidth + 6
        statusBadge(a, tx, sy, right - tx - (separate ? 0 : 6))
        write(right - 5, separate ? callsY : sy, time, light, 6)
        return right - (separate ? 6 : 0)
      }
      const title = `${!graphics && a.role ? runes[a.role] + " " : ""}${a.role && !numbers.has(a) ? spaced(a.role) : sessionName(a, name(a))}`
      if (graphics && height >= 29 && !stack && a.role) {
        const y = top + (tall ? 2 : 1)
        const tx = x + (full ? 26 : 18)
        images.push(fitImage(a.role, x + 2, y, full ? 23 : 15, full ? 11 : 7))
        write(tx, y, title, color, right - tx - 5, true)
        write(right - 4, y, diamonds(a.variant), color)
        write(tx, y + 1, a.model, light, right - tx)
        const delegated = children.filter(c => c.parentID === a.id).length
        write(tx, y + 2, delegated ? `${delegated} delegated` : a.role === "Mimir" ? "Verifier" : "Solver", muted)
        const sy = y + (tall ? 4 : 3)
        const callsWidth = statusWithTime(tx, sy, sy + 2) - tx
        write(tx, sy + 2, count(a.calls.length, callsWidth < 14 ? "call" : "tool call"), text, callsWidth)
        write(tx, sy + 3, spark(a, right - tx), color)
        meter(left, bottom - (tall ? 6 : 5), inner, a)
      } else {
        const iconRows = stack && a.role ? (tall ? 7 : 4) : 0
        if (iconRows && a.role) images.push(fitImage(a.role, cx - iconRows, top + 1, iconRows * 2, iconRows))
        const y = top + 1 + iconRows
        const roomy = bottom - y >= 12
        const mini = graphics && height < 29 && a.role
        const tx = mini ? left + 7 : left
        if (mini) images.push(fitImage(mini, left, y, 6, 3))
        const tight = right - tx < 17
        write(tx, y, tight ? sessionName(a, name(a)).toUpperCase() : title, color, right - tx - 5, true)
        write(right - 4, y, diamonds(a.variant), color)
        write(tx, y + 1, tight ? a.model.replace(/^(GPT-|Claude )/, "") : a.model, light, right - tx)
        const chart = y + (roomy ? 5 : 3)
        const chartRight = statusWithTime(tx, y + (roomy ? 3 : 2), chart)
        write(left, chart, count(a.calls.length, "call"), muted, 9)
        write(left + 10, chart, spark(a, chartRight - left - 10), color)
        meter(left, chart + (roomy ? 2 : 1), inner, a)
      }
      const task = bottom - (tall && !stack ? 3 : 2)
      write(left, task, a.task, light, inner, true)
      write(left, task + 1, activity(a), active(a) ? color : muted, inner)
    })
  }

  if (width < 32 || height < 9) center(mid, Math.floor(height / 2), "Resize to 32 × 9")
  else {
    if (!current) center(mid, Math.floor(height / 2), options.warning ?? "Loading sessions…")
    else if (view === "detail") detail(current)
    else if (view === "activity") log(0)
    else if (vertical) panel()
    else if (side) council()
    else if (view === "timeline") timeline()
    else if (width < 76 || height < 22) tree()
    else graph()
    write(0, footer, " ".repeat(width), muted, width, false, "#102636")
    const mode = options.demo ? "DEMO" : "LIVE"
    const keys = view === "activity" ? (width >= 48 ? "↑↓ Scroll   A Back   T Timeline   Q Close" : "↑↓ Scroll  A Back  T  Q")
      : view === "detail" ? (width >= 60 ? "←→ Select   Enter Back   ↑↓ Calls   F Size   Q Close"
        : width >= 45 ? "←→ Session  ↑↓ Calls  Enter Back  Q" : "←→  ↑↓ Calls  Esc Back")
      : width < 45 ? "↑↓  Enter  A  T  F  Q"
      : width < 65 ? (width >= 54 ? "←→ Select  Enter Detail  A Activity  T  F  Q" : "←→  Enter  A Activity  T  F  Q")
      : `←→ Select  Enter Detail  A Activity  T ${view === "timeline" ? "Graph" : "Timeline"}  ${width < 82 ? "F Size  Q" : "I Images  F Size  Q Close"}`
    write(1, footer, `${mode}  ${keys}`, text, width - 1)
    if (!options.demo && width >= 96) write(width - 16, footer, "O Open session", gold)
    if (options.warning) write(1, footer, options.warning.padEnd(width - 1), gold, width - 1)
  }

  // Capture just the border strokes left after titles, connectors and badges
  // have been drawn. The animation never rewrites those labels or the PNGs.
  const outlines = borders.map(({ x, y, w, h, color }) => {
    const cells: { row: Cell[]; index: number }[] = []
    for (let j = 0; j < h; j++) {
      const row = canvas[y + j]
      if (!row) continue
      const step = j === 0 || j === h - 1 ? 1 : w - 1
      for (let i = x; i < x + w; i += step) {
        if ("─│╭╮╰╯".includes(row[i]?.ch)) cells.push({ row, index: i })
      }
    }
    return { cells, color }
  })

  // Keep animation coordinates local to the canvas; PNGs use panel coordinates.
  const output = topMargin ? [Array<Cell>(width).fill(blank), ...canvas] : canvas
  for (const image of images) image.y += topMargin

  function render(tick: number) {
    const phase = tick % 24 / 24
    const pulse = 0.5 - 0.5 * Math.cos(phase * 2 * Math.PI)
    for (const { cells, color } of outlines) {
      const fg = mix(line, color, 0.45 + pulse * 0.55)
      for (const { row, index } of cells) row[index] = { ...row[index], fg }
    }
    for (const { x, y, state, bars } of indicators) {
      const { ticks, frames } = equalizers[state]
      const frame = frames[Math.floor(tick / ticks) % frames.length]
      write(x, y, frame.slice(0, bars), colors[state], bars, true)
    }
    for (const { segments, start, stop, turn } of paths) {
      const tickInPath = tick % flowTicks - start
      const steps = stop - start
      // Reserve a frame for the corner and each downward step even on wide forks.
      const across = steps - (segments.length - turn)
      const head = turn < 0 ? Math.round(tickInPath * (segments.length - 1) / (steps - 1))
        : tickInPath < across ? Math.floor(tickInPath * turn / across) : turn + tickInPath - across
      const moving = tickInPath >= 0 && tickInPath < steps
      for (const [i, [x, y, stroke, arrow]] of segments.entries()) {
        const glow = moving && i <= head ? Math.max(0, 1 - (head - i) / 5) : 0
        const tip = moving && i === head
        const color = segments.length === 1 ? mix(bronze, gold, (tick % flowTicks) / (flowTicks - 1))
          : tip ? gold : mix(bronze, "#fff4c4", glow)
        write(x, y, tip ? arrow : stroke, color, 1, tip)
      }
    }
    for (const [x, y, glyph, color] of lights) write(x, y, glyph, mix(color, light, pulse))
    return output
  }
  const animated = lights.length > 0 || indicators.length > 0 || outlines.length > 0
  return { images, render, animated, maxOffset, navigation: agents, current }
}
