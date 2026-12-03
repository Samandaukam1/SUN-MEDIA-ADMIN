'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { getSessionContext } from '@/lib/auth';
import { DAY_PLAN_KINDS } from '@/lib/day-plan';
import { toUserMessage } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { agencyDateKey } from '@/lib/time';

export type DayPlanResult = { ok: true } | { ok: false; message: string };

const NO_ACCESS: DayPlanResult = { ok: false, message: 'Bu amal uchun ruxsatingiz yo‘q.' };
const fail = (error: unknown): DayPlanResult => ({ ok: false, message: toUserMessage(error) });
const uuid = z.uuid();
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Signed-in, active SUN MEDIA staff; who may write what is checked by the database policies. */
async function staffClient() {
  const context = await getSessionContext();
  if (!context || context.status !== 'active' || context.kind !== 'staff') return null;
  return createClient();
}

const refresh = () => revalidatePath('/work/kun-rejasi');

const itemSchema = z.object({
  date: dateKey,
  time: z.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Vaqtni to‘g‘ri kiriting')]),
  kind: z.enum(DAY_PLAN_KINDS),
  clientId: z.union([z.literal(''), uuid]),
  note: z.string().trim().max(300, 'Izoh 300 belgidan oshmasin'),
  assigneeId: z.union([z.literal(''), uuid]),
});

export async function addDayPlanItem(input: z.input<typeof itemSchema>): Promise<DayPlanResult> {
  const supabase = await staffClient();
  if (!supabase) return NO_ACCESS;
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? 'Ma’lumot noto‘g‘ri.' };
  const v = parsed.data;
  if (!v.clientId && !v.note) return { ok: false, message: 'Mijozni tanlang yoki izoh yozing.' };
  const { error } = await supabase.from('day_plan_items').insert({
    plan_date: v.date,
    start_time: v.time || null,
    kind: v.kind,
    client_id: v.clientId || null,
    note: v.note || null,
    assignee_id: v.assigneeId || null,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

export async function setDayPlanItemDone(id: string, done: boolean): Promise<DayPlanResult> {
  const supabase = await staffClient();
  if (!supabase || !uuid.safeParse(id).success) return NO_ACCESS;
  const context = await getSessionContext();
  const { error } = await supabase
    .from('day_plan_items')
    .update(done ? { done_at: new Date().toISOString(), done_by: context?.userId ?? null } : { done_at: null, done_by: null })
    .eq('id', id);
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

export async function deleteDayPlanItem(id: string): Promise<DayPlanResult> {
  const supabase = await staffClient();
  if (!supabase || !uuid.safeParse(id).success) return NO_ACCESS;
  const { error } = await supabase.from('day_plan_items').delete().eq('id', id);
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

export async function setStoryPosted(clientId: string, date: string, posted: boolean): Promise<DayPlanResult> {
  const supabase = await staffClient();
  if (!supabase || !uuid.safeParse(clientId).success || !dateKey.safeParse(date).success) return NO_ACCESS;
  if (posted && date > agencyDateKey()) return { ok: false, message: 'Kelajakdagi kun uchun story belgilab bo‘lmaydi.' };
  const { error } = posted
    ? await supabase.from('story_checks').upsert({ client_id: clientId, check_date: date }, { onConflict: 'client_id,check_date', ignoreDuplicates: true })
    : await supabase.from('story_checks').delete().eq('client_id', clientId).eq('check_date', date);
  if (error) return fail(error);
  refresh();
  return { ok: true };
}
