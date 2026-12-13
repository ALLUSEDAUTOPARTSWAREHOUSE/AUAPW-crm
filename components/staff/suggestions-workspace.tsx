'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

type Suggestion = { id: string; recordType: string; recordId: string; summary: string; suggestion: string; createdAt: string }
type ChatMessage = { id: string; author: string; kind: string; body: string; createdAt: string }
type Load<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T; scope: string }

async function read<T>(url: string, pick: (json: Record<string, unknown>) => T): Promise<Load<T>> {
  try {
    const response = await fetch(url, { cache: 'no-store' })
    const json = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok) return { state: 'error', message: typeof json.error === 'string' ? json.error : 'This could not be loaded. Nothing was changed.' }
    return { state: 'ready', data: pick(json), scope: typeof json.scope === 'string' ? json.scope : '' }
  } catch { return { state: 'error', message: 'This could not be loaded. Check your connection and try again.' } }
}

const when = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString() }

export function SuggestionsWorkspace({ staffName, accessLevel }: { staffName: string; accessLevel: 'limited' | 'all' }) {
  const [suggestions, setSuggestions] = useState<Load<Suggestion[]>>({ state: 'loading' })
  const [chat, setChat] = useState<Load<ChatMessage[]>>({ state: 'loading' })
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  const loadSuggestions = useCallback(async () => setSuggestions(await read('/api/staff/suggestions', json => (json.suggestions as Suggestion[]) ?? [])), [])
  const loadChat = useCallback(async () => setChat(await read('/api/staff/team-chat', json => (json.messages as ChatMessage[]) ?? [])), [])
  useEffect(() => { void loadSuggestions(); void loadChat() }, [loadSuggestions, loadChat])

  async function decide(id: string, decision: 'accepted' | 'dismissed') {
    setBusy(id); setNotice('')
    try {
      const response = await fetch('/api/staff/suggestions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, decision }) })
      const json = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) { setNotice(json.error || 'Your decision was not saved.'); return }
      setNotice(decision === 'accepted' ? 'Suggestion accepted. Nothing else was changed; carry out the step yourself.' : 'Suggestion dismissed.')
      setSuggestions(current => current.state === 'ready' ? { ...current, data: current.data.filter(item => item.id !== id) } : current)
    } catch { setNotice('Your decision was not saved. Check your connection and try again.') }
    finally { setBusy(null) }
  }

  return <main className="mx-auto grid max-w-5xl gap-6 px-5 py-8 sm:px-8">
    <header>
      <h1 className="text-2xl font-semibold">AI suggestions and team chat</h1>
      <p className="text-sm text-muted-foreground">Signed in as {staffName}. {accessLevel === 'all' ? 'All-access account.' : 'Limited account: you see only your own assigned work.'}</p>
    </header>

    <Card>
      <CardHeader>
        <CardTitle>Suggested next steps</CardTitle>
        <CardDescription>For new leads and orders assigned to you. These are advice only: accepting or dismissing records your choice and changes no order, quote or message.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p role="status" aria-live="polite" className="text-sm">{notice}</p>
        {suggestions.state === 'loading' ? <p className="text-sm text-muted-foreground">Loading your suggestions…</p> : null}
        {suggestions.state === 'error' ? <p role="alert" className="text-sm text-destructive">{suggestions.message} <button type="button" className="underline" onClick={() => { setSuggestions({ state: 'loading' }); void loadSuggestions() }}>Try again</button></p> : null}
        {suggestions.state === 'ready' && suggestions.data.length === 0 ? <p className="text-sm text-muted-foreground">No pending suggestions. New assigned leads and orders will appear here.</p> : null}
        {suggestions.state === 'ready' ? suggestions.data.map(item => <article key={item.id} className="rounded-lg border p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{item.recordType === 'quote' ? 'Lead' : 'Order'} {item.recordId} · {when(item.createdAt)}</p>
          <p className="mt-1 font-medium">{item.summary}</p>
          <p className="mt-1 text-sm">Suggested: {item.suggestion}</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" disabled={busy === item.id} onClick={() => decide(item.id, 'accepted')}>Accept</Button>
            <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => decide(item.id, 'dismissed')}>Dismiss</Button>
          </div>
        </article>) : null}
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Team chat: shift reports</CardTitle>
        <CardDescription>{chat.state === 'ready' && chat.scope ? chat.scope : 'Your report is posted here automatically when you sign out.'}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {chat.state === 'loading' ? <p className="text-sm text-muted-foreground">Loading team chat…</p> : null}
        {chat.state === 'error' ? <p role="alert" className="text-sm text-destructive">{chat.message} <button type="button" className="underline" onClick={() => { setChat({ state: 'loading' }); void loadChat() }}>Try again</button></p> : null}
        {chat.state === 'ready' && chat.data.length === 0 ? <p className="text-sm text-muted-foreground">No shift reports yet.</p> : null}
        {chat.state === 'ready' ? chat.data.map(message => <article key={message.id} className="rounded-lg border p-4">
          <p className="text-xs text-muted-foreground">{message.author} · {when(message.createdAt)}</p>
          <pre className="mt-1 whitespace-pre-wrap font-sans text-sm">{message.body}</pre>
        </article>) : null}
      </CardContent>
    </Card>
  </main>
}
