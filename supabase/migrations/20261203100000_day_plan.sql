-- SUN MEDIA — Kun rejasi va kunlik story nazorati. Additive.
--
--   * day_plan_items: kunning oddiy rejasi — soat, nima (syomka / montaj / post / uchrashuv / boshqa), qaysi mijoz,
--     izoh va kim. Bajarilganda belgilanadi. Murakkab vazifa jarayonidan (tasks/shootings) mustaqil.
--   * story_checks: har mijoz uchun har kuni story qo'yildimi. Qator bor = qo'yildi, yo'q = qo'yilmadi.
--
-- Ko'rish — barcha faol xodimlar. Rejani yozish — tasks.manage. Story belgisini istalgan xodim qo'ya oladi.

create table public.day_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  start_time time,
  kind text not null default 'syomka' check (kind in ('syomka', 'montaj', 'post', 'uchrashuv', 'boshqa')),
  client_id uuid references public.clients (id) on delete restrict,
  note text check (char_length(note) <= 300),
  assignee_id uuid references public.profiles (id) on delete set null,
  done_at timestamptz,
  done_by uuid references public.profiles (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index day_plan_items_date_idx on public.day_plan_items (plan_date, start_time);
create index day_plan_items_client_idx on public.day_plan_items (client_id);

create trigger day_plan_items_updated_at before update on public.day_plan_items
  for each row execute function private.set_updated_at();
create trigger audit_day_plan_items after insert or update or delete on public.day_plan_items
  for each row execute function private.audit_row();

alter table public.day_plan_items enable row level security;
revoke all on public.day_plan_items from anon, authenticated;
grant select, insert, update, delete on public.day_plan_items to authenticated;

create policy "staff read day plan" on public.day_plan_items for select to authenticated
  using ((select private.is_staff()));
create policy "planners add day plan" on public.day_plan_items for insert to authenticated
  with check ((select private.has_permission('tasks.manage')));
create policy "planners edit day plan" on public.day_plan_items for update to authenticated
  using ((select private.has_permission('tasks.manage')))
  with check ((select private.has_permission('tasks.manage')));
create policy "planners remove day plan" on public.day_plan_items for delete to authenticated
  using ((select private.has_permission('tasks.manage')));

create table public.story_checks (
  client_id uuid not null references public.clients (id) on delete cascade,
  check_date date not null,
  done_by uuid default auth.uid() references public.profiles (id) on delete set null,
  done_at timestamptz not null default now(),
  primary key (client_id, check_date)
);

create index story_checks_date_idx on public.story_checks (check_date);

create trigger audit_story_checks after insert or update or delete on public.story_checks
  for each row execute function private.audit_row('client_id', 'check_date');

alter table public.story_checks enable row level security;
revoke all on public.story_checks from anon, authenticated;
grant select, insert, delete on public.story_checks to authenticated;

create policy "staff read story checks" on public.story_checks for select to authenticated
  using ((select private.is_staff()));
create policy "staff mark story" on public.story_checks for insert to authenticated
  with check ((select private.is_staff()) and check_date <= (now() at time zone 'Asia/Tashkent')::date);
create policy "staff unmark story" on public.story_checks for delete to authenticated
  using ((select private.is_staff()));
