import { ROLE_COPY, formatCents, monthWindow, type PerformanceRole, type PerformanceSummary } from "@/lib/agent-performance-policy"

const Card = ({ label, value, help }: { label: string; value: string | number; help?: string }) => (
  <div className="rounded-lg border border-border p-4">
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className="text-2xl font-semibold">{value}</p>
    {help ? <p className="mt-1 text-xs text-muted-foreground">{help}</p> : null}
  </div>
)

/** Presentational only: shows one summary. Callers decide whose numbers these are. */
export function PerformanceCards({ role, summary, title = "Your results", now = new Date() }: { role: PerformanceRole; summary: PerformanceSummary; title?: string; now?: Date }) {
  const copy = ROLE_COPY[role], win = monthWindow(now)
  const note = (costed: number, closed: number) => (closed > costed ? `Profit counts ${costed} of ${closed} closed orders that have a recorded buying cost.` : undefined)
  return (
    <section aria-label={title} className="space-y-4 rounded-lg border border-border p-4">
      <h2 className="font-semibold">{title} <span className="font-normal text-muted-foreground">· {copy.team}</span></h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card label={copy.closed.label} value={summary.closedTotal} help={copy.closed.help} />
        <Card label={copy.inProgress.label} value={summary.inProgress} help={copy.inProgress.help} />
        <Card label={copy.pending.label} value={summary.pending} help={copy.pending.help} />
        <Card label={`Closed in ${win.thisName}`} value={summary.closedThisMonth} help={`${summary.closedLastMonth} in ${win.lastName}`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-4">
          <p className="text-sm font-medium">{win.thisName} (this month)</p>
          <p className="mt-1 text-sm text-muted-foreground">Sales {formatCents(summary.salesThisMonthCents)}</p>
          <p className="text-xl font-semibold">Profit {formatCents(summary.profitThisMonthCents)}</p>
          {note(summary.costedThisMonth, summary.closedThisMonth) ? <p className="mt-1 text-xs text-muted-foreground">{note(summary.costedThisMonth, summary.closedThisMonth)}</p> : null}
        </div>
        <div className="rounded-lg border border-border p-4">
          <p className="text-sm font-medium">{win.lastName} (last month)</p>
          <p className="mt-1 text-sm text-muted-foreground">Sales {formatCents(summary.salesLastMonthCents)}</p>
          <p className="text-xl font-semibold">Profit {formatCents(summary.profitLastMonthCents)}</p>
          {note(summary.costedLastMonth, summary.closedLastMonth) ? <p className="mt-1 text-xs text-muted-foreground">{note(summary.costedLastMonth, summary.closedLastMonth)}</p> : null}
        </div>
      </div>
    </section>
  )
}
