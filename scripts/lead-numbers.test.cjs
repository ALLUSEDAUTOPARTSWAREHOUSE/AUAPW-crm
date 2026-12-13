const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')
function load(path, deps = {}) {
  const out = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const m = { exports: {} }; new Function('require', 'module', 'exports', out)(n => n in deps ? deps[n] : require(n), m, m.exports); return m.exports
}
const policy = load('lib/lead-number-policy.ts')

test('numbers use the order-number shape and reject anything else', () => {
  const n = policy.formatLeadNumber(new Date('2026-12-13T05:00:00Z'), 'ab12-cd34ef')
  assert.equal(n, 'AUA-261213-AB12CD')
  assert.equal(policy.isLeadNumber(n), true)
  for (const bad of ['', 'AUA-261213-abc123', 'AUA-26121-ABC123', "AUA-261213-ABC123'; DROP", null, 5]) assert.equal(policy.isLeadNumber(bad), false)
  assert.equal(policy.formatLeadNumber(new Date('2026-12-13T05:00:00Z'), 'x'), 'AUA-261213-X00000')
})

test('a quote can become an order only with a name, an email and a price', () => {
  const { leadOrderBlocker } = load('lib/lead-order.ts', { 'server-only': {}, '@/lib/db': {}, '@/lib/followup': {}, '@/lib/lead-number': {} })
  assert.equal(leadOrderBlocker({ fullName: 'A', email: 'a@x.co', quoteAmount: 10 }), null)
  assert.match(leadOrderBlocker({ fullName: 'A', email: '', quoteAmount: 10 }), /email/)
  assert.match(leadOrderBlocker({ fullName: 'A', email: 'a@x.co', quoteAmount: null }), /price/)
  assert.match(leadOrderBlocker({ fullName: ' ', email: 'a@x.co', quoteAmount: 10 }), /name/)
})

test('the same number flows lead to order to invoice, and one click makes one order', () => {
  const sql = readFileSync('scripts/lead-numbers.sql', 'utf8')
  assert.doesNotMatch(sql, /\b(drop|truncate|delete\s+from|alter\s+table)\b/i)
  assert.match(sql, /number text NOT NULL UNIQUE/)
  const order = readFileSync('lib/lead-order.ts', 'utf8')
  assert.match(order, /orderNumber: number/)
  assert.match(order, /SET order_id = 'pending' WHERE lead_id = \$1 AND order_id IS NULL/)
  const fu = readFileSync('lib/followup.ts', 'utf8')
  assert.match(fu, /isLeadNumber\(input\.orderNumber\) \? input\.orderNumber : makeOrderNumber\(\)/)
  assert.match(fu, /await assignLeadNumber\(lead\.id\)\.catch\(\(\) => null\)/)
  const action = readFileSync('app/lead-order-actions.ts', 'utf8')
  assert.match(action, /if \(!admin\) redirect\("\/admin\/login"\)/)
  assert.match(action, /if \(!created\)/)
  assert.match(readFileSync('lib/followup-notify.ts', 'utf8'), /Your quote\$\{reference/)
})

test('car-part.com is only a link staff open themselves; nothing fetches it', () => {
  assert.match(readFileSync('components/leads/lead-pipeline.tsx', 'utf8'), /href="https:\/\/www\.car-part\.com\/" target="_blank" rel="noopener noreferrer"/)
  for (const f of ['lib/lead-number.ts', 'lib/lead-order.ts', 'app/lead-order-actions.ts']) assert.doesNotMatch(readFileSync(f, 'utf8'), /car-part/i)
})
