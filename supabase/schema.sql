-- Run this in the new Supabase project's SQL editor (Database → SQL Editor).
-- Matches the shape backend/app/services/analyses_repo.py already assumes.
--
-- No login in this app — user_id is a random id issued in a cookie on
-- first visit (backend/app/core/auth.py), not a real account. Supabase
-- here is just the database, not the auth provider, so user_id has no FK
-- to auth.users and there's no RLS — the service-role key is the only
-- credential that ever touches these tables.

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default '00000000-0000-0000-0000-000000000000',
  filename text not null,
  target_column text not null default '',
  problem_type text not null default 'unknown',
  domain text,
  row_count integer not null default 0,
  column_count integer not null default 0,
  quality_score text not null default 'unknown',
  summary text not null default '',
  full_insights jsonb,
  graph jsonb,
  -- Links a what-if rerun (dropped-column variant) to the analysis it
  -- started from, so a thread of reruns groups under one root instead of
  -- appearing as unrelated rows. Null for a root analysis.
  parent_analysis_id uuid references public.analyses(id) on delete set null,
  -- Cumulative columns dropped to reach this row, e.g. a root analysis is
  -- [], a what-if rerun that dropped customer_id then tenure is
  -- ["customer_id", "tenure"]. Restored into the session switcher when
  -- reopening a row mid-thread, so a further drop from there merges
  -- correctly instead of re-running from the untouched original file.
  dropped_columns jsonb,
  -- Full AnalyzeResponse snapshot — lets reopening a session restore the
  -- exact dashboard (model scores, profile, leakage, preview rows) instead
  -- of the partial reconstruction the app used before this column existed.
  full_result jsonb,
  created_at timestamptz not null default now()
);

-- Existing databases created before this column set was added: run these
-- three lines by hand (safe to re-run, all are no-ops if already applied).
alter table public.analyses add column if not exists parent_analysis_id uuid references public.analyses(id) on delete set null;
alter table public.analyses add column if not exists dropped_columns jsonb;
alter table public.analyses add column if not exists full_result jsonb;

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  user_id uuid not null default '00000000-0000-0000-0000-000000000000',
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists analyses_user_id_idx on public.analyses(user_id);
create index if not exists analyses_parent_analysis_id_idx on public.analyses(parent_analysis_id);
create index if not exists chat_messages_analysis_id_idx on public.chat_messages(analysis_id);