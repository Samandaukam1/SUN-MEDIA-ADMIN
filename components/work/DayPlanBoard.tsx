'use client';

import { useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition } from 'react';

import { EmptyRow } from '@/components/panel/Stat';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, SectionTitle } from '@/components/ui/Card';
import { cn } from '@/components/ui/cn';
import { Icon } from '@/components/ui/Icon';
import { addDayPlanItem, deleteDayPlanItem, setDayPlanItemDone, setStoryPosted, type DayPlanResult } from '@/lib/actions/day-plan';
import { DAY_PLAN_KIND, DAY_PLAN_KINDS, dayPlanKind, type DayPlanKind } from '@/lib/day-plan';
import { formatDateKey } from '@/lib/time';

export type PlanItem = { id: string; time: string | null; kind: string; client: string | null; note: string | null; assignee: string | null; done: boolean };
export type Option = { id: string; name: string };
export type StoryRow = { clientId: string; name: string; posted: boolean; by: string | null; days: { date: string; posted: boolean }[] };

const field = 'h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-accent';
const label = 'mb-1.5 block text-[13px] font-medium text-muted';

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // A successful action revalidates the page and its response carries the fresh list, so the optimistic tick never
  // flips back; only a failure needs a refresh to drop the optimistic change.
  const run = (fn: () => Promise<DayPlanResult>, after?: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.ok) {
        after?.();
        return;
      }
      setError(res.message);
      router.refresh();
    });
  return { run, pending, error };
}

