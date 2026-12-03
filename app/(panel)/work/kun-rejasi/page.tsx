import type { Metadata } from 'next';
import Link from 'next/link';

import { withParams } from '@/components/panel/List';
import { PageHeader } from '@/components/panel/PageHeader';
import { buttonClass } from '@/components/ui/Button';
import { DayPlanList, StoryChecks, type PlanItem, type StoryRow } from '@/components/work/DayPlanBoard';
import { can, requireStaff } from '@/lib/auth';
import { loadClients } from '@/lib/directory';
import { createClient } from '@/lib/supabase/server';
import { addDaysToKey, agencyDateKey, formatDateKeyLong, isDateKey } from '@/lib/time';
import { loadPeople } from '@/lib/workflow';

export const metadata: Metadata = { title: 'Kun rejasi' };

/** Ish jarayoni → Kun rejasi: kun bo‘yi nima, soat nechida, qaysi mijoz uchun — va har mijozga story qo‘yildimi. */
export default async function DayPlanPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const context = await requireStaff();
  const canEdit = can(context, 'tasks.manage');
  const params = await searchParams;
  const today = agencyDateKey();
  const date = isDateKey(params.date) ? params.date : today;
  const weekFrom = addDaysToKey(date, -6);
  const supabase = await createClient();

  const [itemsRes, storiesRes, clients, people] = await Promise.all([
    supabase
      .from('day_plan_items')
      .select('id, start_time, kind, note, done_at, client:clients(name), assignee:profiles!day_plan_items_assignee_id_fkey(full_name)')
      .eq('plan_date', date)
      .order('start_time', { ascending: true, nullsFirst: false })
      .order('created_at'),
    supabase.from('story_checks').select('client_id, check_date, by:profiles!story_checks_done_by_fkey(full_name)').gte('check_date', weekFrom).lte('check_date', date),
    loadClients(),
    canEdit ? loadPeople() : Promise.resolve([]),
  ]);
  if (itemsRes.error) throw itemsRes.error;
  if (storiesRes.error) throw storiesRes.error;

  const items: PlanItem[] = itemsRes.data.map((i) => ({
    id: i.id,
    time: i.start_time ? i.start_time.slice(0, 5) : null,
    kind: i.kind,
    client: i.client?.name ?? null,
    note: i.note,
    assignee: i.assignee?.full_name ?? null,
    done: !!i.done_at,
  }));

  const posted = new Map(storiesRes.data.map((s) => [`${s.client_id}|${s.check_date}`, s.by?.full_name ?? null]));
  const week = Array.from({ length: 7 }, (_, n) => addDaysToKey(weekFrom, n));
  const stories: StoryRow[] = clients.map((c) => ({
    clientId: c.id,
    name: c.name,
    posted: posted.has(`${c.id}|${date}`),
    by: posted.get(`${c.id}|${date}`) ?? null,
    days: week.map((d) => ({ date: d, posted: posted.has(`${c.id}|${d}`) })),
  }));

  const dayLink = (d: string) => withParams('/work/kun-rejasi', { date: d === today ? undefined : d });
  const tomorrow = addDaysToKey(today, 1);

  return (
    <div>
      <PageHeader title="Kun rejasi" description="Soat, nima va qaysi mijoz — kunni bir qarashda rejalang va har mijozga story qo‘yilganini belgilang." />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Link href={dayLink(addDaysToKey(date, -1))} className={buttonClass('secondary')} aria-label="Oldingi kun">
            ←
          </Link>
          <Link href={dayLink(today)} aria-current={date === today ? 'page' : undefined} className={buttonClass(date === today ? 'primary' : 'secondary')}>
            Bugun
          </Link>
          <Link href={dayLink(tomorrow)} aria-current={date === tomorrow ? 'page' : undefined} className={buttonClass(date === tomorrow ? 'primary' : 'secondary')}>
            Ertaga
          </Link>
          <Link href={dayLink(addDaysToKey(date, 1))} className={buttonClass('secondary')} aria-label="Keyingi kun">
            →
          </Link>
        </div>
        <p className="text-lg font-semibold">{formatDateKeyLong(date)}</p>
      </div>

      <div className="grid gap-8 xl:grid-cols-[1.5fr_1fr]">
        <DayPlanList
          key={date}
          date={date}
          items={items}
          canEdit={canEdit}
          clients={clients.map((c) => ({ id: c.id, name: c.name }))}
          people={people.map((p) => ({ id: p.id, name: p.name }))}
        />
        <StoryChecks key={`s-${date}`} date={date} today={today} rows={stories} />
      </div>
    </div>
  );
}
