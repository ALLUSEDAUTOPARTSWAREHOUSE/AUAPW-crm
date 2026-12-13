-- Reviewed migration only. Requires existing staff_members, followup_assignments,
-- leads, orders and record_activity tables. No existing records are rewritten.
CREATE TABLE IF NOT EXISTS public.staff_ai_suggestions (
  id uuid PRIMARY KEY,
  staff_id text NOT NULL,
  record_type text NOT NULL CHECK(record_type IN ('order','quote')),
  record_id text NOT NULL,
  source_status text NOT NULL,
  summary text NOT NULL,
  suggestion text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','dismissed')),
  created_at timestamptz NOT NULL,
  decided_at timestamptz,
  UNIQUE(record_type, record_id, staff_id, source_status)
);
CREATE INDEX IF NOT EXISTS staff_ai_suggestions_by_staff ON public.staff_ai_suggestions(staff_id, status, created_at DESC);

-- Built-in team chat. Messages are written only by server code, never by a browser.
CREATE TABLE IF NOT EXISTS public.team_chat_messages (
  id text PRIMARY KEY,
  staff_id text NOT NULL,
  author_name text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('daily_report')),
  body text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS team_chat_messages_by_time ON public.team_chat_messages(created_at DESC);
CREATE INDEX IF NOT EXISTS team_chat_messages_by_staff ON public.team_chat_messages(staff_id, created_at DESC);
