-- Run this in the new Supabase project's SQL editor (Database → SQL Editor).
-- Matches the shape backend/app/services/analyses_repo.py already assumes.

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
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
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists analyses_user_id_idx on public.analyses(user_id);
create index if not exists chat_messages_analysis_id_idx on public.chat_messages(analysis_id);

alter table public.analyses enable row level security;
alter table public.chat_messages enable row level security;

-- Backend writes/reads use the service-role key (bypasses RLS) but always
-- filters by user_id in every query as belt-and-suspenders. These policies
-- are the real security boundary if that ever lapses, or if the anon key
-- is ever used to query these tables directly from the client.
create policy "Users manage their own analyses"
  on public.analyses for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage their own chat messages"
  on public.chat_messages for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
