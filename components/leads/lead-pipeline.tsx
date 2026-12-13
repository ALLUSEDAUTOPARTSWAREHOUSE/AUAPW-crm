import Link from "next/link"
import { makeOrderFromLead } from "@/app/lead-order-actions"
import { changeLeadStage, changeLeadTag } from "@/app/lead-pipeline-actions"
import type { PipelineLead } from "@/lib/lead-pipeline"
import { STAGES, STAGE_LABELS, TAGS, waitWarning, hoursSince, type LeadStage } from "@/lib/lead-pipeline-policy"

export type PipelineView = "board" | "table"
type Props = {
  page: "/admin/leads" | "/staff/leads"
  view: PipelineView
  leads: PipelineLead[]
  /** Leads matching the filters across all pages; `leads` is only the current page. */
  total: number
  pageNumber: number
  pageSize: number
  owners?: { id: string; name: string }[]
  filters: { stage?: string; tag?: string; owner?: string; q?: string }
  error?: string
  /** Lead number per lead id (AUA-YYMMDD-XXXXXX); empty until the lead numbers step has run. */
  numbers?: Record<number, string>
  /** Server time in ms, so every card measures waiting time from the same moment. */
  now: number
}

const money = (amount: number | null) => amount == null ? "No quote yet" : `$${amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
const age = (iso: string, now: number) => { const h = hoursSince(iso, now); return h === null ? "" : h < 1 ? "just now" : h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago` }

