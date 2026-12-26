import assert from "node:assert/strict"
import { test } from "node:test"
import { readdirSync, readFileSync } from "node:fs"
import { compositePortrait } from "../art.ts"
import { isOdinCommand, leavesOdin } from "../commands.ts"
import type { ModelInfo, SessionInfo, SessionMessageInfo } from "@opencode/client"
import type { Data } from "@opencode/plugin/tui/context"
import { roundDemo, demo } from "../demo.ts"
import { night, scene } from "../scene.ts"
import { hierarchy, hydrate, snapshot, summarize } from "../tracker.ts"

test("Kitty portrait corners match the card, preserving the glow and opaque artwork", () => {
  const data = Uint8Array.of(
    0, 0, 0, 0, 255, 181, 33, 128, 99,
    20, 40, 60, 255, 255, 255, 255, 0, 99,
  )
  compositePortrait({ data, width: 2, height: 2, stride: 9 }, [8, 21, 33])
  assert.deepEqual([...data], [
    8, 21, 33, 255, 132, 101, 33, 255, 99,
    20, 40, 60, 255, 8, 21, 33, 255, 99,
  ])
})

test("open for each expanded ODIN command, not follow-ups or quoted commands", () => {
  const commands = new URL("../../commands/", import.meta.url)
  const files = readdirSync(commands).filter(file => /^odin(-.*)?\.md$/.test(file))
  assert.ok(files.length >= 7)
  for (const file of files) {
    const body = readFileSync(new URL(file, commands), "utf8").split("\n---\n")[1].trim()
    assert.ok(isOdinCommand(body.replace("$ARGUMENTS", "test")), file)
    assert.ok(!isOdinCommand(`Explain: ${body}`))
  }
  assert.ok(!isOdinCommand("Continue"))
  assert.ok(!isOdinCommand("/odin-live demo"))
})

test("close only when a session moves from a coordinator to another agent", () => {
  for (const odin of ["Odin", "OdinDeep"]) {
    for (const agent of ["build", "plan", "reviewer"]) {
      assert.ok(leavesOdin(odin, agent))
      assert.ok(!leavesOdin(agent, odin))
    }
  }
  assert.ok(!leavesOdin("Odin", "OdinDeep"))
  assert.ok(!leavesOdin("OdinDeep", "Odin"))
  assert.ok(!leavesOdin("build", "plan"))
  assert.ok(!leavesOdin(undefined, "build"))
})

const model = { providerID: "test", id: "astra", variant: "high" }
const models = [{ ...model, name: "Astra", limit: { context: 200000 } }] as unknown as ModelInfo[]
const usage = { input: 7777, output: 222, reasoning: 1, cache: { read: 600, write: 400 } }
const session: SessionInfo = {
  id: "root", projectID: "project", agent: "OdinDeep", model, title: "Test", location: { directory: "/" },
  time: { created: 10, updated: 500, idle: 500 }, cost: 0, tokens: { ...usage, input: 123456 },
  outcome: "succeeded",
}
const history: SessionMessageInfo[] = [
  { type: "user", id: "u", text: "task", time: { created: 20 } },
  { type: "assistant", id: "a", time: { created: 30 }, agent: "OdinDeep", model, tokens: usage, content: [] },
  { type: "idle", id: "i", time: { created: 50 }, outcome: "succeeded" },
  { type: "user", id: "u2", text: "revise", time: { created: 100 } },
  { type: "assistant", id: "b", time: { created: 120 }, agent: "OdinDeep", model, content: [
    { type: "tool", name: "read", id: "c", time: { created: 125 },
      state: { status: "running", input: { path: "src/čtení.ts", token: "hidden" }, metadata: {} } },
    { type: "tool", name: "shell", id: "d", time: { created: 130 },
      state: { status: "running", input: { command: "hidden", description: "Check changes" }, metadata: {} } },
  ] },
]

test("resumed sessions retain both runs and context from the last measured step", () => {
  const node = summarize(session, history, models, true, false, 600)
  assert.equal(node.role, "Odin")
  assert.equal(node.status, "Working")
  assert.equal(node.used, 9000)
  assert.equal(node.limit, 200000)
  assert.deepEqual(node.spans, [[20, 50], [100, 600]])
  assert.deepEqual(node.calls.map(c => c.target), ["src/čtení.ts", "Check changes"])
  assert.ok(!JSON.stringify(node).includes("hidden"))
  assert.equal(summarize(session, history, [], true, true, 600).status, "Needs you")
  assert.equal(summarize(session, history, [], false, false, 600).calls[0].status, "stopped")
})

