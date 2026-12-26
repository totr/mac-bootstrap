import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { test } from "node:test"

const agents = new URL("../../agents/", import.meta.url)
const read = (name: string) => readFileSync(new URL(`${name}.md`, agents), "utf8")

// Paired solvers must get the same prompt, permissions and step limit.
const shared = (name: string) => read(name).replace(/^(description|model|color):.*\n/gm, "")
const pairs = [["Huginn", "Muninn"], ["HuginnDeep", "MuninnDeep"]] as const

for (const [a, b] of pairs) {
  test(`${a} and ${b} differ only in description, model and color`, () => {
    assert.equal(shared(a), shared(b))
  })
}

// Agents keep OpenCode's defaults apart from these rules. Delegation stays
// restricted because a child such as `general` has its own edit permission.
const worker = ["edit * deny", "subagent * deny", "question * deny"]
const coordinator = (...children: string[]) =>
  ["edit * deny", "subagent * deny", ...children.map(child => `subagent ${child} allow`)]
const expected: Record<string, string[]> = {
  Odin: coordinator("Huginn", "Muninn", "Mimir", "MimirReview"),
  OdinDeep: coordinator("HuginnDeep", "MuninnDeep", "MimirDeep"),
  Huginn: worker, HuginnDeep: worker,
  Muninn: worker, MuninnDeep: worker,
  Mimir: worker, MimirDeep: worker, MimirReview: worker,
}

test("every agent denies edits and delegates only to its own workers", () => {
  const names = readdirSync(agents).filter(file => file.endsWith(".md")).map(file => file.slice(0, -3))
  assert.deepEqual(names.sort(), Object.keys(expected).sort())
  for (const name of names) {
    const block = read(name).match(/^permissions:\n((?:  - .*\n)+)---$/m)?.[1] ?? ""
    const rules = block.trimEnd().split("\n").map(line =>
      line.replace(/^  - \{ action: (.+), resource: (.+), effect: (.+) \}$/, "$1 $2 $3").replaceAll('"', ""))
    assert.deepEqual(rules, expected[name], name)
  }
})