function StageForm({ lead, page, view }: { lead: PipelineLead; page: Props["page"]; view: PipelineView }) {
  return (
    <form action={changeLeadStage} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={lead.id} /><input type="hidden" name="page" value={page} /><input type="hidden" name="view" value={view} />
      <select name="stage" defaultValue={lead.stage} aria-label={`Stage for ${lead.name}`} className="rounded-md border border-border bg-background px-2 py-1 text-xs">
        {STAGES.map(stage => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}
      </select>
      <input name="reason" maxLength={200} placeholder="Lost reason (needed for Lost)" aria-label={`Lost reason for ${lead.name}`} defaultValue={lead.lostReason ?? ""} className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-xs" />
      <button className="rounded-md border border-border px-2 py-1 text-xs font-semibold hover:bg-muted">Move</button>
    </form>
  )
}

function TagForm({ lead, page, view }: { lead: PipelineLead; page: Props["page"]; view: PipelineView }) {
  const free = TAGS.filter(tag => !lead.tags.includes(tag))
  return (
    <div className="space-y-1.5">
      {lead.tags.length ? <ul className="flex flex-wrap gap-1">
        {lead.tags.map(tag => (
          <li key={tag}>
            <form action={changeLeadTag}>
              <input type="hidden" name="id" value={lead.id} /><input type="hidden" name="page" value={page} /><input type="hidden" name="view" value={view} />
              <input type="hidden" name="tag" value={tag} /><input type="hidden" name="on" value="0" />
              <button title="Remove tag" className="rounded-full bg-muted px-2 py-0.5 text-[11px] hover:bg-destructive/10">{tag} ×</button>
            </form>
          </li>
        ))}
      </ul> : null}
      {free.length ? <form action={changeLeadTag} className="flex gap-1.5">
        <input type="hidden" name="id" value={lead.id} /><input type="hidden" name="page" value={page} /><input type="hidden" name="view" value={view} /><input type="hidden" name="on" value="1" />
        <select name="tag" aria-label={`Add tag to ${lead.name}`} className="rounded-md border border-border bg-background px-2 py-1 text-xs">{free.map(tag => <option key={tag}>{tag}</option>)}</select>
        <button className="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted">Add tag</button>
      </form> : null}
    </div>
  )
}

function LeadCard({ lead, page, view, now, number }: { lead: PipelineLead; page: Props["page"]; view: PipelineView; now: number; number?: string }) {
  const warning = waitWarning(lead.stage, lead.updatedAt, Boolean(lead.ownerId), now)
  return (
    <article className="space-y-2 rounded-lg border border-border bg-card p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div><p className="font-semibold">{lead.name || "Unnamed lead"}</p><p className="text-xs text-muted-foreground">{number ?? `L-${lead.id}`} · {age(lead.updatedAt, now)}</p></div>
        <p className="text-xs font-semibold">{money(lead.amount)}</p>
      </div>
      <p className="text-xs">{[lead.part, lead.vehicle].filter(Boolean).join(" · ") || "No details"}</p>
      <p className="text-xs text-muted-foreground">{lead.ownerName ? `Owner: ${lead.ownerName}` : "Unassigned"}{lead.phone ? ` · ${lead.phone}` : ""}</p>
      {warning ? <p role="note" className="rounded-md bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">{warning}</p> : null}
      {lead.stage === "lost" && lead.lostReason ? <p className="text-xs text-muted-foreground">Lost: {lead.lostReason}</p> : null}
      <TagForm lead={lead} page={page} view={view} />
      <StageForm lead={lead} page={page} view={view} />
      <Link href={`${page}/${lead.id}`} className="block text-xs font-semibold text-primary hover:underline">Open lead page: details, calls, texts and emails</Link>
      {page === "/admin/leads" ? <Link href={`/admin/quotes?recordId=${lead.id}`} className="text-xs font-semibold text-primary hover:underline">Edit quote</Link> : null}
      <a href="https://www.car-part.com/" target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold text-primary hover:underline">Search yards on car-part.com (opens the site)</a>
      {page === "/admin/leads" && number && lead.amount && lead.stage !== "lost" ? <form action={makeOrderFromLead}>
        <input type="hidden" name="id" value={lead.id} /><input type="hidden" name="view" value={view} />
        <button className="rounded-md border border-border px-2 py-1 text-xs font-semibold hover:bg-muted">Create order {number} and email invoice</button>
      </form> : null}
    </article>
  )
}

/** Shared by the admin and staff pages. Pure presentation: the caller has already checked the session and scoped `leads`. */
export function LeadPipeline({ page, view, leads, total, pageNumber, pageSize, owners, filters, error, numbers, now }: Props) {
  const grouped = Object.fromEntries(STAGES.map(stage => [stage, [] as PipelineLead[]])) as Record<LeadStage, PipelineLead[]>
  for (const lead of leads) grouped[lead.stage].push(lead)
  const attention = leads.filter(lead => waitWarning(lead.stage, lead.updatedAt, Boolean(lead.ownerId), now))
  const pageLink = (target: number) => {
    const query = new URLSearchParams({ view, page: String(target) })
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value)
    return `${page}?${query}`
  }
  const tab = (target: PipelineView) => `${page}?view=${target}`
  return (
    <main className="mx-auto max-w-[1400px] space-y-6 px-5 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Leads</h1><p className="text-sm text-muted-foreground">{total} leads · {attention.length} on this page need attention</p></div>
        <nav aria-label="View" className="flex gap-2 text-sm">
          <Link href={tab("board")} aria-current={view === "board" ? "page" : undefined} className={`rounded-full border px-4 py-1.5 ${view === "board" ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border"}`}>Board</Link>
          <Link href={tab("table")} aria-current={view === "table" ? "page" : undefined} className={`rounded-full border px-4 py-1.5 ${view === "table" ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border"}`}>Table</Link>
        </nav>
      </header>
      {total > leads.length ? <p role="status" className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">Showing leads {(pageNumber - 1) * pageSize + 1}–{(pageNumber - 1) * pageSize + leads.length} of {total}, newest activity first. Stage counts and warnings cover this page only; use the filters or the page links to see the rest.</p> : null}
      {error ? <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p> : null}
      {attention.length ? <section aria-label="Needs attention" className="rounded-lg border border-amber-300 bg-amber-50 p-4">
        <h2 className="text-sm font-semibold text-amber-900">Needs attention</h2>
        <ul className="mt-2 space-y-1 text-sm text-amber-900">{attention.slice(0, 8).map(lead => <li key={lead.id}>{waitWarning(lead.stage, lead.updatedAt, Boolean(lead.ownerId), now)} · {lead.name} ({lead.part || "part"})</li>)}</ul>
      </section> : null}
      <form method="get" action={page} className="flex flex-wrap items-center gap-2 text-sm">
        <input type="hidden" name="view" value={view} />
        <input name="q" defaultValue={filters.q ?? ""} placeholder="Search name, phone, email, vehicle" aria-label="Search leads" className="w-64 rounded-md border border-border bg-background px-3 py-1.5" />
        <select name="stage" defaultValue={filters.stage ?? ""} aria-label="Stage" className="rounded-md border border-border bg-background px-2 py-1.5"><option value="">All stages</option>{STAGES.map(stage => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}</select>
        <select name="tag" defaultValue={filters.tag ?? ""} aria-label="Tag" className="rounded-md border border-border bg-background px-2 py-1.5"><option value="">All tags</option>{TAGS.map(tag => <option key={tag}>{tag}</option>)}</select>
        {owners ? <select name="owner" defaultValue={filters.owner ?? ""} aria-label="Owner" className="rounded-md border border-border bg-background px-2 py-1.5"><option value="">Anyone</option><option value="unassigned">Unassigned</option>{owners.map(owner => <option key={owner.id} value={owner.id}>{owner.name}</option>)}</select> : null}
        <button className="rounded-md border border-border px-3 py-1.5 font-semibold hover:bg-muted">Filter</button>
      </form>
      {view === "board" ? <div className="grid gap-4 overflow-x-auto pb-2 md:grid-flow-col md:auto-cols-[300px]">
        {STAGES.map(stage => (
          <section key={stage} aria-label={STAGE_LABELS[stage]} className="space-y-3">
            <h2 className="flex items-center justify-between text-sm font-semibold"><span>{STAGE_LABELS[stage]}</span><span className="rounded-full bg-muted px-2 text-xs">{grouped[stage].length}</span></h2>
            {grouped[stage].length ? grouped[stage].map(lead => <LeadCard key={lead.id} lead={lead} page={page} view={view} now={now} number={numbers?.[lead.id]} />) : <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">No leads</p>}
          </section>
        ))}
      </div> : <div className="space-y-3">
        {leads.length ? leads.map(lead => (
          <div key={lead.id} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_160px]">
            <LeadCard lead={lead} page={page} view={view} now={now} number={numbers?.[lead.id]} />
            <p className="self-start rounded-lg border border-border p-3 text-sm font-semibold">{STAGE_LABELS[lead.stage]}</p>
          </div>
        )) : <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No leads match.</p>}
      </div>}
      {total > pageSize ? <nav aria-label="Pages" className="flex items-center justify-between text-sm">
        {pageNumber > 1 ? <Link href={pageLink(pageNumber - 1)} className="font-semibold text-primary hover:underline">← Newer</Link> : <span />}
        {pageNumber * pageSize < total ? <Link href={pageLink(pageNumber + 1)} className="font-semibold text-primary hover:underline">Older →</Link> : <span />}
      </nav> : null}
    </main>
  )
}