test("unavailable, reverted and compacted measurements are not replaced with session totals", () => {
  const compact = { type: "compaction", status: "completed", time: { created: 60 } } as SessionMessageInfo
  assert.equal(summarize(session, [...history, compact], models, false, false, 600).used, undefined)
  const reverted = { ...session, revert: { messageID: "a" } } as SessionInfo
  assert.equal(summarize(reverted, history, models, false, false, 600).used, undefined)
  assert.equal(summarize(session, history, [], false, false, 600).limit, undefined)
  assert.equal(summarize({ ...session, outcome: "failed" }, history, [], false, false, 600).status, "Failed")
})

test("walk IDs rather than roles and exclude unrelated sessions", () => {
  const nested = { ...demo[1], id: "nested", parentID: "Huginn", status: "Working" as const }
  const other = { ...demo[0], id: "unrelated" }
  const tree = hierarchy("Odin", [...demo, nested, nested, other])
  assert.deepEqual(tree.map(a => [a.id, a.depth]), [
    ["Odin", 0], ["Huginn", 1], ["nested", 2], ["Muninn", 1], ["Mimir", 1],
  ])
  assert.equal(tree[1].children, 1)
  const graph = scene(120, 40, true, { agents: tree, selected: "nested" })
  assert.deepEqual(graph.images.slice(-2).map(i => i.name), ["Huginn", "Mimir"])
  assert.deepEqual(graph.navigation.map(a => a.id), ["Odin", "nested", "Mimir"])
})

test("cold discovery follows cursors and grandchildren; refresh follows tool state", async () => {
  const child = { ...session, id: "child", parentID: "root", agent: "MimirReview" }
  const leaf = { ...session, id: "leaf", parentID: "child" }
  const db = new Map([session, child, leaf].map(a => [a.id, a]))
  const loaded = new Set(["root"])
  let busy = true
  const data = {
    session: {
      root: () => "root", family: () => [...loaded], get: (id: string) => loaded.has(id) && db.get(id),
      sync: async (id: string) => loaded.add(id), status: (id: string) => busy && id === "leaf" ? "running" : "idle",
      permission: { list: () => [], sync: async () => {} }, form: { list: () => [], sync: async () => {} },
      message: { list: (id: string) => id === "leaf" ? history : [], sync: async () => {} },
    },
    location: { model: { list: () => models } }, job: { list: () => [] },
  } as unknown as Data
  const cursors: string[] = []
  const ctx = { data, client: { session: { list: async ({ parentID, cursor }: { parentID?: string; cursor?: string }) => {
    if (cursor) cursors.push(cursor)
    if (parentID === "root") return { data: [child], cursor: { next: "second" } }
    return { data: parentID === "child" ? [leaf] : [], cursor: {} }
  } } } } as unknown as Parameters<typeof hydrate>[0]
  assert.ok(await hydrate(ctx, "root", new AbortController().signal))
  assert.deepEqual(cursors, ["second"])
  const agents = snapshot(data, "child", 700)
  assert.equal(agents[1].role, "Mimir")
  assert.equal(agents[2].calls[0].status, "running")
  busy = false
  assert.equal(snapshot(data, "child", 800)[2].calls[0].status, "stopped")
})

test("images stay within their cells across layouts, selection, and animation", () => {
  for (const [w, h] of [[30, 8], [48, 30], [76, 22], [80, 24], [94, 29], [116, 35], [120, 40], [148, 38], [159, 47]]) {
    for (const view of ["graph", "detail", "timeline"] as const) {
      for (const graphics of [true, false]) {
        const board = scene(w, h, graphics, { agents: demo, selected: "Mimir", view, demo: true })
        if (!graphics) assert.equal(board.images.length, 0)
        const rows = board.render(13)
        assert.ok(rows.length <= h && rows.every(r => r.length <= w))
        for (const image of board.images) {
          for (let y = image.y; y < image.y + image.height; y++) {
            for (let x = image.x; x < image.x + image.width; x++) assert.equal(rows[y][x].ch, " ")
          }
        }
      }
    }
  }
})

test("full screen keeps live instances and never substitutes historical or demo data", () => {
  const fourth = { ...demo[3], name: "explore", role: undefined, id: "extra", task: "Another task" }
  const draw = (agents: typeof demo) => scene(120, 40, true, { agents, selected: "extra" })
    .render(0).map(row => row.map(c => c.ch).join("")).join("\n")
  assert.doesNotMatch(draw([...demo, fourth]), /H U G I N N|M U N I N N|A C T I V I T Y/)
  assert.match(draw([...demo, fourth]), /Another task/)
  assert.match(draw([demo[0]]), /O D I N/)
  assert.doesNotMatch(draw([]), /Mimir|Huginn|cache/)
})

