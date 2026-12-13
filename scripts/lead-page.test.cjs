const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')
function load(path) {
  const out = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const m = { exports: {} }; new Function('require', 'module', 'exports', out)(require, m, m.exports); return m.exports
}
const { mergeTimeline, callLength } = load('lib/lead-timeline-policy.ts')

test('timeline is newest first, capped, and bad dates sink to the end', () => {
  const mk = (at, title) => ({ kind: 'call', at, incoming: true, title, detail: null, who: null })
  const out = mergeTimeline([mk('2026-12-01T10:00:00Z', 'old'), mk('nonsense', 'bad'), mk('2026-12-02T10:00:00Z', 'new')])
  assert.deepEqual(out.map(i => i.title), ['new', 'old', 'bad'])
  assert.equal(mergeTimeline(out, 1).length, 1); assert.equal(mergeTimeline(out, -3).length, 0)
})
test('call length reads naturally', () => {
  assert.equal(callLength(0), 'no answer'); assert.equal(callLength(null), 'no answer'); assert.equal(callLength(45), '45s')
  assert.equal(callLength(185), '3 min 5s'); assert.equal(callLength(3900), '1h 05m')
})
test('lead pages are scoped: admin by session, agent only for assigned leads, nothing writes', () => {
  const staff = readFileSync('app/staff/leads/[id]/page.tsx', 'utf8')
  assert.match(staff, /staff\.accessLevel === "all" \|\| staff\.role !== "sales_agent"/)
  assert.match(staff, /kind: "staff"/)
  assert.match(readFileSync('app/admin/leads/[id]/page.tsx', 'utf8'), /redirect\("\/admin\/login"\)/)
  assert.doesNotMatch(readFileSync('lib/lead-timeline.ts', 'utf8'), /INSERT|UPDATE|DELETE/)
  assert.match(readFileSync('lib/lead-pipeline.ts', 'utf8'), /where\.push\(`l\.id = \$\{add\(filters\.id\)\}`\)/)
})
