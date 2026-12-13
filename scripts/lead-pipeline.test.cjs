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
const policy = load('lib/lead-pipeline-policy.ts')
const query = load('lib/lead-pipeline-query.ts', { '@/lib/lead-pipeline-policy': policy })

test('every stage maps to one of the five existing lead statuses, so reports keep working', () => {
  const allowed = ['new', 'contacted', 'quoted', 'won', 'lost']
  for (const stage of policy.STAGES) assert.ok(allowed.includes(policy.stagePatch(stage).status), stage)
  assert.deepEqual(policy.stagePatch('negotiating'), { status: 'quoted', substage: 'negotiating' })
  assert.deepEqual(policy.stagePatch('won'), { status: 'won', substage: null })
})

test('a stage round-trips through status and substage', () => {
  for (const stage of policy.STAGES) {
    const { status, substage } = policy.stagePatch(stage)
    assert.equal(policy.resolveStage(status, substage), stage)
  }
  assert.equal(policy.resolveStage('quoted', null), 'quote_sent')
  assert.equal(policy.resolveStage('quoted', 'garbage'), 'quote_sent')
  assert.equal(policy.resolveStage('anything-else', null), 'new')
})

test('lost reason is trimmed and bounded', () => {
  assert.equal(policy.cleanLostReason('  too   expensive '), 'too expensive')
  assert.equal(policy.cleanLostReason('   '), null)
  assert.equal(policy.cleanLostReason(undefined), null)
  assert.equal(policy.cleanLostReason('x'.repeat(201)), null)
  assert.equal(policy.cleanLostReason('x'.repeat(200)).length, 200)
})

test('wait warnings follow the mockup rules and skip closed leads', () => {
  const now = Date.parse('2026-12-13T12:00:00Z'), ago = h => new Date(now - h * 3600_000).toISOString()
  assert.equal(policy.waitWarning('new', ago(0), false, now), 'New lead with no owner')
  assert.equal(policy.waitWarning('new', ago(16), true, now), 'New lead waiting 16h')
  assert.equal(policy.waitWarning('new', ago(0), true, now), null)
  assert.equal(policy.waitWarning('quote_sent', ago(25), true, now), 'Quote with no reply 25h')
  assert.equal(policy.waitWarning('quote_sent', ago(5), true, now), null)
  assert.equal(policy.waitWarning('won', ago(500), true, now), null)
  assert.equal(policy.waitWarning('lost', ago(500), false, now), null)
  assert.equal(policy.waitWarning('negotiating', 'not a date', true, now), null)
})

test('the page query keeps only known stages and tags and safe owners', () => {
  const parsed = query.parsePipelineQuery({ view: 'table', stage: 'won', tag: 'Hot lead', owner: 'unassigned', q: '  tacoma ' })
  assert.deepEqual(parsed.filters, { stage: 'won', tag: 'Hot lead', owner: 'unassigned', q: 'tacoma' })
  assert.equal(parsed.view, 'table')
  const bad = query.parsePipelineQuery({ view: 'x', stage: "won'; DROP", tag: 'nope', owner: "a b'", q: ['a', 'b'] })
  assert.deepEqual(bad.filters, { stage: undefined, tag: undefined, owner: undefined, q: undefined })
  assert.equal(bad.view, 'board')
})

test('the SQL only adds tables and leaves leads.status alone', () => {
  const sql = readFileSync('scripts/lead-pipeline.sql', 'utf8')
  assert.doesNotMatch(sql.replace(/--.*$/gm, ''), /\b(DROP|DELETE|TRUNCATE|UPDATE|ALTER)\b/i)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.lead_pipeline /)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.lead_tags /)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.lead_pipeline_events /)
})

test('writes are transactional, checked against assignment, and audited', () => {
  const lib = readFileSync('lib/lead-pipeline.ts', 'utf8')
  assert.equal((lib.match(/FOR UPDATE/g) || []).length, 1)
  assert.match(lib, /followup_assignments a JOIN public\.staff_members s[\s\S]*s\.status = 'active'/)
  assert.equal((lib.match(/ROLLBACK/g) || []).length, 2)
  assert.equal((lib.match(/INSERT INTO public\.lead_pipeline_events/g) || []).length, 2)
  assert.match(lib, /Say why the lead was lost/)
  // Stage moves also land in the shared activity audit that /admin/activity and agent reports read.
  assert.match(lib, /writeSavedAction\(client, scope\.actor, "quote", String\(id\), patch\.status\)/)
  // Pages are bounded and the total is reported, so a long list is never cut off silently.
  assert.match(lib, /PAGE_SIZE = 100/)
  assert.match(lib, /count\(\*\) OVER\(\) AS total/)
  const ui = readFileSync('components/leads/lead-pipeline.tsx', 'utf8')
  assert.match(ui, /Showing leads/)
  assert.match(ui, /Older →/)
  // The older Quotes editor clears a finer stage when it changes the status.
  assert.match(readFileSync('lib/followup.ts', 'utf8'), /UPDATE public\.lead_pipeline SET substage = NULL/)
  assert.doesNotMatch(lib, /\$\{[^}]*(stage|tag|owner|reason)[^}]*\}[^`]*FROM/i)
})

test('actions pick scope from the page and refuse full-access or non-sales staff on the staff page', () => {
  const actions = readFileSync('app/lead-pipeline-actions.ts', 'utf8')
  assert.match(actions, /staff\.accessLevel !== "all" && staff\.role === "sales_agent"/)
  assert.match(actions, /const PAGES = \["\/admin\/leads", "\/staff\/leads"\]/)
  const admin = readFileSync('app/admin/leads/page.tsx', 'utf8'), staff = readFileSync('app/staff/leads/page.tsx', 'utf8')
  assert.match(admin, /if \(!admin\) redirect\("\/admin\/login"\)/)
  assert.match(staff, /staff\.accessLevel === "all" \|\| staff\.role !== "sales_agent"/)
  assert.match(staff, /owner: undefined/)
})

test('setup, sidebar and staff links reach the new pages', () => {
  assert.match(readFileSync('lib/integration-setup.ts', 'utf8'), /"lead-pipeline": \{[^}]*lead-pipeline\.sql/)
  assert.match(readFileSync('next.config.ts', 'utf8'), /lead-pipeline\.sql/)
  assert.match(readFileSync('components/admin/admin-sidebar.tsx', 'utf8'), /\/admin\/leads/)
})