function panel(w: number, h: number, agents = roundDemo, selected = "Mimir", graphics = true) {
  const board = scene(w, h, graphics, { agents, selected, sidePanel: true })
  const rows = board.render(13)
  assert.equal(rows.length, h)
  assert.ok(rows.every(row => row.length === w))
  const occupied = new Set<number>()
  for (const image of board.images) {
    assert.ok(image.width > 0 && image.height > 0)
    for (let y = image.y; y < image.y + image.height; y++) {
      for (let x = image.x; x < image.x + image.width; x++) {
        assert.equal(rows[y][x].ch, " ")
        assert.ok(!occupied.has(y * w + x))
        occupied.add(y * w + x)
      }
    }
  }
  return { ...board, text: rows.map(row => row.map(c => c.ch).join("")).join("\n") }
}

test("the side panel fits Odin above all three delegates, even with a row reserved by OpenCode", () => {
  for (const w of [45, 46, 54, 55, 56, 76, 79, 95, 116]) {
    for (const h of [22, 23, 24, 29, 30, 31, 32, 39, 40, 52]) {
      const { images, text, animated } = panel(w, h)
      assert.deepEqual(images.map(p => p.name), ["Odin", "Huginn", "Muninn", "Mimir"])
      const [odin, left, middle, right] = images
      assert.ok(odin.y + odin.height < left.y)
      assert.ok(left.y === middle.y && middle.y === right.y)
      assert.ok(left.x < middle.x && middle.x < right.x)
      assert.ok(animated)
      const [margin, frame] = text.split("\n")
      assert.equal(margin, " ".repeat(w))
      assert.match(frame, /╭.*╮/, `Odin frame at ${w}×${h}`)
      assert.ok(odin.y >= 2 && odin.y <= 3)
      assert.match(text, /Awaiting/)
      assert.equal(text.match(/Done · R2 +✓/g)?.length, 2)
      if (h >= 31) assert.match(text, /A C T I V I T Y/)
      if (h >= 39) assert.match(text, /T I M E L I N E/)
      assert.match(text, /A Activity/)
      for (const agent of demo) {
        assert.ok(text.includes(agent.model.split(" ").find(word => /\d/.test(word))!))
        assert.ok(text.includes(`${Math.round(100 * agent.used! / agent.limit!)}%`))
      }
      if (h >= 31) {
        assert.match(text, /▸ read/)
        assert.match(text, /32 calls|Calls +32/)
        assert.match(text, /[▁-█]/)
        assert.ok(odin.height <= 5 && left.height <= 4)
        if (h === 32) assert.deepEqual([odin.height, left.height], [4, 3])
      }
    }
  }
  for (const w of [32, 44, 55, 79]) {
    const { images, text } = panel(w, 32, roundDemo, "Mimir", w < 45)
    assert.equal(images.length, 0)
    assert.match(text, /ᛚ/)
    assert.match(text, /Fable/)
    for (const a of demo) assert.ok(text.replaceAll(" ", "").includes(a.id.toUpperCase()))
  }
  assert.ok(scene(79, 32, true, { agents: demo }).images.some(p => p.y === 1))
  for (const agents of [roundDemo, [...roundDemo, { ...roundDemo[1], id: "another" }]]) {
    const full = scene(120, 40, true, { agents })
    for (const art of ["wordmark", "tree"]) {
      assert.ok(full.images.some(p => p.name === art))
      assert.ok(!panel(120, 40, agents).images.some(p => p.name === art))
    }
  }
})

test("the side panel spends spare rows on activity and then a complete timeline", () => {
  for (const [height, timeline, events] of [[22, false, false], [32, false, true], [34, false, true], [35, true, true], [67, true, true]] as const) {
    const { text } = panel(78, height)
    assert.equal(text.includes("T I M E L I N E"), timeline)
    assert.equal(text.includes("A C T I V I T Y"), events)
    if (events) {
      const log = text.split("A C T I V I T Y")[1].split("\n")
      assert.match(log[1], /Mimir +▸ read +src\/cache\/store.ts +running/)
    }
    if (timeline) {
      const lanes = text.split("T I M E L I N E")[1].split("A C T I V I T Y")[0]
      for (const agent of roundDemo) assert.ok(lanes.includes(agent.role!))
    }
    assert.match(text.split("\n").at(-1)!, /A Activity +T Timeline/)
  }
  const full = scene(120, 45, true, { agents: roundDemo }).render(0)
  assert.doesNotMatch(full.map(row => row.map(c => c.ch).join("")).join("\n"), /A C T I V I T Y|T I M E L I N E/)
})

