/** @jsxImportSource @opentui/solid */
import { readFileSync } from "node:fs"
import { Plugin, usePlugin } from "@opencode/plugin/tui"
import type { PanelInput } from "@opencode/plugin/tui/context"
import { NativeImage, RGBA, StyledText, TextAttributes, type TextChunk } from "@opentui/core"
import { batch, createEffect, createMemo, createSignal, For, Index, onCleanup, Show, untrack } from "solid-js"
import { compositePortrait, type Artwork, type Role } from "./art.ts"
import { roundDemo } from "./demo.ts"
import { isOdinCommand, leavesOdin } from "./commands.ts"
import { liveCouncil } from "./council.ts"
import { supportsImages } from "./kitty.ts"
import { night, scene, type Cell, type View } from "./scene.ts"
import { active, hydrate, snapshot } from "./tracker.ts"

const panelName = "odin.yggdrasil"

// Keep image nodes mounted across status, usage and animation updates.
const artwork = new URL("../assets/yggdrasil/", import.meta.url)
const colors = new Map<string, RGBA>()
function color(hex: string) {
  let value = colors.get(hex)
  if (!value) {
    value = RGBA.fromHex(hex)
    colors.set(hex, value)
  }
  return value
}

function styled(row: Cell[]) {
  const chunks: TextChunk[] = []
  let last: Cell | undefined
  for (const cell of row) {
    if (cell.fg === last?.fg && cell.bg === last.bg && cell.bold === last.bold) {
      chunks[chunks.length - 1].text += cell.ch
    } else {
      chunks.push({
        __isChunk: true, text: cell.ch, fg: color(cell.fg), bg: color(cell.bg),
        attributes: cell.bold ? TextAttributes.BOLD : 0,
      })
    }
    last = cell
  }
  return new StyledText(chunks)
}

function Panel(props: { panel?: PanelInput; demo: boolean }) {
  const ctx = usePlugin()
  const { data } = ctx
  const [size, setSize] = createSignal({ width: props.panel?.width ?? ctx.renderer.width, height: ctx.renderer.height })
  const [graphics, setGraphics] = createSignal(Boolean(ctx.renderer.capabilities?.kitty_graphics || supportsImages(process.env)))
  const portraits = new Map<Role, NativeImage>()
  onCleanup(() => {
    for (const image of portraits.values()) image.dispose()
  })
  function source(name: Artwork) {
    const url = new URL(name + ".png", artwork)
    if (name === "wordmark" || name === "tree") return url
    const cached = portraits.get(name)
    if (cached) return cached
    const owner = ctx.renderer.nativeScene.resourceContext
    try {
      const png = NativeImage.decode(readFileSync(url), { owner })
      try {
        const pixels = png.raw("rgba8")
        compositePortrait(pixels, color(night).toInts())
        const portrait = NativeImage.fromPixels(pixels.data, pixels.width, pixels.height, { owner, stride: pixels.stride })
        portraits.set(name, portrait)
        return portrait
      } finally {
        png.dispose()
      }
    } catch {
      queueMicrotask(() => setGraphics(false))
    }
  }
  const [focus, setFocus] = createSignal<string>()
  const [view, setView] = createSignal<View>("graph")
  const [historyDetail, setHistoryDetail] = createSignal(false)
  const [offset, setOffset] = createSignal(0)
  const [warning, setWarning] = createSignal<string>()
  const [now, setNow] = createSignal(Date.now())
  const [tick, setTick] = createSignal(0)
  const root = createMemo(() => props.demo || !props.panel ? "" : data.session.root(props.panel.sessionID))
  const [reload, setReload] = createSignal(0)

  // The host updates its reactive stores from events. Warm only the visible
  // session family, including descendants opened for the first time.
  createEffect(() => {
    const id = root()
    reload()
    setWarning(undefined)
    if (!id) return
    const controller = new AbortController()
    void untrack(() => hydrate(ctx, id, controller.signal)).then(ok => {
      if (!ok && !controller.signal.aborted) setWarning("Some history unavailable · R retry · Q close")
    })
    onCleanup(() => controller.abort())
  })

  const agents = createMemo(() => props.demo || !props.panel ? roundDemo : snapshot(data, props.panel.sessionID, now()))
  // Keep the detail open at completion and release it on round rollover.
  createEffect(() => {
    const id = focus()
    if (!id || historyDetail() || (view() !== "graph" && view() !== "detail")) return
    if (liveCouncil(agents()).some(a => a.id === id)) return
    setFocus(undefined)
    setOffset(0)
    setView("graph")
  })
  const running = createMemo(() => !props.demo && agents().some(active))
  createEffect(() => {
    if (!running()) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    onCleanup(() => clearInterval(timer))
  })
  createEffect(() => {
    root()
    setFocus(undefined)
    setView("graph")
    setOffset(0)
  })
  const board = createMemo(() => scene(size().width, size().height, graphics(), {
    agents: agents(), selected: focus(), view: view(), offset: offset(), historyDetail: historyDetail(),
    demo: props.demo, warning: warning(), sidePanel: props.panel?.presentation === "panel",
  }))
  const animate = createMemo(() => board().animated)
  createEffect(() => {
    if (!animate()) return
    const timer = setInterval(() => setTick(n => n + 1), 110)
    onCleanup(() => clearInterval(timer))
  })
  const images = createMemo(() => board().images, [], {
    equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  })
  const rows = createMemo((previous: { cells: Cell[]; text: StyledText }[]) => {
    const frame = board().render(tick())
    return frame.map((cells, i) => {
      const old = previous[i]
      if (old && old.cells.length === cells.length && cells.every((c, j) => c === old.cells[j])) return old
      return { cells: cells.slice(), text: styled(cells) }
    })
  }, [])
  function move(delta: number) {
    const { navigation, current } = board()
    if (navigation.length) setFocus(navigation[(navigation.indexOf(current) + delta + navigation.length) % navigation.length].id)
    setOffset(0)
  }
  function toggle(target: View) {
    batch(() => {
      setFocus(board().current?.id)
      setHistoryDetail(target === "detail" && (view() === "timeline" || view() === "activity"))
      setOffset(0)
      setView(v => v === target ? "graph" : target)
    })
  }
  function vertical(delta: number) {
    if (view() !== "detail" && view() !== "activity") return move(delta)
    const max = board().maxOffset
    setOffset(n => Math.max(0, Math.min(Math.min(n, max) + delta, max)))
  }
  function close() {
    if (props.panel) props.panel.close()
    else ctx.ui.router.navigate({ type: "home" })
  }
  ctx.keymap.layer(() => ({
    priority: 100,
    commands: [
      { bind: "left", run: () => move(-1) },
      { bind: "right", run: () => move(1) },
      { bind: "up", run: () => vertical(-1) },
      { bind: "down", run: () => vertical(1) },
      { bind: "return", run: () => toggle("detail") },
      { bind: "a", run: () => toggle("activity") },
      { bind: "t", run: () => toggle("timeline") },
      { bind: "r", run: () => { setReload(n => n + 1) } },
      { bind: "i", run: () => { setGraphics(g => !g) } },
      { bind: "f", run: () => props.panel?.toggleFullscreen() },
      { bind: "q", run: close },
      { bind: "escape", run: () => { if (view() === "graph") close(); else toggle(view()) } },
      { bind: "o", run: () => {
        const node = board().current
        if (node && props.panel && !props.demo) {
          close()
          ctx.ui.router.navigate({ type: "session", sessionID: node.id })
        }
      } },
    ],
  }))
  return (
    <box width="100%" height="100%" alignItems="center" justifyContent="center" backgroundColor={night}
      onSizeChange={function () { setSize({ width: this.width, height: this.height }) }}>
      <box width={Math.min(177, size().width)} height={rows().length} flexShrink={0}>
        <Index each={rows()}>{row =>
          <text height={1} width="100%" wrapMode="none"
            ref={node => { createEffect(() => { node.content = row().text }) }} />
        }</Index>
        <For each={images()}>{image => (
          <image position="absolute" left={image.x} top={image.y} width={image.width} height={image.height}
            fit="fit" protocol="kitty" source={source(image.name)}
            onError={() => { setGraphics(false) }} />
        )}</For>
      </box>
    </box>
  )
}

