import Link from "next/link"
import type { PipelineLead } from "@/lib/lead-pipeline"
import { STAGE_LABELS } from "@/lib/lead-pipeline-policy"
import type { TimelineItem } from "@/lib/lead-timeline-policy"

const ICON = { call: "Call", sms: "Text", email: "Email" } as const
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16).replace("T", " ") + " UTC" }

/** One lead: details, tags, owner and the full conversation (calls, texts, emails), newest first. */
export function LeadPage({ lead, number, timeline, back }: { lead: PipelineLead; number?: string; timeline: TimelineItem[]; back: string }) {
  return <main className="mx-auto max-w-4xl space-y-6 px-5 py-8">
    <Link href={back} className="text-sm font-semibold text-primary hover:underline">← All leads</Link>
    <header>
      <p className="text-sm text-muted-foreground">{number ?? `L-${lead.id}`}</p>
      <h1 className="mt-1 text-3xl font-bold">{lead.name || "Unnamed lead"}</h1>
      <p className="mt-1 text-muted-foreground">{[lead.part, lead.vehicle].filter(Boolean).join(" · ") || "No details"}</p>
    </header>
    <section aria-label="Details" className="grid gap-3 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
      <p><span className="text-muted-foreground">Stage: </span><strong>{STAGE_LABELS[lead.stage]}</strong>{lead.stage === "lost" && lead.lostReason ? ` · ${lead.lostReason}` : ""}</p>
      <p><span className="text-muted-foreground">Quote: </span><strong>{lead.amount == null ? "not set" : `$${lead.amount.toLocaleString("en-US")}`}</strong></p>
      <p><span className="text-muted-foreground">Phone: </span>{lead.phone || "none"}</p>
      <p><span className="text-muted-foreground">Email: </span>{lead.email || "none"}</p>
      <p><span className="text-muted-foreground">Owner: </span>{lead.ownerName ?? "Unassigned"}</p>
      <p><span className="text-muted-foreground">Tags: </span>{lead.tags.length ? lead.tags.join(", ") : "none"}</p>
    </section>
    <section aria-label="Conversation" className="rounded-xl border border-border p-4">
      <h2 className="font-semibold">Conversation</h2>
      {timeline.length ? <ol className="mt-3 space-y-3 text-sm">
        {timeline.map((item, index) => <li key={index} className={`rounded-lg border border-border p-3 ${item.incoming ? "bg-muted/40" : ""}`}>
          <p className="flex flex-wrap items-center justify-between gap-2"><span><strong>{ICON[item.kind]}</strong> · {item.title}</span><span className="text-xs text-muted-foreground">{when(item.at)}{item.who ? ` · ${item.who}` : ""}</span></p>
          {item.detail ? <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{item.detail}</p> : null}
        </li>)}
      </ol> : <p className="mt-2 text-sm text-muted-foreground">No calls, texts or emails recorded for this customer yet. They appear here once JustCall and email are set up and the customer's phone or email matches.</p>}
    </section>
  </main>
}
