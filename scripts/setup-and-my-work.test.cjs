const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

function load(path, stubs = {}) {
  const js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022' } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', js)(id => { if (id in stubs) return stubs[id]; throw new Error('unexpected import ' + id) }, module, module.exports)
  return module.exports
}
const access = load('lib/staff-access.ts', { zod: require('zod') })
const overview = load('lib/staff-overview.ts', { 'server-only': {}, '@/lib/db': { pool: {} }, '@/lib/team-dashboards': { readTeamStats: async () => [] }, '@/lib/staff-access': access })

test('sales users get the Sales Dialer, developers do not get orders', () => {
  const sales = overview.staffLinks('sales_agent', '/staff/sales').map(l => l.href)
  assert.deepEqual(sales, ['/staff/sales', '/staff/leads', '/staff/dialer', '/staff/operations', '/staff/catalog', '/staff/knowledge'])
  const dev = overview.staffLinks('developer_team', '/staff/developer').map(l => l.href)
  assert.ok(!dev.includes('/staff/operations') && !dev.includes('/staff/dialer'))
  assert.ok(!sales.some(h => h.startsWith('/admin')))
})

test('access label names the department and level', () => {
  assert.equal(overview.describeStaffAccess('support_team', 'limited'), 'Support · Limited access')
})

test('setup page is admin-only, only runs known steps, and shows env names but never values', () => {
  const action = readFileSync('app/admin/setup/actions.ts', 'utf8')
  assert.match(action, /getAdminSession\(\)/)
  assert.match(action, /isSetupStep\(step\)/)
  const page = readFileSync('app/admin/setup/page.tsx', 'utf8')
  assert.match(page, /if \(!\(await getAdminSession\(\)\)\) redirect/)
  const lib = readFileSync('lib/integration-setup.ts', 'utf8')
  assert.match(lib, /Boolean\(env\[name\]\?\.trim\(\)\)/)
  assert.match(lib, /anyOf: \["EMAIL_FROM", "RESEND_EMAIL_DOMAIN"\]/)
  assert.doesNotMatch(page, /process\.env/)
})

test('setup SQL is additive only and is shipped with the deployment', () => {
  for (const file of ['scripts/justcall.sql', 'scripts/lead-approval.sql', 'scripts/lead-pipeline.sql', 'scripts/lead-numbers.sql']) {
    const sql = readFileSync(file, 'utf8')
    assert.doesNotMatch(sql, /\b(drop|truncate|delete\s+from)\b/i)
  }
  assert.match(readFileSync('next.config.ts', 'utf8'), /"\/admin\/setup": \["\.\/scripts\/justcall\.sql", "\.\/scripts\/lead-approval\.sql", "\.\/scripts\/lead-pipeline\.sql", "\.\/scripts\/lead-numbers\.sql"\]/)
})

test('limited users land on My work from the nav and the page rejects full-access sessions', () => {
  assert.match(readFileSync('app/staff/layout.tsx', 'utf8'), /href="\/staff\/home"/)
  assert.match(readFileSync('app/staff/home/page.tsx', 'utf8'), /accessLevel === "all"\) redirect/)
})

test('setup stays re-runnable after the tables exist, so older installs can pick up new columns', () => {
  const page = readFileSync('app/admin/setup/page.tsx', 'utf8')
  assert.doesNotMatch(page, /disabled=\{item\.ready\}/)
  assert.match(page, /Run again to apply updates/)
})

test('assignment counts are only shown for roles that use followup assignments', () => {
  assert.equal(overview.hasAssignmentCounts('sales_agent'), true)
  assert.equal(overview.hasAssignmentCounts('support_team'), true)
  assert.equal(overview.hasAssignmentCounts('buying_team'), false)
  assert.equal(overview.hasAssignmentCounts('finance_team'), false)
  assert.equal(overview.hasAssignmentCounts('developer_team'), false)
})