export default Plugin.define({
  id: "odin.yggdrasil",
  setup(ctx) {
    const [example, setExample] = createSignal(false)
    let focusTimer: ReturnType<typeof setTimeout> | undefined
    let panelInput: PanelInput | undefined
    const stop = ctx.data.on("session.inbox.enqueued", ({ data: { sessionID, item } }) => {
      if (item.type !== "user" || !isOdinCommand(item.payload.text)) return
      const route = ctx.ui.router.current()
      if (route.type !== "session" || route.sessionID !== sessionID) return
      setExample(false)
      if (!ctx.ui.panel.open(panelName, { presentation: "panel" })) return
      // The session frame focuses a newly mounted panel. Give input back to
      // the composer once OpenCode has installed the pane commands.
      clearTimeout(focusTimer)
      focusTimer = setTimeout(() => {
        if (ctx.ui.panel.current()?.sessionID !== sessionID) return
        // OpenCode can force fullscreen when vertical tabs leave too little
        // space for the split. Don't hide the prompt in that case.
        if (panelInput?.presentation === "fullscreen") {
          ctx.ui.panel.close()
          ctx.ui.toast.show({ message: "Widen the terminal for Yggdrasil or use /odin-live." })
          return
        }
        ctx.keymap.dispatch("pane.focus.left")
      }, 0)
    })
    // OpenCode commits an agent switch with the next message, not on Tab.
    const stopAgent = ctx.data.on("session.agent.selected", ({ data: { sessionID, agent, previous } }) => {
      if (!leavesOdin(previous, agent) || ctx.ui.panel.current()?.sessionID !== sessionID) return
      clearTimeout(focusTimer)
      ctx.ui.panel.close()
    })
    const unregister = ctx.ui.router.register({
      name: "yggdrasil-demo",
      render: () => <Panel demo={true} />,
    })
    ctx.ui.slot({
      append: "session.panel",
      render: panel => {
        panelInput = panel
        onCleanup(() => { if (panelInput === panel) panelInput = undefined })
        return (
          <Show when={panel.name === panelName}>
            <Panel panel={panel} demo={example()} />
          </Show>
        )
      },
    })
    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [{
        id: "odin.live", title: "ODIN: Open Yggdrasil", group: "ODIN", palette: true,
        slash: { name: "odin-live", arguments: true },
        run: input => {
          clearTimeout(focusTimer)
          setExample(input?.trim() === "demo")
          if (example() && ctx.ui.router.current().type === "home") {
            ctx.ui.router.navigate({ type: "plugin", name: "yggdrasil-demo" })
            return
          }
          if (!ctx.ui.panel.open(panelName, { presentation: "fullscreen" })) {
            ctx.ui.toast.show({ message: "Open a session first, or use /odin-live demo." })
          }
        },
      }],
    }))
    return () => {
      stop()
      stopAgent()
      clearTimeout(focusTimer)
      unregister()
    }
  },
})
