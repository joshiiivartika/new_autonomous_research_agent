/*
# Create research sessions table (single-tenant, no auth)

1. New Tables
- `research_sessions`
  - `id` (uuid, primary key)
  - `query` (text, the user's research topic/query)
  - `status` (text: pending|searching|analyzing|complete|error)
  - `sources` (jsonb, array of source objects with title/url/snippet)
  - `summary` (jsonb, structured summary: key_points, findings, references, insights)
  - `raw_results` (jsonb, raw search results before dedup/analysis)
  - `error` (text, nullable, error message if status=error)
  - `created_at` (timestamptz, default now())
  - `updated_at` (timestamptz, default now())
2. Security
- Enable RLS on `research_sessions`.
- Single-tenant no-auth app: allow anon + authenticated full CRUD (data is intentionally shared/public).
*/

CREATE TABLE IF NOT EXISTS research_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE research_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_research" ON research_sessions;
CREATE POLICY "anon_select_research" ON research_sessions FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_research" ON research_sessions;
CREATE POLICY "anon_insert_research" ON research_sessions FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_research" ON research_sessions;
CREATE POLICY "anon_update_research" ON research_sessions FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_research" ON research_sessions;
CREATE POLICY "anon_delete_research" ON research_sessions FOR DELETE
  TO anon, authenticated USING (true);

-- Index for ordering by most recent
CREATE INDEX IF NOT EXISTS idx_research_sessions_created_at ON research_sessions (created_at DESC);
