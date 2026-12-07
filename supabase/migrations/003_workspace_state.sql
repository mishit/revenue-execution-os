-- Where the app saves your prospects, status changes, campaigns and revenue.
create table if not exists public.workspace_state (
  id text primary key,
  data jsonb not null,
  version bigint not null,
  updated_at timestamptz not null default now()
);

-- Row level security with no policies: only the app's server key can read or write.
alter table public.workspace_state enable row level security;