test("timeline keeps completion marks without progress indicators on active lanes", () => {
  const board = panel(78, 56)
  for (const tick of [0, 4, 12]) {
    const rows = board.render(tick).map(row => row.map(c => c.ch).join(""))
    const first = rows.findIndex(row => row.includes("T I M E L I N E")) + 2
    assert.match(rows[first - 1], /00:00 +01:00 +02:00 +02:47/)
    assert.match(rows[first], /Odin +[─━]+ +$/)
    assert.match(rows[first + 1], /Huginn +[─━]+ +✓ +$/)
    assert.match(rows[first + 3], /Mimir +[─━]+ +$/)
  }
})

test("FAST sends a gold arrow down the stem and onto the worker frame", () => {
  for (const height of [22, 56]) {
    const board = panel(78, height, [roundDemo[0], roundDemo[3]])
    const x = 39
    const target = board.images[1].y - 1
    const head = (tick: number) => board.render(tick).findIndex(row => row[x].ch === "▼")
    const start = head(0)
    assert.equal(start, target - (height === 22 ? 1 : 3))
    assert.equal(head(13), target)
    assert.equal(head(14), start)
    assert.equal(board.render(0)[start][x].fg, "#f4d396")
    assert.equal(board.render(13)[start][x].ch, "│")
  }
})

test("parallel arrows turn down at each fork; waiting pulses and finished branches stay static", () => {
  const pair = [roundDemo[0], ...roundDemo.slice(1, 3).map(a => ({ ...a, status: "Working" as const }))]
  const board = panel(78, 56, pair)
  const top = board.images[1].y - 1
  const fork = top - 2
  const horizontal = board.render(6)[fork].map(c => c.ch).join("")
  assert.match(horizontal, /╭─+◀─+◆─+▶─+╮/)
  for (const image of board.images.slice(1)) {
    const x = image.x + image.width / 2
    for (let i = 0; i <= 2; i++) assert.equal(board.render(11 + i)[fork + i][x].ch, "▼")
  }
  const mixed = panel(78, 56, [pair[0], { ...pair[1], status: "Needs you" }, roundDemo[2]])
  const left = mixed.render(0)[fork][35].fg
  assert.equal(left, "#ffad60")
  assert.notEqual(mixed.render(12)[fork][35].fg, left)
  for (const status of ["Done", "Failed", "Idle"] as const) {
    const finished = panel(78, 56, [pair[0], { ...pair[1], status }, roundDemo[2]])
    const edge = finished.render(0)[fork][35]
    assert.equal(edge.fg, { Done: "#76e5a5", Failed: "#ff8983", Idle: "#987440" }[status])
    assert.deepEqual(finished.render(12)[fork][35], edge)
    assert.equal(finished.animated, false)
  }
})

test("Timeline shares one scale across agents and keeps tools in Activity", () => {
  for (const sidePanel of [true, false]) {
    for (const h of [24, 64]) {
      const board = scene(78, h, true, { agents: roundDemo, view: "timeline", sidePanel })
      const rows = board.render(0).map(row => row.map(c => c.ch).join(""))
      assert.equal(rows.length, h)
      assert.match(rows[1], /^  00:00 +01:00 +02:00 +02:47  $/)
      assert.equal(rows.filter(row => /^  [─━]{74}  $/.test(row)).length, roundDemo.length)
      assert.match(rows.join("\n"), /MimirDeep +Working +00:15 *\n +Verify cache invalidation/)
      assert.doesNotMatch(rows.join("\n"), /Session|└ calls|store\.ts|read |grep /)
      assert.match(rows[h - 1], /T Graph/)
    }
  }
  const tall = panel(78, 67).text
  assert.doesNotMatch(tall, /└ calls/)
  assert.match(tall, /A C T I V I T Y[^\n]*\n.*Mimir +▸ read/)
})

test("compact Timeline keeps selection, time scale and footer visible with many agents", () => {
  for (const agent of roundDemo) {
    const board = scene(32, 9, true, { agents: roundDemo, selected: agent.id, view: "timeline" })
    const rows = board.render(0).map(row => row.map(c => c.ch).join(""))
    assert.match(rows[1], /00:00 +.*02:47/)
    assert.equal(rows.filter(row => row.startsWith("▸")).length, 1)
    assert.ok(rows.find(row => row.startsWith("▸"))!.includes(agent.name))
    assert.equal(rows.filter(row => /^  [─━]{28}  $/.test(row)).length, 3)
    assert.match(rows.at(-1)!, /LIVE/)
  }
})