/** One line: soat, nima, qaysi mijoz, izoh, kim — Enter yoki "Qo‘shish". */
function QuickAdd({ date, clients, people }: { date: string; clients: Option[]; people: Option[] }) {
  const { run, pending, error } = useRun();
  const [kind, setKind] = useState<DayPlanKind>('syomka');
  const [time, setTime] = useState('');
  const [clientId, setClientId] = useState('');
  const [note, setNote] = useState('');
  const [assigneeId, setAssigneeId] = useState('');

  const submit = () =>
    run(
      () => addDayPlanItem({ date, time, kind, clientId, note, assigneeId }),
      () => {
        setTime('');
        setClientId('');
        setNote('');
        setAssigneeId('');
      },
    );

  return (
    <Card>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-4"
      >
        <div className="flex flex-wrap gap-2" role="group" aria-label="Nima">
          {DAY_PLAN_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                'inline-flex h-8 items-center rounded-full border px-3.5 text-sm font-medium whitespace-nowrap',
                kind === k ? 'border-ink bg-ink text-bg' : 'border-line bg-surface text-muted hover:text-ink',
              )}
            >
              {DAY_PLAN_KIND[k].label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-[7.5rem_1fr_1fr]">
          <div>
            <label htmlFor="dp-time" className={label}>
              Soat
            </label>
            <input id="dp-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cn(field, 'tabular')} />
          </div>
          <div>
            <label htmlFor="dp-client" className={label}>
              Mijoz
            </label>
            <select id="dp-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className={field}>
              <option value="">— tanlang —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="dp-who" className={label}>
              Kim
            </label>
            <select id="dp-who" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={field}>
              <option value="">—</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="dp-note" className={label}>
              Izoh
            </label>
            <input id="dp-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Masalan: yangi menyu, 3 ta reels" className={field} />
          </div>
          <Button type="submit" loading={pending} disabled={!clientId && !note.trim()} icon={<Icon name="plus" size={16} />}>
            Qo‘shish
          </Button>
        </div>
        {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      </form>
    </Card>
  );
}

export function DayPlanList({ date, items, canEdit, clients, people }: { date: string; items: PlanItem[]; canEdit: boolean; clients: Option[]; people: Option[] }) {
  const { run, pending, error } = useRun();
  const [list, apply] = useOptimistic(items, (state, change: { id: string; done?: boolean; removed?: boolean }) =>
    change.removed ? state.filter((i) => i.id !== change.id) : state.map((i) => (i.id === change.id ? { ...i, done: !!change.done } : i)),
  );
  const done = list.filter((i) => i.done).length;

  return (
    <section className="space-y-4">
      {canEdit ? <QuickAdd date={date} clients={clients} people={people} /> : null}
      <div>
        <SectionTitle action={list.length ? <Badge tone={done === list.length ? 'success' : 'neutral'}>{`${done} / ${list.length} bajarildi`}</Badge> : undefined}>
          Reja
        </SectionTitle>
        {list.length === 0 ? (
          <EmptyRow>Bu kunga reja qo‘yilmagan</EmptyRow>
        ) : (
          <Card className="divide-y divide-line p-0">
            {list.map((i) => {
              const kind = dayPlanKind(i.kind);
              return (
                <div key={i.id} className={cn('flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5', i.done && 'opacity-60')}>
                  <button
                    type="button"
                    disabled={!canEdit || pending}
                    aria-pressed={i.done}
                    aria-label={i.done ? 'Bajarilmagan deb belgilash' : 'Bajarildi deb belgilash'}
                    onClick={() =>
                      run(async () => {
                        apply({ id: i.id, done: !i.done });
                        return setDayPlanItemDone(i.id, !i.done);
                      })
                    }
                    className={cn('grid size-6 shrink-0 place-items-center rounded-md border disabled:cursor-default', i.done ? 'border-success bg-success text-white' : 'border-line-strong hover:bg-surface-2')}
                  >
                    {i.done ? <Icon name="check" size={14} /> : null}
                  </button>
                  <span className="tabular w-14 shrink-0 rounded-lg bg-accent-soft px-2 py-1 text-center text-sm font-semibold text-accent-on-soft">{i.time ?? '—'}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={kind.tone}>{kind.label}</Badge>
                      {i.client ? <p className={cn('truncate font-semibold', i.done && 'line-through')}>{i.client}</p> : null}
                    </div>
                    {i.note || i.assignee ? (
                      <p className={cn('mt-0.5 truncate text-[13px] text-muted', i.done && 'line-through')}>{[i.note, i.assignee].filter(Boolean).join(' · ')}</p>
                    ) : null}
                  </div>
                  {canEdit ? (
                    <button
                      type="button"
                      disabled={pending}
                      aria-label="O‘chirish"
                      title="O‘chirish"
                      onClick={() => {
                        if (!window.confirm('Shu qatorni rejadan o‘chirasizmi?')) return;
                        run(async () => {
                          apply({ id: i.id, removed: true });
                          return deleteDayPlanItem(i.id);
                        });
                      }}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-subtle hover:bg-surface-2 hover:text-danger"
                    >
                      <Icon name="x" size={16} />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </Card>
        )}
        {error ? <p className="mt-2 text-[13px] text-danger">{error}</p> : null}
      </div>
    </section>
  );
}

/** Har mijoz: tanlangan kunda story qo‘yildimi + oxirgi 7 kun nuqtalari. */
export function StoryChecks({ date, today, rows }: { date: string; today: string; rows: StoryRow[] }) {
  const { run, pending, error } = useRun();
  const [list, apply] = useOptimistic(rows, (state, change: { clientId: string; posted: boolean }) =>
    state.map((r) =>
      r.clientId === change.clientId ? { ...r, posted: change.posted, days: r.days.map((d) => (d.date === date ? { ...d, posted: change.posted } : d)) } : r,
    ),
  );
  const future = date > today;
  const posted = list.filter((r) => r.posted).length;

  return (
    <section>
      <SectionTitle action={list.length && !future ? <Badge tone={posted === list.length ? 'success' : 'warning'}>{`${posted} / ${list.length} qo‘yildi`}</Badge> : undefined}>
        Story nazorati
      </SectionTitle>
      {list.length === 0 ? (
        <EmptyRow>Faol mijoz yo‘q</EmptyRow>
      ) : (
        <Card className="divide-y divide-line p-0">
          {list.map((r) => (
            <div key={r.clientId} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{r.name}</p>
                <div className="mt-1.5 flex items-center gap-1" aria-label="Oxirgi 7 kun">
                  {r.days.map((d) => (
                    <span
                      key={d.date}
                      title={`${formatDateKey(d.date)} — ${d.date > today ? 'kelajak' : d.posted ? 'qo‘yildi' : 'qo‘yilmadi'}`}
                      className={cn(
                        'size-2.5 rounded-full',
                        d.date > today ? 'bg-surface-2' : d.posted ? 'bg-success' : 'bg-danger/35',
                        d.date === date && 'ring-2 ring-ink/25 ring-offset-1 ring-offset-surface',
                      )}
                    />
                  ))}
                </div>
              </div>
              {future ? (
                <span className="text-sm text-subtle">—</span>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  aria-pressed={r.posted}
                  title={r.posted && r.by ? `Belgiladi: ${r.by}` : undefined}
                  onClick={() =>
                    run(async () => {
                      apply({ clientId: r.clientId, posted: !r.posted });
                      return setStoryPosted(r.clientId, date, !r.posted);
                    })
                  }
                  className={cn(
                    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors',
                    r.posted ? 'border-success/40 bg-success-soft text-success' : date < today ? 'border-danger/30 bg-danger-soft text-danger' : 'border-line-strong bg-surface text-ink hover:bg-surface-2',
                  )}
                >
                  {r.posted ? <Icon name="check" size={15} /> : null}
                  {r.posted ? 'Qo‘yildi' : 'Qo‘yilmadi'}
                </button>
              )}
            </div>
          ))}
        </Card>
      )}
      <p className="mt-2 text-[12.5px] text-subtle">Tugmani bosing — belgi almashadi. Nuqtalar: oxirgi 7 kun.</p>
      {error ? <p className="mt-2 text-[13px] text-danger">{error}</p> : null}
    </section>
  );
}
