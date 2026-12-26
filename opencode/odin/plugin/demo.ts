import { hierarchy, type Agent, type Call } from "./tracker.ts"
import type { Role } from "./art.ts"

// Sample round for `/odin-live demo` and the tests, on a fixed clock.
function sample(role: Role, model: string, task: string, used: number, spans: [number, number][],
  count: number, recent: Call[] = []): Agent {
  const calls = Array.from({ length: count - recent.length }, (_, i): Call => {
    const [a, b] = spans[i % spans.length]
    const start = Math.round((a + ((i * 13 + 3) % 31) / 31 * (b - a)) * 1000)
    return { name: "read", target: "src/cache/ttl.ts", start, end: start + 24, status: "completed" }
  }).sort((a, b) => a.start - b.start)
  const status = role === "Mimir" ? "Working" : role === "Odin" ? "Idle" : "Done"
  return {
    id: role, parentID: role === "Odin" ? undefined : "Odin", name: role + "Deep", role, model, task,
    variant: role === "Odin" ? "xhigh" : "high", used: used * 1000,
    limit: model.startsWith("GPT") ? 400000 : 200000, status, activity: status,
    start: spans[0][0] * 1000, end: role === "Odin" ? 167000 : spans.at(-1)![1] * 1000,
    spans: spans.map(([a, b]) => [a * 1000, b * 1000]), calls: [...calls, ...recent],
    depth: 0, children: 0,
  }
}

export const demo = hierarchy("Odin", [
  sample("Odin", "GPT-6.3 Astra", "Evaluate cache design", 192, [[0, 7], [74, 86], [147, 152]], 3),
  sample("Huginn", "GPT-6.3 Astra", "Compare eviction policies", 84, [[7, 64], [86, 134]], 32, [
    { name: "grep", target: "maxEntries", start: 133000, end: 133036, status: "completed" },
  ]),
  sample("Muninn", "Claude Opus 5.6", "Review expiry edge cases", 62, [[7, 74], [86, 152]], 28),
  sample("Mimir", "Claude Fable 5.2", "Verify cache invalidation", 24, [[152, 167]], 6, [
    { name: "glob", target: "**/*.test.ts", start: 163000, end: 163012, status: "completed" },
    { name: "grep", target: "invalidate · src/cache/", start: 165000, end: 165031, status: "completed" },
    { name: "read", target: "src/cache/store.ts", start: 167000, status: "running" },
  ]),
])

// Two completed solvers remain visible while the verifier works.
export const roundDemo = [{ ...demo[0], roundStart: demo[0].start }, ...demo.slice(1)]