test("status transitions keep portraits, identity, metrics and summaries anchored", () => {
  for (const [w, h] of [[45, 22], [55, 32], [78, 46], [78, 67]]) {
    const anchors = (agents: typeof demo) => {
      const board = scene(w, h, true, { agents, sidePanel: true })
      const cells = board.render(6)
      const lines = cells.map(row => row.map(c => c.ch).join(""))
      const positions = (pattern: RegExp) => lines.flatMap((s, y) =>
        [...s.matchAll(pattern)].map(m => [m.index, y]))
      for (const p of board.images) {
        for (let y = p.y; y < p.y + p.height; y++) {
          assert.ok(cells[y].slice(p.x, p.x + p.width).every(c => c.bg === night))
        }
      }
      const headings = positions(/T I M E L I N E|A C T I V I T Y/g)
      lines.length = headings[0]?.[1] ?? h - 1
      return {
        images: board.images, headings,
        frames: positions(/[╭╮╰╯]/g),
        status: positions(/Working|Awaiting|Done|Needs you|Failed|Stopped/g),
        fields: positions(/O D I N|M I M I R|Astra|Fable|Time|Calls|Context|02:47|00:15|━+/g),
        graphs: positions(/[▁-█]+(?= *│)/g).filter(([, y]) => !/Working|Awaiting/.test(lines[y])),
      }
    }
    const initial = anchors(roundDemo)
    assert.equal(initial.status.length, 4)
    for (const status of ["Working", "Needs you", "Done", "Failed", "Stopped"] as const) {
      const updated = roundDemo.map(a => ({
        ...a, status, activity: status === "Working" ? "Writing reply" : status,
        calls: status === "Working" ? a.calls : [], used: 0,
      }))
      assert.deepEqual(anchors(updated), initial, `${w}×${h}: ${status}`)
    }
  }
})

test("tall cards align values on the right and keep a separate action row", () => {
  const { text } = panel(78, 67)
  const rows = text.split("\n")
  const time = rows.find(row => row.includes("02:47") && row.includes("Time"))!
  const calls = rows.find(row => row.includes("Calls"))!
  const context = rows.find(row => row.includes("Context"))!
  assert.equal(time.indexOf("02:47") + 4, calls.indexOf("3"))
  assert.equal(time.indexOf("02:47") + 4, context.indexOf("%"))
  const working = rows.findIndex(s => s.includes("Working"))
  assert.match(rows[working + 1], /▸ read store.ts/)
  assert.match(rows[working + 2], /Time +00:15/)
  assert.equal(rows.indexOf(time), rows.findIndex(s => s.includes("Awaiting")) + 2)
})

