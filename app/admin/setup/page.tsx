import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { readSetupStatus, SETUP_STEPS, isSetupStep } from "@/lib/integration-setup"
import { runSetup } from "@/app/admin/setup/actions"

export const dynamic = "force-dynamic"
export const metadata = { title: "Setup | AUAPW Admin", robots: { index: false } }

/** Admin-only page. `searchParams` carries the last run result; renders table status, env settings and webhook steps. */
export default async function AdminSetupPage({ searchParams }: { searchParams: Promise<{ result?: string | string[]; step?: string | string[] }> }) {
  if (!(await getAdminSession())) redirect("/admin/login")
  const { result, step } = await searchParams
  const stepId = typeof step === "string" && isSetupStep(step) ? step : null
  const status = await readSetupStatus().catch(() => null)
  const banner = result === "done" && stepId ? { ok: true, text: `${SETUP_STEPS[stepId].label} is set up.` }
    : result === "failed" ? { ok: false, text: "That setup step failed and nothing was changed. The database user may not be allowed to create tables." }
    : null

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-5 py-8">
      <header>
        <h1 className="text-2xl font-semibold">Setup</h1>
        <p className="mt-1 text-sm text-muted-foreground">Turn on calls, texts, email and the approval step. Each button only adds missing tables; it never changes or deletes existing records.</p>
      </header>
      {banner ? <p role="status" className={`rounded-lg border px-4 py-3 text-sm ${banner.ok ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-900"}`}>{banner.text}</p> : null}
      {!status ? <p className="rounded-lg border border-border px-4 py-3 text-sm">The database could not be reached, so setup status is unavailable.</p> : <>
        <section aria-label="Database setup" className="space-y-3">
          <h2 className="text-lg font-semibold">1. Database tables</h2>
          {status.steps.map(item => (
            <form key={item.id} action={runSetup} className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
              <input type="hidden" name="step" value={item.id} />
              <div><p className="font-medium">{item.label}</p><p className="text-sm text-muted-foreground">{item.ready ? "Tables found. Running again only adds anything missing, such as newer columns." : `Missing: ${item.missing.join(", ")}`}</p></div>
              <button type="submit" className={`rounded-lg px-4 py-2 text-sm font-semibold ${item.ready ? "border border-border" : "bg-primary text-primary-foreground"}`}>{item.ready ? "Run again to apply updates" : "Set up now"}</button>
            </form>
          ))}
        </section>
        <section aria-label="Environment settings" className="space-y-3">
          <h2 className="text-lg font-semibold">2. Host settings</h2>
          <p className="text-sm text-muted-foreground">Add the missing ones in your hosting project settings, then redeploy. Only whether each is set is shown here, never its value.</p>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {status.envs.map(item => (
              <li key={item.name} className="flex items-start justify-between gap-4 p-3 text-sm">
                <div><code className="font-mono text-xs">{item.name}</code><p className="text-muted-foreground">{item.purpose}</p></div>
                <span className={item.set ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{item.set ? "Set" : "Missing"}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="JustCall webhook" className="space-y-2">
          <h2 className="text-lg font-semibold">3. JustCall webhook</h2>
          <p className="text-sm text-muted-foreground">In JustCall, open Webhook Settings and register <code className="font-mono text-xs">https://www.auapw.com/api/webhooks/justcall</code>, then place a test call and send a test text.</p>
        </section>
      </>}
    </main>
  )
}
