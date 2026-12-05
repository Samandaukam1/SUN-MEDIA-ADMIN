import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';

import { smmConfig } from './server';
import { orderRow, planRow, rowFingerprint, type SheetOrder, type SheetRow } from './sheet';

/**
 * Copies Smm Api orders into the owner's Google Sheet (called by the worker every minute). The sheet side is an Apps
 * Script web app (docs/smm-google-sheets.gs) that upserts rows by key and finds the project from the link. Only rows
 * whose content changed are sent; a failed send is retried on the next run. Not configured → does nothing.
 *   SMM_SHEET_WEBHOOK_URL — the web app's /exec URL;  SMM_SHEET_SECRET — the same secret as in the script.
 */

const MAX_ROWS_PER_RUN = 50;
const SCAN_LIMIT = 500;
const ORDER_COLS = 'id, state, item_name, item_category, target, quantity, estimate, charge, status, start_count, remains, created_at, accepted_at, completed_at, plan_id, profile_id';

export function sheetConfig() {
  const url = process.env.SMM_SHEET_WEBHOOK_URL?.trim() ?? '';
  const secret = process.env.SMM_SHEET_SECRET?.trim() ?? '';
  const ok = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url) && secret.length >= 16;
  return ok ? { url, secret } : null;
}

export async function syncSheet(): Promise<{ sent: number; skipped?: string; error?: string }> {
  const cfg = sheetConfig();
  if (!cfg) return { sent: 0, skipped: 'config' };
  const { ownerIds } = smmConfig();
  if (!ownerIds.length) return { sent: 0, skipped: 'owners' };
  const db = createAdminClient();

  const { data: state } = await db.from('neosmm_sheet_state').select('since').eq('id', true).maybeSingle();
  if (!state) return { sent: 0, skipped: 'state' };
  const since = state.since;

  const [{ data: orders }, { data: plans }] = await Promise.all([
    db.from('neosmm_orders').select(ORDER_COLS).in('owner_id', ownerIds).eq('kind', 'smm').gte('created_at', since).order('created_at', { ascending: false }).limit(SCAN_LIMIT),
    db
      .from('neosmm_plans')
      .select('id, service_name, service_category, target, total_quantity, estimate, status, created_at, profile_id')
      .in('owner_id', ownerIds)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(SCAN_LIMIT),
  ]);
  const allOrders = orders ?? [];
  const allPlans = plans ?? [];

  // Plan orders may have been created after their plan: fetch them by plan too (a plan made before `since` is skipped).
  const planIds = allPlans.map((p) => p.id);
  const planOrders = new Map<string, SheetOrder[]>();
  const lastDue = new Map<string, string>();
  if (planIds.length) {
    const [{ data: po }, { data: parts }] = await Promise.all([
      db.from('neosmm_orders').select(ORDER_COLS).in('plan_id', planIds).limit(5000),
      db.from('neosmm_plan_parts').select('plan_id, due_at, state').in('plan_id', planIds).limit(5000),
    ]);
    for (const o of po ?? []) planOrders.set(o.plan_id!, [...(planOrders.get(o.plan_id!) ?? []), o]);
    for (const part of parts ?? []) {
      if (part.state === 'cancelled') continue;
      const cur = lastDue.get(part.plan_id);
      if (!cur || part.due_at > cur) lastDue.set(part.plan_id, part.due_at);
    }
  }

  const profileIds = [...new Set([...allOrders, ...allPlans].map((r) => r.profile_id).filter((v): v is string => !!v))];
  const usernames = new Map<string, string>();
  if (profileIds.length) {
    const { data: profs } = await db.from('neosmm_profiles').select('id, username').in('id', profileIds);
    for (const p of profs ?? []) usernames.set(p.id, p.username);
  }
  const userOf = (id: string | null) => (id ? (usernames.get(id) ?? null) : null);

  const rows: SheetRow[] = [];
  for (const o of allOrders) if (!o.plan_id && o.state === 'accepted') rows.push(orderRow(o, userOf(o.profile_id)));
  for (const p of allPlans) {
    const po = planOrders.get(p.id) ?? [];
    // A plan cancelled before anything was sent never was an order: it does not go to the sheet.
    if (!po.some((o) => o.state === 'accepted') && !['active', 'paused'].includes(p.status)) continue;
    rows.push(planRow({ ...p, last_due_at: lastDue.get(p.id) ?? null }, po, userOf(p.profile_id)));
  }
  if (!rows.length) return { sent: 0 };

  const { data: known } = await db.from('neosmm_sheet_rows').select('key, fingerprint').in('key', rows.map((r) => r.key));
  const prev = new Map((known ?? []).map((k) => [k.key, k.fingerprint]));
  // Oldest first, so new rows land in the sheet in the order the orders were given.
  const changed = rows.filter((r) => prev.get(r.key) !== rowFingerprint(r)).reverse().slice(0, MAX_ROWS_PER_RUN);
  if (!changed.length) return { sent: 0 };

  const fail = async (error: string) => {
    await db.from('neosmm_sheet_state').update({ last_error: error.slice(0, 1000), last_error_at: new Date().toISOString() }).eq('id', true);
    return { sent: 0, error };
  };
  let res: Response;
  try {
    res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: cfg.secret, rows: changed }),
      redirect: 'follow',
      // A cold Apps Script start can pass 10 s; the worker's sends run meanwhile (route limit 60 s).
      signal: AbortSignal.timeout(25_000),
    });
  } catch (e) {
    return fail(`Google Sheets’ga ulanib bo‘lmadi: ${e instanceof Error ? e.message : String(e)}`);
  }
  let body: { ok?: boolean; error?: string; written?: string[] } = {};
  try {
    body = await res.json();
  } catch {
    return fail(`Google Sheets javobi tushunarsiz (HTTP ${res.status}). Apps Script “Anyone” uchun deploy qilinganini tekshiring.`);
  }
  if (!res.ok || !body.ok) return fail(`Google Sheets rad etdi: ${body.error ?? `HTTP ${res.status}`}`);

  // Only the rows the script confirms are recorded; the rest go again next run.
  const written = new Set(body.written ?? []);
  const now = new Date().toISOString();
  const done = changed.filter((r) => written.has(r.key));
  if (done.length) {
    await db.from('neosmm_sheet_rows').upsert(done.map((r) => ({ key: r.key, fingerprint: rowFingerprint(r), synced_at: now })));
  }
  await db.from('neosmm_sheet_state').update({ last_ok_at: now }).eq('id', true);
  return { sent: done.length };
}
