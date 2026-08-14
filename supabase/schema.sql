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
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  user_id uuid not null default '00000000-0000-0000-0000-000000000000',
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists analyses_user_id_idx on public.analyses(user_id);
create index if not exists chat_messages_analysis_id_idx on public.chat_messages(analysis_id);