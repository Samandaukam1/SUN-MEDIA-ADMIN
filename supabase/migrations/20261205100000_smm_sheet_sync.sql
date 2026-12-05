-- SUN MEDIA — Smm Api → Google Sheets. Additive.
--   * neosmm_sheet_rows: what each order "unit" (a plain order "o:<id>" or a whole plan "p:<id>") last looked like in
--     the sheet. A row is sent again only when its fingerprint changes; a failed send leaves the old fingerprint, so
--     the next worker run retries it.
--   * neosmm_sheet_state: when the sync was switched on. Orders created earlier are not copied (the sheet already holds
--     the owner's hand-written history; nothing is written twice).
--   * Row-level security on, no policies, no grants to anon / authenticated: only the server (worker) touches these.

create table public.neosmm_sheet_rows (
  key text primary key check (key ~ '^[op]:[0-9a-f-]{36}$'),
  fingerprint text not null check (char_length(fingerprint) <= 4000),
  synced_at timestamptz not null default now()
);

create table public.neosmm_sheet_state (
  id boolean primary key default true check (id),
  since timestamptz not null default now(),
  last_ok_at timestamptz,
  last_error text check (char_length(last_error) <= 1000),
  last_error_at timestamptz
);

insert into public.neosmm_sheet_state (id) values (true) on conflict do nothing;

alter table public.neosmm_sheet_rows enable row level security;
alter table public.neosmm_sheet_state enable row level security;
revoke all on public.neosmm_sheet_rows from public, anon, authenticated;
revoke all on public.neosmm_sheet_state from public, anon, authenticated;
grant all on public.neosmm_sheet_rows to service_role;
grant all on public.neosmm_sheet_state to service_role;
