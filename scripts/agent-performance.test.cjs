const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

function load(file, deps = {}) {
  const module = { exports: {} }
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  new Function('require', 'module', 'exports', outputText)(name => (name in deps ? deps[name] : require(name)), module, module.exports)
  return module.exports
}
const policy = load('lib/agent-performance-policy.ts')
const popat = load('lib/popat-policy.ts')
const manager = load('lib/manager-policy.ts')

test('every team has closed, in-progress and pending buckets with no status in two buckets', () => {
  for (const role of policy.PERFORMANCE_ROLES) {
    const all = Object.values(policy.STATUS_BUCKETS[role]).flat()
    assert.equal(new Set(all).size, all.length, `${role} reuses a status`)
    assert.ok(!all.includes('cancelled') && !all.includes('refunded'))
    assert.ok(policy.STATUS_BUCKETS[role].closed.length > 0)
  }
})

test('month window gives this and last month, across a year boundary too', () => {
  assert.deepEqual(Object.assign({}, policy.monthWindow(new Date('2026-12-13T10:00:00Z'))), { thisKey: '2026-12', lastKey: '2026-11', thisName: 'December 2026', lastName: 'November 2026' })
  const jan = policy.monthWindow(new Date('2027-01-02T00:00:00Z'))
  assert.equal(jan.lastKey, '2026-12')
})

test('rows turn into numbers, empty rows into zeros, and totals add up', () => {
  assert.equal(policy.rowToSummary(undefined).closedTotal, 0)
  const row = policy.rowToSummary({ closed_total: '3', closed_this: 2, profit_this: '12345', profit_last: '-500', pending: 4 })
  assert.equal(row.closedTotal, 3); assert.equal(row.profitThisMonthCents, 12345); assert.equal(row.profitLastMonthCents, -500)
  assert.equal(policy.addSummaries([row, row]).profitThisMonthCents, 24690)
  assert.equal(policy.formatCents(-1200), '-$12.00')
  assert.equal(policy.percent(1, 0), null)
})

test('Popat stays on unless someone explicitly turned it off', () => {
  assert.equal(popat.popatAllowed(undefined), true)
  assert.equal(popat.popatAllowed(null), true)
  assert.equal(popat.popatAllowed(true), true)
  assert.equal(popat.popatAllowed(false), false)
})

test('managers are blocked from inventory pages but not from orders or leads', () => {
  for (const path of ['/admin/products', '/admin/products/toyota/x', '/admin/operations', '/admin/uploads']) assert.equal(manager.isManagerBlocked(path), true, path)
  for (const path of ['/admin/order-operations', '/admin/leads', '/admin/productsx']) assert.equal(manager.isManagerBlocked(path), false, path)
})

test('one person can only ever read their own results: the SQL filters on the staff id from the session', () => {
  const source = readFileSync('lib/agent-performance.ts', 'utf8')
  assert.match(source, /\$1::text IS NULL OR a\.staff_id = \$1/)
  assert.match(source, /readAgentPerformance\(staffId: string, role/)
  const home = readFileSync('app/staff/home/page.tsx', 'utf8')
  assert.match(home, /readAgentPerformance\(staff\.id, staff\.role\)/)
  assert.doesNotMatch(home, /searchParams/)
})

test('the manager page is closed to limited staff and inventory layouts redirect managers', () => {
  const page = readFileSync('app/staff/manager/page.tsx', 'utf8')
  assert.match(page, /staff\.accessLevel !== "all"\) redirect/)
  for (const dir of ['products', 'operations', 'uploads']) assert.match(readFileSync(`app/admin/${dir}/layout.tsx`, 'utf8'), /session\?\.source === 'staff'\) redirect/)
})

test('Popat is checked before the assistant answers and on the knowledge page', () => {
  assert.match(readFileSync('app/api/staff/assistant/route.ts', 'utf8'), /hasPopat\(staff\.id\)[\s\S]*?403/)
  assert.match(readFileSync('app/staff/knowledge/page.tsx', 'utf8'), /hasPopat\(staff\.id\)/)
  assert.match(readFileSync('components/admin/team-directory-client.tsx', 'utf8'), /Assign Popat to this user/)
})
