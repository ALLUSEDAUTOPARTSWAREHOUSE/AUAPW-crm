const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')
function load(path) {
  const out = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const m = { exports: {} }; new Function('require', 'module', 'exports', out)(require, m, m.exports); return m.exports
}
const p = load('lib/team-dashboards-policy.ts')

test('four teams map to the right department roles', () => {
  assert.deepEqual([...p.TEAM_IDS], ['sales', 'billing', 'buying', 'support'])
  assert.equal(p.TEAMS.sales.role, 'sales_agent'); assert.equal(p.TEAMS.billing.role, 'finance_team')
  assert.equal(p.TEAMS.buying.role, 'buying_team'); assert.equal(p.TEAMS.support.role, 'support_team')
})
test('unknown or missing team falls back to sales', () => {
  assert.equal(p.resolveTeam(undefined), 'sales'); assert.equal(p.resolveTeam('x'), 'sales')
  assert.equal(p.resolveTeam('support'), 'support'); assert.equal(p.resolveTeam(['billing', 'sales']), 'billing')
})
test('limited members belong to their team; all-access managers are listed separately', () => {
  const people = [
    { id: '1', role: 'sales_agent', accessLevel: 'limited' }, { id: '2', role: 'support_team', accessLevel: 'limited' },
    { id: '3', role: 'sales_agent', accessLevel: 'all' },
  ]
  const g = p.groupMembers(people, 'sales')
  assert.deepEqual(g.team.map(x => x.id), ['1']); assert.deepEqual(g.managers.map(x => x.id), ['3'])
  assert.equal(p.accessBadge('all'), 'All access'); assert.equal(p.accessBadge('limited'), 'Limited access')
})
test('the admin team dashboards page and its menu links are gone; the read-only data code stays for My work', () => {
  const { existsSync } = require('node:fs')
  assert.equal(existsSync('app/admin/teams/page.tsx'), false)
  assert.doesNotMatch(readFileSync('components/admin/admin-sidebar.tsx', 'utf8'), /\/admin\/teams/)
  assert.doesNotMatch(readFileSync('components/admin/admin-nav.tsx', 'utf8'), /\/admin\/teams/)
  assert.doesNotMatch(readFileSync('lib/team-dashboards.ts', 'utf8'), /INSERT|UPDATE|DELETE/)
})
