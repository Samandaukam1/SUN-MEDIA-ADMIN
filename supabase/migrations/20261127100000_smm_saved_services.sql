-- SUN MEDIA — Smm Api: saqlangan xizmatlar va har xizmat turiga bo'lib yuborish. Additive.
--
--   * neosmm_saved: bir marta berilgan xizmat (xizmat + havola + so'rovnoma javobi / hashtag / izohlar) saqlanadi.
--     "Qayta yuborish" bitta tugma: miqdor va vaqtni tanlab, xuddi shu xizmatni yana rejalashtirish. Ikkala egasi
--     uchun umumiy (buyurtmalar tarixi kabi). Kalit: xizmat + havola + variant (masalan so'rovnomaning javob raqami).
--   * neosmm_plan_parts.params: qismning o'z parametrlari (izoh / username ro'yxati bo'lib yuborilganda har qismga
--     o'z bo'lagi). Bo'sh bo'lsa — rejaning umumiy parametrlari.
--   * Mavjud buyurtmalardan saqlanganlar ro'yxati to'ldiriladi (oxirgi miqdor bilan).

alter table public.neosmm_plan_parts
  add column params jsonb check (params is null or jsonb_typeof(params) = 'object');

create or replace function public.neosmm_create_plan(p_plan jsonb, p_parts jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (p_plan->>'id')::uuid;
begin
  if exists (select 1 from public.neosmm_plans where id = v_id) then
    return 'exists';
  end if;
  insert into public.neosmm_plans (
    id, owner_id, origin, service_id, service_name, service_category, service_type, target, target_key, queue_key, profile_id,
    params, total_quantity, part_count, spacing_seconds, start_at, window_seconds, price, price_unit, currency, estimate,
    can_cancel, can_refill, refill_policy
  ) values (
    v_id, (p_plan->>'owner_id')::uuid, p_plan->>'origin', (p_plan->>'service_id')::bigint, p_plan->>'service_name',
    p_plan->>'service_category', p_plan->>'service_type', p_plan->>'target', p_plan->>'target_key', p_plan->>'queue_key',
    nullif(p_plan->>'profile_id', '')::uuid, coalesce(p_plan->'params', '{}'), (p_plan->>'total_quantity')::integer,
    jsonb_array_length(p_parts), (p_plan->>'spacing_seconds')::integer, (p_plan->>'start_at')::timestamptz,
    (p_plan->>'window_seconds')::integer, p_plan->>'price', (p_plan->>'price_unit')::integer, coalesce(p_plan->>'currency', 'UZS'),
    p_plan->>'estimate', coalesce((p_plan->>'can_cancel')::boolean, false), coalesce((p_plan->>'can_refill')::boolean, false),
    p_plan->'refill_policy'
  );
  insert into public.neosmm_plan_parts (plan_id, part_index, order_id, quantity, billed, estimate, planned_at, due_at, params)
  select v_id, (x->>'part_index')::integer, (x->>'order_id')::uuid, (x->>'quantity')::integer, (x->>'billed')::integer,
         x->>'estimate', (x->>'planned_at')::timestamptz, (x->>'planned_at')::timestamptz,
         case when jsonb_typeof(x->'params') = 'object' then x->'params' end
  from jsonb_array_elements(p_parts) x;
  if (select sum(quantity) from public.neosmm_plan_parts where plan_id = v_id) <> (p_plan->>'total_quantity')::integer then
    raise exception 'parts do not add up to the total';
  end if;
  return 'created';
exception when unique_violation then
  return 'exists';
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Saqlangan xizmatlar
-- ---------------------------------------------------------------------------------------------------------------
create table public.neosmm_saved (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete set null,
  service_id bigint not null check (service_id > 0),
  service_name text not null check (char_length(service_name) <= 500),
  service_category text check (char_length(service_category) <= 200),
  service_type text check (char_length(service_type) <= 80),
  platform text check (char_length(platform) <= 40),
  target text not null check (char_length(target) <= 500),
  target_key text not null check (char_length(target_key) <= 600),
  -- '' — oddiy; 'a:2' — so'rovnomaning 2-javobi; 'h:#teg' — hashtag. Bir xizmat+havolada har variant alohida.
  variant text not null default '' check (char_length(variant) <= 140),
  profile_id uuid references public.neosmm_profiles (id) on delete set null,
  -- { "answer_number": "2" } | { "hashtag": "#teg" } | { "comments": "…" } | { "usernames": "…" }
  extra jsonb not null default '{}' check (jsonb_typeof(extra) = 'object'),
  label text check (char_length(label) <= 80),
  pinned boolean not null default false,
  last_total integer check (last_total > 0),
  last_window_hours numeric(8, 2) check (last_window_hours >= 0),
  last_parts integer check (last_parts > 0),
  use_count integer not null default 1 check (use_count > 0),
  last_used_at timestamptz not null default now(),
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  unique (service_id, target_key, variant)
);
create index neosmm_saved_used_idx on public.neosmm_saved (pinned desc, last_used_at desc) where hidden_at is null;

-- Har berilgan buyurtma / reja shu yerga yoziladi: bor bo'lsa — oxirgi miqdor va vaqt yangilanadi (yashirilgan bo'lsa qaytadi).
create or replace function public.neosmm_save_service(p jsonb)
returns uuid
language sql
security definer
set search_path = ''
as $$
  insert into public.neosmm_saved (owner_id, service_id, service_name, service_category, service_type, platform, target, target_key,
    variant, profile_id, extra, last_total, last_window_hours, last_parts)
  values (nullif(p->>'owner_id', '')::uuid, (p->>'service_id')::bigint, p->>'service_name', p->>'service_category', p->>'service_type',
    p->>'platform', p->>'target', p->>'target_key', coalesce(p->>'variant', ''), nullif(p->>'profile_id', '')::uuid,
    coalesce(p->'extra', '{}'), nullif(p->>'last_total', '')::integer, nullif(p->>'last_window_hours', '')::numeric,
    nullif(p->>'last_parts', '')::integer)
  on conflict (service_id, target_key, variant) do update set
    service_name = excluded.service_name,
    service_category = excluded.service_category,
    service_type = excluded.service_type,
    platform = coalesce(excluded.platform, neosmm_saved.platform),
    target = excluded.target,
    profile_id = coalesce(excluded.profile_id, neosmm_saved.profile_id),
    extra = excluded.extra,
    last_total = coalesce(excluded.last_total, neosmm_saved.last_total),
    last_window_hours = coalesce(excluded.last_window_hours, neosmm_saved.last_window_hours),
    last_parts = coalesce(excluded.last_parts, neosmm_saved.last_parts),
    use_count = neosmm_saved.use_count + 1,
    last_used_at = now(),
    hidden_at = null
  returning id;
$$;

-- Mavjud SMM buyurtmalaridan (rad etilmaganlari): har xizmat+havola+variant uchun oxirgisi.
insert into public.neosmm_saved (owner_id, service_id, service_name, service_category, service_type, platform, target, target_key,
  variant, profile_id, extra, last_total, last_window_hours, last_parts, use_count, last_used_at, created_at)
select distinct on (o.item_id, o.target_key, v.variant)
  o.owner_id, o.item_id, o.item_name, o.item_category, o.item_type,
  case
    when o.target ~* '(instagram\.com|instagr\.am)' then 'Instagram'
    when o.target ~* '(t\.me|telegram\.(me|org))' then 'Telegram'
    when o.target ~* 'tiktok\.com' then 'TikTok'
    when o.target ~* '(youtube\.com|youtu\.be)' then 'YouTube'
    when o.target ~* '(facebook\.com|fb\.(com|watch))' then 'Facebook'
    else null
  end,
  o.target, o.target_key, v.variant, o.profile_id,
  jsonb_strip_nulls(jsonb_build_object('answer_number', o.params->>'answer_number', 'hashtag', o.params->>'hashtag',
    'comments', o.params->>'comments', 'usernames', o.params->>'usernames')),
  coalesce(pl.total_quantity, o.quantity),
  case when pl.id is not null then round(pl.window_seconds / 3600.0, 2) else 0 end,
  coalesce(pl.part_count, 1),
  count(*) over (partition by o.item_id, o.target_key, v.variant),
  o.created_at,
  min(o.created_at) over (partition by o.item_id, o.target_key, v.variant)
from public.neosmm_orders o
cross join lateral (
  select case
    when o.params ? 'answer_number' then 'a:' || (o.params->>'answer_number')
    when o.params ? 'hashtag' then 'h:' || lower(o.params->>'hashtag')
    else ''
  end as variant
) v
left join public.neosmm_plans pl on pl.id = o.plan_id and pl.origin = 'split'
where o.kind = 'smm' and o.target_key is not null and o.state <> 'rejected' and o.quantity is not null and o.quantity > 0
order by o.item_id, o.target_key, v.variant, o.created_at desc
on conflict (service_id, target_key, variant) do nothing;

alter table public.neosmm_saved enable row level security;
revoke all on public.neosmm_saved from public, anon, authenticated;
grant all on public.neosmm_saved to service_role;
revoke all on function public.neosmm_save_service(jsonb) from public, anon, authenticated;
grant execute on function public.neosmm_save_service(jsonb) to service_role;