test("round labels count each worker's runs in the current request, including the active run", () => {
  const [odin, , , mimir] = roundDemo
  const root = { ...odin, roundStart: 100000 }
  const resumed = { ...mimir, start: 1000, spans: [[1000, 2000], [100000, 110000], ...mimir.spans] as [number, number][] }
  const first = { ...mimir, id: "another" }
  const agents = [root, resumed, first]
  for (const sidePanel of [true, false]) {
    const board = scene(120, 40, true, { agents, sidePanel })
    const cells = board.render(0)
    const rows = cells.map(row => row.map(c => c.ch).join(""))
    assert.match(rows.join("\n"), /Mimir #1.*Mimir #2/i)
    assert.deepEqual(rows.join("\n").match(/\bR\d+\b/g), ["R2"])
    const y = rows.findIndex(row => row.includes("Working · R2"))
    assert.match(rows[y], /Working · R2 +[▁-█]{4}/)
    const label = cells[y][rows[y].indexOf("R2")]
    assert.equal(label.fg, "#8ca7bb")
    assert.equal(label.bold, false)
  }
  const finished = { ...resumed, status: "Done" as const }
  assert.match(panel(78, 40, [odin, finished]).text, /Done · R3 +✓/)
  assert.doesNotMatch(panel(78, 40, [{ ...root, roundStart: mimir.start }, finished]).text, /\bR\d+\b/)
})

test("compact round labels leave room for the activity indicator", () => {
  const [odin, huginn, muninn, mimir] = roundDemo
  const working = { ...huginn, status: "Working" as const, activity: "Thinking" }
  const agents = [odin, working, muninn, mimir]
  for (const tick of [0, 4, 12]) {
    const rows = panel(45, 22, agents).render(tick).map(row => row.map(c => c.ch).join(""))
    assert.match(rows.join("\n"), /│Working R2 [▁-█]│.*│Done · R2 +✓│.*│Working +[▁-█]{2}│/)
  }
})

test("status labels and indicators align with both ends of the Time row", () => {
  for (const [w, h] of [[45, 32], [78, 56]]) {
    const rows = panel(w, h).text.split("\n")
    const labels: string[] = []
    for (const [y, row] of rows.entries()) {
      for (const match of row.matchAll(/(Awaiting|Working|Done · R2) +([▁-█]+|✓)/g)) {
        labels.push(match[1])
        const start = match.index
        const time = rows[y + 2].slice(start, start + match[0].length)
        assert.match(time, /^Time +\d\d:\d\d$/)
      }
    }
    assert.deepEqual(labels, ["Awaiting", "Done · R2", "Done · R2", "Working"])
  }
})

test("card equalizers share the panel background and move more slowly while awaiting", () => {
  for (const [w, h, bars] of [[78, 56, 4], [45, 22, 2]]) {
    const board = panel(w, h)
    function indicator(tick: number, label: string, count: number) {
      const cells = board.render(tick)
      const lines = cells.map(row => row.map(c => c.ch).join(""))
      const y = lines.findIndex(line => line.includes(label))
      const x = lines[y].indexOf(label)
      const match = lines[y].slice(x).match(/^[A-Za-z]+ +([▁-█]+)/)
      assert.ok(match)
      const badge = cells[y].slice(x, x + match[0].length)
      assert.ok(badge.every(c => c.bg === night))
      assert.equal(match[1].length, count)
      assert.ok(badge.slice(-count).every(c => c.fg === badge[0].fg))
      return match[1]
    }
    assert.notEqual(indicator(0, "Working", bars), indicator(1, "Working", bars))
    assert.equal(indicator(0, "Awaiting", 4), indicator(1, "Awaiting", 4))
    assert.notEqual(indicator(0, "Awaiting", 4), indicator(4, "Awaiting", 4))
  }
})

test("full-screen cards keep the equalizer, call count and clock visible together", () => {
  for (const [w, h] of [[76, 22], [116, 35], [148, 38], [159, 47]]) {
    const board = scene(w, h, true, { agents: roundDemo })
    const text = board.render(0).map(row => row.map(c => c.ch).join("")).join("\n")
    assert.match(text, /Working +[▁-█]{2,4}/)
    assert.match(text, /Awaiting +[▁-█]{4}/)
    assert.match(text, /6 (tool )?calls/)
    assert.match(text, /00:15/)
  }
})

test("Odin animates alone and shows a static completion even without portraits", () => {
  for (const graphics of [true, false]) {
    const working = { ...roundDemo[0], status: "Working" as const, activity: "Thinking" }
    const live = panel(55, 32, [working], working.id, graphics)
    assert.ok(live.animated)
    assert.match(live.text, /Working/)
    assert.match(live.text, /Thinking/)
    const row = live.text.split("\n").findIndex(s => s.includes("Working"))
    const glyphs = (tick: number) => live.render(tick)[row].map(c => c.ch).join("")
    assert.notEqual(glyphs(0), glyphs(6))
    const done = panel(55, 32, [{ ...working, status: "Done", activity: "Done" }], working.id, graphics)
    assert.equal(done.animated, false)
    assert.match(done.text, /Done +✓/)
    assert.match(done.text, /Time +02:47/)
    assert.doesNotMatch(done.text, /Idle|Thinking|Working/)
    assert.ok(scene(120, 40, graphics, { agents: [working] }).animated)
  }
})

test("animation is local to active cards, including the second row", () => {
  const agents = [...roundDemo, { ...demo[3], id: "another", status: "Needs you" as const }]
  const board = panel(78, 46, agents)
  const [first, second] = [board.images[1], board.images[3]]
  const edge = (tick: number, image: typeof first) => board.render(tick)[image.y - 1][image.x].fg
  assert.equal(edge(0, first), edge(12, first))
  assert.notEqual(edge(0, second), edge(12, second))
  assert.match(board.text, /Needs you +!/)
})

test("inline activity and lanes exclude prior rounds, A and T keep them", () => {
  const root = { ...demo[0], status: "Done" as const, activity: "Done", roundStart: 100000,
    spans: [[1000, 2000], [125000, 167000]] as [number, number][],
    calls: [
      { name: "read", target: "previous.ts", start: 1000, end: 1020, status: "completed" as const },
      { name: "read", target: "latest.ts", start: 129000, end: 129040, status: "completed" as const },
    ] }
  const { text } = panel(55, 40, [root])
  assert.match(text, /00:29 +Odin +✓ read +latest.ts/)
  assert.match(text, /01:07 +Odin +✓ Done/)
  assert.match(text, /Odin +─+━+/)
  assert.doesNotMatch(text, /previous.ts/)
  const history = (view: "timeline" | "activity") => scene(55, 40, true, { agents: [root], sidePanel: true, view })
    .render(0).map(row => row.map(c => c.ch).join("")).join("\n")
  assert.match(history("activity"), /previous.ts/)
  assert.match(history("timeline"), /━+─+━+/)
})

test("Plan and Build do not import historical workers when there is no known round", () => {
  const children = ["HuginnDeep", "MuninnDeep", "Muninn", "Muninn", "Muninn"].map((agent, i) =>
    summarize({ ...session, agent, id: `worker-${i}`, parentID: session.id,
      time: { ...session.time, created: 20 + i } }, [], models, false, false, 600))
  for (const agent of ["plan", "build"]) {
    // The last message still belongs to OdinDeep immediately after switching.
    const root = summarize({ ...session, agent }, history, models, true, false, 600)
    const agents = hierarchy(root.id, [root, ...children])
    for (const w of [55, 79]) {
      const { images, text, navigation, current } = panel(w, 32, agents, "worker-1")
      assert.deepEqual(images.map(p => p.name), ["Odin"])
      assert.ok(text.includes(`O D I N · ${agent.toUpperCase()}`))
      assert.doesNotMatch(text, /#|Standby|Muninn|Huginn|Mimir/)
      assert.deepEqual(navigation.map(a => a.id), ["root"])
      assert.equal(current.id, "root")
    }
    const empty = panel(55, 32, [root])
    assert.equal(empty.images.length, 1)
    assert.deepEqual(empty.navigation, [root])
    assert.doesNotMatch(empty.text, /Standby|Done|00:00.*00:00/)
  }
})

test("round results survive completion, ordinary prompts and remounts until the next ODIN command", () => {
  const prompt = (created: number, text: string): SessionMessageInfo =>
    ({ type: "user", id: `u${created}`, text, time: { created } })
  const messages = [prompt(10, "Use FAST mode. Task: first"), prompt(100, "Use STANDARD mode. Task: second")]
  const root = () => summarize(session, messages, models, false, false, 500)
  const worker = (id: string, start: number, outcome: SessionInfo["outcome"]) =>
    summarize({ ...session, id, parentID: "root", agent: "Muninn", outcome,
      time: { created: start, updated: start + 5, idle: start + 5 } }, [], models, false, false, 500)
  const previous = worker("previous", 20, "succeeded")
  const current = worker("current", 110, "succeeded")
  const failed = worker("failed", 120, "failed")
  const stopped = worker("stopped", 130, "interrupted")
  const workers = [previous, current, failed, stopped]
  const show = () => panel(55, 32, hierarchy("root", [root(), ...workers]), current.id)
  assert.equal(show().current.id, current.id)
  messages.push(prompt(200, "Explain the results"))
  const finished = show()
  assert.deepEqual(finished.navigation.map(a => a.id), ["root", "current", "failed", "stopped"])
  assert.match(finished.text, /Done.*Failed.*Stopped/)
  assert.doesNotMatch(finished.text, /Awaiting/)
  assert.equal(finished.animated, false)
  const detail = scene(55, 32, true, { agents: [root(), ...workers], selected: current.id, view: "detail" })
  assert.equal(detail.current.id, current.id)
  messages.push(prompt(300, "Use FAST mode. Task: third"))
  assert.deepEqual(show().navigation.map(a => a.id), ["root"])
  for (const view of ["activity", "timeline"] as const) {
    assert.equal(scene(55, 32, true, { agents: [root(), ...workers], view }).navigation.length, 5)
  }
  const resumed = { ...previous, spans: [[20, 25], [310, 315]] as [number, number][], end: 315 }
  const late = { ...current, end: 340 }
  assert.deepEqual(panel(55, 32, [root(), resumed, late]).navigation.map(a => a.id), ["root", "previous"])
})

test("a plain prompt only starts another round when it actually delegates", () => {
  const messages: SessionMessageInfo[] = [
    { type: "user", id: "one", text: "Use FAST mode. Task: test", time: { created: 10 } },
    { type: "user", id: "two", text: "test", time: { created: 100 } },
  ]
  const start = () => summarize(session, messages, models, false, false, 500).roundStart
  assert.equal(start(), 10)
  messages.push({ type: "assistant", id: "answer", time: { created: 110 }, agent: "Odin", model, content: [
    { type: "tool", name: "subagent", id: "delegate", time: { created: 115 },
      state: { status: "running", input: { agent: "Muninn" }, metadata: {} } },
  ] })
  assert.equal(start(), 100)
  assert.equal(summarize({ ...session, revert: { messageID: "two" } }, messages, models, false, false, 500).roundStart, 10)
})

test("each running and waiting instance has its own card, and A/T retain finished sessions", () => {
  const old = { ...demo[2], id: "old", start: 1, task: "First task", name: "MuninnDeep",
    status: "Working" as const, model: "Live model", calls: [] }
  const fresh = { ...demo[2], id: "fresh", parentID: "old", task: "Second task", name: "Muninn",
    model: "Finished model", calls: [{ name: "read", target: "second.ts", start: 1, status: "completed" as const }] }
  const other = { ...demo[3], id: "extra", role: undefined, name: "explore", calls: [] }
  const agents = hierarchy("Odin", [demo[0], old, fresh, other])
  const overview = panel(55, 32, agents, fresh.id)
  assert.equal(overview.current.id, old.id)
  assert.match(overview.text, /Live model/)
  assert.doesNotMatch(overview.text, /#|Standby/)
  assert.match(overview.text, /explore/)
  assert.doesNotMatch(overview.text, /Finished model/)
  const waiting = hierarchy("Odin", [demo[0], old, { ...fresh, status: "Needs you" }])
  const pair = panel(55, 32, waiting)
  assert.equal(pair.current.id, fresh.id)
  assert.equal(pair.images.filter(i => i.name === "Muninn").length, 2)
  assert.match(pair.text, /Muninn #1.*Muninn #2/)
  assert.match(pair.text, /Working.*Needs you/)
  assert.deepEqual(pair.navigation.map(a => a.id), ["Odin", "old", "fresh"])
  assert.equal(panel(55, 32, waiting, old.id).current.id, old.id)
  assert.equal(scene(55, 32, true, { agents, view: "detail", selected: fresh.id }).current.id, old.id)
  for (const view of ["detail", "activity", "timeline"] as const) {
    const board = scene(55, 32, true, { agents, sidePanel: true, view, selected: fresh.id, historyDetail: true })
    const text = board.render(0).map(row => row.map(c => c.ch).join("")).join("\n")
    assert.equal(board.current.id, fresh.id)
    assert.deepEqual(board.navigation, agents)
    assert.match(text, /Muninn #2/)
    if (view === "timeline") {
      assert.match(text, /MuninnDeep #1/)
      assert.match(text, /explore/)
    } else assert.match(text, /second.ts/)
  }
})

test("activity fills the pane, scrolls across agents and stays independent of the timeline", () => {
  const show = (view: "activity" | "timeline", offset = 0) => {
    const board = scene(55, 24, true, { agents: demo, sidePanel: true, view, offset })
    assert.deepEqual(board.images, [])
    return { max: board.maxOffset, text: board.render(0).map(row => row.map(c => c.ch).join("")).join("\n") }
  }
  const first = show("activity")
  assert.match(first.text, /A C T I V I T Y/)
  assert.match(first.text, /Mimir +▸ read +src\/cache\/store.ts/)
  assert.ok(first.max > 0)
  const last = show("activity", first.max)
  assert.doesNotMatch(last.text, /store\.ts/)
  assert.match(last.text, /Odin/)
  assert.equal(show("activity", first.max + 10).text, last.text)
  assert.match(show("timeline").text, /T I M E L I N E/)
})

test("the side panel drops finished parents and scrolls only when live instances fill the panel", () => {
  const done = Array.from({ length: 10 }, (_, i) => ({ ...demo[1], id: `agent${i}`, name: `agent${i}`, role: undefined }))
  const agents = hierarchy("Odin", [demo[0], ...done, { ...demo[3], parentID: "agent9" }])
  const small = panel(55, 17, agents)
  assert.deepEqual(small.images.map(p => p.name), ["Odin", "Mimir"])
  assert.doesNotMatch(small.text, /AGENT/)
  assert.match(small.text, /▸ read/)
  assert.match(panel(55, 16, agents).text, /▸ read/)
  const busy = agents.map(a => a.status === "Done" ? { ...a, status: "Working" as const } : a)
  for (const selected of done) {
    const { text } = panel(55, 9, busy, selected.id)
    assert.ok(text.includes(selected.name.toUpperCase()))
    assert.match(text, /ODIN/)
    assert.match(text, /Working/)
  }
})

test("one, two and many simultaneous workers fit without empty seats, grouping or overlap", () => {
  for (const n of [1, 2, 4, 5, 6, 8, 12]) {
    const workers = Array.from({ length: n }, (_, i) => ({ ...demo[3], id: `m${i}` }))
    const agents = hierarchy("Odin", [demo[0], ...workers])
    for (const w of [45, 55, 79]) {
      for (const h of [22, 24, 31, 32, 40, 52]) {
        const { text, images, navigation } = panel(w, h, agents)
        assert.equal(navigation.length, n + 1)
        assert.equal(text.match(/Working/g)?.length, n, `${w}×${h} with ${n} workers`)
        assert.doesNotMatch(text, /Standby|#\d+\/\d+/)
        if (n <= 3 || (n <= 6 && h >= 31)) assert.equal(images.length, 1 + n)
        if (n === 1) assert.equal(images[1].x + images[1].width / 2, Math.floor(w / 2))
      }
    }
  }
})
