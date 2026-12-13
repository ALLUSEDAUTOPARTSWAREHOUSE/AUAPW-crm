-- Lead pipeline: finer stages, tags and a lost reason. Additive only.
-- public.leads.status keeps its five existing values (new, contacted, quoted, won, lost),
-- so reports, analytics and routing keep working. These tables only add detail on top.
CREATE TABLE IF NOT EXISTS public.lead_pipeline (
  lead_id TEXT PRIMARY KEY,
  substage TEXT CHECK (substage IN ('quote_sent','negotiating','payment_pending')),
  lost_reason TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.lead_tags (
  lead_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  added_by TEXT,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (lead_id, tag)
);
CREATE INDEX IF NOT EXISTS lead_tags_tag_idx ON public.lead_tags (tag);
CREATE TABLE IF NOT EXISTS public.lead_pipeline_events (
  id BIGSERIAL PRIMARY KEY,
  lead_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_pipeline_events_lead_idx ON public.lead_pipeline_events (lead_id, created_at DESC);
