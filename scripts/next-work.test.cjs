const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')
const out = ts.transpileModule(readFileSync('lib/next-work-policy.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const m = { exports: {} }; new Function('require', 'module', 'exports', out)(require, m, m.exports)
const { buildWorkPlan } = m.exports
const base = { role: 'sales_agent', assignedOrders: 0, assignedQuotes: 0, newLeads: 0, contactedLeads: 0, quotedLeads: 0, staleQuoted: 0, oldestNewHours: null, queue: [] }

test('sales: new leads come first, then stale quotes, capped at three steps', () => {
  const plan = buildWorkPlan({ ...base, newLeads: 2, contactedLeads: 1, quotedLeads: 4, staleQuoted: 3, oldestNewHours: 5.7 })
  assert.match(plan.summary[0], /2 new leads, 1 contacted, 4 quoted/)
  assert.match(plan.next[0].text, /2 new leads first\. The oldest has waited 5h/)
  assert.match(plan.next[1].text, /3 quotes with no update/)
  assert.equal(plan.next.length, 3)
  assert.equal(plan.next[0].href, '/staff/leads')
})
test('an empty queue still gives one useful suggestion and singular wording', () => {
  assert.equal(buildWorkPlan(base).next.length, 1)
  assert.match(buildWorkPlan({ ...base, newLeads: 1 }).next[0].text, /1 new lead first/)
})
test('non-sales roles summarise their team queue', () => {
  const plan = buildWorkPlan({ ...base, role: 'buying_team', assignedOrders: 1, queue: [{ label: 'Paid, to source and ship', value: 6 }, { label: 'Shipped', value: 0 }] })
  assert.match(plan.summary.join(' '), /Paid, to source and ship: 6/)
  assert.match(plan.next[0].text, /Paid, to source and ship/)
  assert.ok(!plan.next.some(s => /"Shipped"/.test(s.text)))
})
test('home page shows the plan and the reader is read only', () => {
  assert.match(readFileSync('app/staff/home/page.tsx', 'utf8'), /Suggested next work/)
  const src = readFileSync('lib/staff-overview.ts', 'utf8')
  assert.doesNotMatch(src.slice(src.indexOf('readWorkFacts')), /INSERT|UPDATE |DELETE/)
})
