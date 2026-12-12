const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const ts = require('typescript')
const zod = require('zod')
const { DatabaseSync } = require('node:sqlite')

const NOW = new Date('2026-12-12T20:00:00.000Z')
const EXP = Math.floor(NOW.getTime() / 1000) + 3600 // signed in 7 hours ago (8h session)

function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE staff_members(id TEXT,email TEXT,role TEXT,status TEXT);
    CREATE TABLE followup_assignments(record_type TEXT,record_id TEXT,staff_id TEXT);
    CREATE TABLE orders(id TEXT PRIMARY KEY,ordernumber TEXT,status TEXT,customer_name TEXT,customer_email TEXT,updatedat TEXT);
    CREATE TABLE leads(id INTEGER PRIMARY KEY,full_name TEXT,phone TEXT,email TEXT,part_type TEXT,make TEXT,model TEXT,year TEXT,product_name TEXT,status TEXT,updated_at TEXT);
    CREATE TABLE record_activity(id TEXT,actor_id TEXT,record_type TEXT,record_id TEXT,action TEXT,outcome TEXT,note TEXT,created_at TEXT);
    CREATE TABLE staff_ai_suggestions(id TEXT PRIMARY KEY,staff_id TEXT NOT NULL,record_type TEXT NOT NULL,record_id TEXT NOT NULL,source_status TEXT NOT NULL,summary TEXT NOT NULL,suggestion TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT NOT NULL,decided_at TEXT,UNIQUE(record_type,record_id,staff_id,source_status));
    CREATE TABLE team_chat_messages(id TEXT PRIMARY KEY,staff_id TEXT NOT NULL,author_name TEXT NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
    INSERT INTO staff_members VALUES('alice','alice@example.test','sales_agent','active'),('bob','bob@example.test','support_team','active'),('carol','carol@example.test','sales_agent','active');
    INSERT INTO leads VALUES(1,'Alice Lead','5551110000','alice-customer@example.test','Engine','Ford','F150','2018','Engine assembly','new','2026-12-12'),
      (2,'Bob Lead','5552220000','bob-customer@example.test','Transmission','BMW','X5','2020','Gearbox','new','2026-12-12'),
      (3,'Closed Lead','5553330000','c@example.test','Engine','Audi','A4','2015','Engine','won','2026-12-12');
    INSERT INTO orders VALUES('o1','AU-1','paid','Alice Customer','x@example.test','2026-12-12'),('o2','AU-2','paid','Bob Customer','y@example.test','2026-12-12'),('o3','AU-3','delivered','Done','z@example.test','2026-12-12');
    INSERT INTO followup_assignments VALUES('quote','1','alice'),('quote','2','bob'),('quote','3','alice'),('order','o1','alice'),('order','o2','bob'),('order','o3','alice');
    INSERT INTO record_activity VALUES('a1','alice','quote','1','called customer','reached','Left quote details','2026-12-12T15:00:00.000Z'),
      ('a2','alice','order','o1','sent tracking',NULL,'','2026-12-12T16:00:00.000Z'),
      ('a3','bob','quote','2','emailed customer',NULL,'','2026-12-12T16:00:00.000Z'),
      ('a4','alice','quote','1','old action',NULL,'','2026-12-11T01:00:00.000Z');`)
  const pool = { query: async (sql, args) => {
    const binds = []
    const sqlite = sql.replace(/public\./g, '').replace(/r\.id::text/g, 'CAST(r.id AS TEXT)').replace(/::(?:text|int|timestamptz)/g, '')
      .replace(/\$(\d+)/g, (_, n) => { binds.push(args[Number(n) - 1]); return '?' })
    const stmt = db.prepare(sqlite)
    return /^\s*(SELECT|WITH)\b/i.test(sqlite) || /RETURNING/i.test(sqlite) ? { rows: stmt.all(...binds) } : (stmt.run(...binds), { rows: [] })
  } }
  let staff = { id: 'alice', email: 'alice@example.test', name: 'Alice', role: 'sales_agent', accessLevel: 'limited', exp: EXP }
  const module = { exports: {} }
  const dependencies = { 'server-only': {}, 'node:crypto': { randomUUID }, zod, '@/lib/db': { pool }, '@/lib/staff-auth': { getStaffSession: async () => staff }, '@/lib/staff-access': { STAFF_ROLES: ['sales_agent', 'support_team', 'buying_team', 'finance_team', 'developer_team'] } }
  const { outputText } = ts.transpileModule(fs.readFileSync('lib/staff-ai-workflow.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  new Function('require', 'module', 'exports', outputText)(name => dependencies[name], module, module.exports)
  const make = () => module.exports.createStaffAiWorkflow({ database: pool, session: async () => staff, now: () => NOW })
  return { db, make, as: value => { staff = { ...staff, ...value } }, Error: module.exports.StaffWorkflowError }
}

test('suggestions cover only your assigned records in actionable statuses and never include contact details', async () => {
  const f = fixture(), wf = f.make()
  assert.deepEqual(await wf.syncMySuggestions(), { created: 2 })
  const { suggestions } = await wf.listMySuggestions()
  assert.deepEqual(suggestions.map(row => row.recordId).sort(), ['1', 'o1'])
  const json = JSON.stringify(suggestions)
  assert.doesNotMatch(json, /Bob|BMW|AU-2|bob-customer|5551110000|alice-customer|Closed Lead|Audi|AU-3/)
  assert.deepEqual(await wf.syncMySuggestions(), { created: 0 }, 'a second sync must not duplicate')
  f.db.close()
})

test('another staff member cannot read or decide your suggestions', async () => {
  const f = fixture(), wf = f.make()
  await wf.syncMySuggestions()
  const mine = (await wf.listMySuggestions()).suggestions[0]
  f.as({ id: 'carol', email: 'carol@example.test', name: 'Carol' })
  assert.deepEqual((await f.make().listMySuggestions()).suggestions, [])
  await assert.rejects(f.make().decideSuggestion({ id: mine.id, decision: 'accepted' }), error => error.status === 404)
  f.as({ id: 'alice', email: 'alice@example.test', name: 'Alice' })
  assert.equal((await wf.listMySuggestions()).suggestions.length, 2, 'the attempt must not change your suggestion')
  f.db.close()
})

test('accepting or dismissing records the decision once and changes no business record', async () => {
  const f = fixture(), wf = f.make()
  await wf.syncMySuggestions()
  const [first, second] = (await wf.listMySuggestions()).suggestions
  const before = JSON.stringify([f.db.prepare('SELECT * FROM leads').all(), f.db.prepare('SELECT * FROM orders').all()])
  assert.equal((await wf.decideSuggestion({ id: first.id, decision: 'accepted' })).decision, 'accepted')
  assert.equal((await wf.decideSuggestion({ id: second.id, decision: 'dismissed' })).decision, 'dismissed')
  await assert.rejects(wf.decideSuggestion({ id: first.id, decision: 'dismissed' }), error => error.status === 404)
  assert.equal(before, JSON.stringify([f.db.prepare('SELECT * FROM leads').all(), f.db.prepare('SELECT * FROM orders').all()]))
  assert.deepEqual((await wf.listMySuggestions()).suggestions, [])
  await assert.rejects(wf.decideSuggestion({ id: 'not-a-uuid', decision: 'accepted' }), error => error.status === 400)
  await assert.rejects(wf.decideSuggestion({ id: first.id, decision: 'accepted', extra: 1 }), error => error.status === 400)
  f.db.close()
})

test('missing, expired or unsupported sessions are refused before any query', async () => {
  const f = fixture()
  f.as({ exp: Math.floor(NOW.getTime() / 1000) - 1 })
  for (const call of ['syncMySuggestions', 'listMySuggestions', 'postShiftReport', 'readTeamChat']) await assert.rejects(f.make()[call](), error => error.status === 401)
  f.as({ exp: EXP, role: 'hacker' })
  await assert.rejects(f.make().listMySuggestions(), error => error.status === 403)
  f.db.close()
})

test('shift report counts only this sign-in window and this person, and repeating it posts one message', async () => {
  const f = fixture(), wf = f.make()
  await wf.syncMySuggestions()
  const [first] = (await wf.listMySuggestions()).suggestions
  await wf.decideSuggestion({ id: first.id, decision: 'accepted' })
  await wf.postShiftReport(); await wf.postShiftReport()
  const rows = f.db.prepare('SELECT * FROM team_chat_messages').all()
  assert.equal(rows.length, 1)
  assert.match(rows[0].body, /Records worked: 2\. Actions logged: 2\./)
  assert.match(rows[0].body, /accepted: 1, dismissed: 0, still pending: 1/)
  assert.doesNotMatch(rows[0].body, /old action|emailed customer|Bob/)
  f.db.close()
})

test('team chat: limited accounts read only their own reports, all-access accounts read everyone’s', async () => {
  const f = fixture()
  await f.make().postShiftReport()
  f.as({ id: 'bob', email: 'bob@example.test', name: 'Bob', role: 'support_team' })
  await f.make().postShiftReport()
  const bobLimited = await f.make().readTeamChat()
  assert.deepEqual(bobLimited.messages.map(m => m.author), ['Bob'])
  assert.match(bobLimited.scope, /limited/)
  f.as({ accessLevel: 'all' })
  const bobAll = await f.make().readTeamChat()
  assert.deepEqual(bobAll.messages.map(m => m.author).sort(), ['Alice', 'Bob'])
  f.as({ id: 'carol', email: 'carol@example.test', name: 'Carol', role: 'sales_agent', accessLevel: 'limited' })
  assert.deepEqual((await f.make().readTeamChat()).messages, [])
  f.db.close()
})
