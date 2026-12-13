const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const test = require('node:test')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const ts = require('typescript')

function compile(path, modules) {
  const module = { exports: {} }
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { fileName: path, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
  new Function('require', 'module', 'exports', code)(name => { if (!(name in modules)) throw Error(`Unexpected import ${name}`); return modules[name] }, module, module.exports)
  return module.exports
}
const box = tag => ({ children, ...props }) => React.createElement(tag, props, children)
const ui = {
  '@/components/ui/button': { Button: ({ children, size, variant, ...props }) => React.createElement('button', props, children) },
  '@/components/ui/card': { Card: box('section'), CardHeader: box('header'), CardTitle: box('h2'), CardDescription: box('p'), CardContent: box('div') },
  react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
}

test('suggestions screen renders both sections in a loading state and states the limited scope', () => {
  const { SuggestionsWorkspace } = compile('components/staff/suggestions-workspace.tsx', ui)
  const html = renderToStaticMarkup(React.createElement(SuggestionsWorkspace, { staffName: 'Alice', accessLevel: 'limited' }))
  assert.match(html, /Suggested next steps/)
  assert.match(html, /Team chat: shift reports/)
  assert.match(html, /Loading your suggestions/)
  assert.match(html, /Limited account: you see only your own assigned work/)
  const all = renderToStaticMarkup(React.createElement(SuggestionsWorkspace, { staffName: 'Owner', accessLevel: 'all' }))
  assert.match(all, /All-access account/)
})

test('screen calls only the staff endpoints and sends decisions the server schema accepts', () => {
  const source = readFileSync('components/staff/suggestions-workspace.tsx', 'utf8')
  assert.deepEqual([...new Set(source.match(/\/api\/[a-z/-]+/g))].sort(), ['/api/staff/suggestions', '/api/staff/team-chat'])
  assert.match(source, /decide\(item\.id, 'accepted'\)/)
  assert.match(source, /decide\(item\.id, 'dismissed'\)/)
  assert.match(source, /method: 'POST'/)
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/, 'report text must render as plain text')
})

test('page requires a staff session and passes only server-verified identity to the screen', async () => {
  let redirected = null
  const seen = []
  const redirect = path => { redirected = path; throw new Error('redirect') }
  const page = compile('app/staff/assistant/page.tsx', {
    'react/jsx-runtime': require('react/jsx-runtime'), 'next/navigation': { redirect },
    '@/lib/staff-auth': { getStaffSession: async () => null },
    '@/components/staff/suggestions-workspace': { SuggestionsWorkspace: props => { seen.push(props); return null } },
  })
  await assert.rejects(page.default(), /redirect/)
  assert.equal(redirected, '/staff/login')
  const signedIn = compile('app/staff/assistant/page.tsx', {
    'react/jsx-runtime': require('react/jsx-runtime'), 'next/navigation': { redirect },
    '@/lib/staff-auth': { getStaffSession: async () => ({ name: 'Alice', accessLevel: 'limited', email: 'a@x.test', secret: 'hidden' }) },
    '@/components/staff/suggestions-workspace': { SuggestionsWorkspace: () => null },
  })
  const element = await signedIn.default()
  assert.deepEqual(element.props, { staffName: 'Alice', accessLevel: 'limited' })
})
