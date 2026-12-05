'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Checkbox, TextArea, TextInput } from '@/components/ui/Inputs';
import { Notice } from '@/components/ui/Notice';
import { smmPlanCreate, smmPlanReview, type PlanInput, type PlanReview } from '@/lib/actions/smm-plans';
import { adapterOf, lines, type Service } from '@/lib/neosmm/catalog';
import { formatSom } from '@/lib/neosmm/decimal';
import { splitQuantity } from '@/lib/neosmm/split';
import { formatShortDateTime, fromLocalInput } from '@/lib/time';

const num = (v: string) => (v.trim() === '' ? null : Number(v));
const nf = (n: number) => n.toLocaleString('ru-RU');

export type PlanStart = {
  total?: number | null;
  windowHours?: number | null;
  parts?: number | null;
  extra?: Record<string, string>;
};

/**
 * One form for every way of sending a service: now or at a chosen time, at once or split over hours. Works for every
 * type that can be planned (Default, Poll, Hashtag, Custom Comments / lists). The server builds and checks it again,
 * then "Tasdiqlash" saves the plan; the server sends each part on time (browser closed or not).
 */
export function SplitPlanner({
  service,
  link,
  profileId,
  reviewBlock = null,
  targetField,
  initial,
  defaultSplit = false,
  onClose,
  onDone,
}: {
  service: Service;
  link: string;
  profileId: string | null;
  /** Why the plan cannot be reviewed yet (e.g. no account chosen for a post link); null — nothing missing. */
  reviewBlock?: string | null;
  /** The editable target input (new order); null — the target is fixed (repeat), shown as text. */
  targetField: React.ReactNode | null;
  initial?: PlanStart;
  defaultSplit?: boolean;
  onClose: () => void;
  onDone?: () => void;
}) {
  const adapter = adapterOf(service.type);
  const listField = adapter === 'comments' ? 'comments' : adapter === 'usernames' ? 'usernames' : null;
  const min = service.min ?? 1;
  const max = service.max ?? 100_000_000;
  const ex = initial?.extra ?? {};

  const [total, setTotal] = useState(initial?.total ? String(initial.total) : '');
  const [answer, setAnswer] = useState(ex.answer_number ?? '');
  const [hashtag, setHashtag] = useState(ex.hashtag ?? '');
  const [list, setList] = useState(listField ? (ex[listField] ?? '') : '');
  const [when, setWhen] = useState<'now' | 'at'>('now');
  const [start, setStart] = useState('');
  const [split, setSplit] = useState(defaultSplit || (initial?.parts ?? 1) > 1);
  const [hours, setHours] = useState(initial?.windowHours ? String(initial.windowHours) : '24');
  const [preferred, setPreferred] = useState(initial?.total && initial.parts && initial.parts > 1 ? String(Math.round(initial.total / initial.parts)) : String(min));
  const [even, setEven] = useState(false);
  const [review, setReview] = useState<PlanReview | null>(null);
  const [busy, setBusy] = useState<'review' | 'create' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const count = listField ? lines(list).length : num(total);
  const preview = count ? splitQuantity({ total: count, min, max, preferred: split ? num(preferred) : count, even: split && even }) : null;

  const input = (): PlanInput => ({
    serviceId: service.id,
    link,
    total: count ?? 0,
    startAt: when === 'at' && start ? fromLocalInput(start) : null,
    windowHours: split ? Number(hours || 0) : 0,
    preferred: split ? num(preferred) : (count ?? null),
    even: split && even,
    profileId,
    extra: {
      ...(adapter === 'poll' && answer ? { answerNumber: Number(answer) } : {}),
      ...(adapter === 'hashtag' ? { hashtag } : {}),
      ...(listField ? { [listField]: list } : {}),
    },
  });

  const doReview = async () => {
    if (reviewBlock) {
      setError(reviewBlock);
      return;
    }
    setBusy('review');
    setError(null);
    setNotice(null);
    try {
      const r = await smmPlanReview(input());
      if (r.ok) setReview(r.review);
      else setError(r.message);
    } catch {
      setError('Tekshirib bo‘lmadi. Internetni tekshiring.');
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (!review || busy) return;
    if (reviewBlock) {
      setReview(null);
      setError(reviewBlock);
      return;
    }
    setBusy('create');
    setError(null);
    try {
      const r = await smmPlanCreate(review.token, input(), { price: review.price, estimate: review.estimate, parts: review.parts.map((p) => p.quantity) });
      if (r.ok) {
        setDone(r.message);
        onDone?.();
      } else if (r.review) {
        setReview(r.review);
        setNotice(r.message);
      } else setError(r.message);
    } catch {
      setDone('Javob kelmadi. Qayta yubormang — “Rejalar”da tekshiring.');
    } finally {
      setBusy(null);
    }
  };

  if (done)
    return (
      <div className="space-y-4">
        <Notice tone="success">{done}</Notice>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
          <Link href="/smm-api?bolim=rejalar" className="inline-flex h-10 items-center rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg">
            Rejalarga o‘tish
          </Link>
        </div>
      </div>
    );

  if (review) {
    const now = review.parts.length > 0 && Date.parse(review.parts[0].at) <= Date.now() + 60_000;
    const when1 = (at: string, i: number) => (i === 0 && now ? 'Hozir' : formatShortDateTime(at));
    return (
      <div className="space-y-4 text-sm">
        {notice ? <Notice tone="warning">{notice}</Notice> : null}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-line bg-surface p-4">
          <Row label="Xizmat" value={`${review.serviceName} · ID ${review.serviceId}`} />
          <Row label="Havola" value={review.target} />
          {review.extraLabel ? <Row label="Qo‘shimcha" value={review.extraLabel} /> : null}
          <Row
            label="Jami"
            value={`${nf(review.total)} ta${review.parts.length > 1 ? ` · ${review.parts.length} qism (${review.parts.map((p) => nf(p.quantity)).join(' + ')})` : ''}`}
            strong
          />
          <Row
            label="Vaqt"
            value={review.parts.length > 1 ? `${when1(review.parts[0].at, 0)} → ${formatShortDateTime(review.parts.at(-1)!.at)}` : review.parts[0] ? when1(review.parts[0].at, 0) : '—'}
          />
          <Row label="Taxminiy narx" value={review.estimate ? formatSom(review.estimate, review.currency) : 'Hisoblab bo‘lmaydi'} strong />
          <Row label="Balans" value={review.balance ? formatSom(review.balance, review.currency) : 'Noma’lum'} />
          <Row label="Xizmat holati" value={`${review.health.label}${review.health.reason ? ` — ${review.health.reason}` : ''}`} />
        </dl>
        {review.parts.length > 1 ? (
          <details className="rounded-xl border border-line">
            <summary className="cursor-pointer px-3 py-2 text-[13px] text-muted">Qismlar jadvali ({review.parts.length})</summary>
            <table className="w-full text-left text-[13px]">
              <tbody>
                {review.parts.map((p) => (
                  <tr key={p.index} className="border-t border-line">
                    <td className="px-3 py-1.5 text-muted">{p.index + 1}</td>
                    <td className="px-3 py-1.5 tabular-nums">{nf(p.quantity)} ta</td>
                    <td className="px-3 py-1.5">{when1(p.at, p.index)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{formatSom(p.estimate, review.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ) : null}
        {review.warnings
          .filter((w) => !w.startsWith('Bo‘lib yuborish Instagram'))
          .map((w) => (
            <Notice key={w} tone="warning">
              {w}
            </Notice>
          ))}
        {review.blocked ? <Notice tone="danger">{review.blocked}</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <p className="text-[12px] text-muted">Narx taxminiy (provayder yechadigan summa farq qilishi mumkin). Har qism oldidan narx, chegara va balans qayta tekshiriladi.</p>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={() => setReview(null)} disabled={!!busy}>
            Orqaga
          </Button>
          <Button onClick={() => void create()} loading={busy === 'create'} disabled={!!review.blocked || !review.estimate}>
            {review.parts.length > 1 ? 'Rejani tasdiqlash' : now ? 'Tasdiqlash va yuborish' : 'Tasdiqlash'}
          </Button>
        </div>
      </div>
    );
  }

  const chip = (on: boolean) => `h-9 rounded-full border px-3.5 text-sm font-medium ${on ? 'border-ink bg-ink text-bg' : 'border-line bg-surface text-muted hover:text-ink'}`;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void doReview();
      }}
    >
      {targetField ?? (
        <p className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-[13px] break-all">
          <span className="text-muted">Havola: </span>
          {link}
        </p>
      )}
      {adapter === 'poll' ? (
        <TextInput label="So‘rovnoma: javob raqami" type="number" min={1} max={100} step={1} value={answer} onChange={(e) => setAnswer(e.target.value)} hint="Qaysi variantga ovoz berilsin (1, 2, 3…)" required />
      ) : null}
      {adapter === 'hashtag' ? <TextInput label="Hashtag" placeholder="#teg" value={hashtag} onChange={(e) => setHashtag(e.target.value)} required /> : null}
      {listField ? (
        <TextArea
          label={listField === 'comments' ? 'Izohlar (har qatorda bittadan)' : 'Foydalanuvchilar (har qatorda bittadan)'}
          rows={5}
          value={list}
          onChange={(e) => setList(e.target.value)}
          hint={`${nf(lines(list).length)} ta · bitta buyurtmada ${nf(min)}–${nf(max)}. Bo‘lib yuborilsa ro‘yxat qismlarga ketma-ket bo‘linadi.`}
          required
        />
      ) : (
        <TextInput
          label="Miqdor"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={total}
          onChange={(e) => setTotal(e.target.value)}
          hint={`Bitta buyurtma: ${nf(min)} – ${nf(max)}`}
          required
        />
      )}

      <div className="space-y-2">
        <p className="text-[13px] font-medium text-muted">Qachon</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={chip(when === 'now')} aria-pressed={when === 'now'} onClick={() => setWhen('now')}>
            Hozir
          </button>
          <button type="button" className={chip(when === 'at')} aria-pressed={when === 'at'} onClick={() => setWhen('at')}>
            Vaqtni tanlash
          </button>
          {when === 'at' ? (
            <input
              type="datetime-local"
              aria-label="Boshlanish vaqti (Toshkent)"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              required
              className="h-9 rounded-xl border border-line bg-surface px-3 text-sm"
            />
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-medium text-muted">Yuborish</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(!split)} aria-pressed={!split} onClick={() => setSplit(false)}>
            Birdaniga
          </button>
          <button type="button" className={chip(split)} aria-pressed={split} onClick={() => setSplit(true)}>
            Bo‘lib yuborish
          </button>
        </div>
        {split ? (
          <div className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
            <TextInput label="Necha soat ichida" type="number" inputMode="decimal" min={0} max={720} step="any" value={hours} onChange={(e) => setHours(e.target.value)} hint="Birinchidan oxirgi qismgacha" />
            <TextInput label="Bitta qism (taxminan)" type="number" inputMode="numeric" min={min} max={max} step={1} value={preferred} onChange={(e) => setPreferred(e.target.value)} />
            <div className="sm:col-span-2">
              <Checkbox label="Teng bo‘lish (masalan 125 + 125)" checked={even} onChange={(e) => setEven(e.target.checked)} />
            </div>
          </div>
        ) : null}
      </div>

      {preview ? (
        preview.ok ? (
          <p className="text-[13px] text-muted">
            {preview.parts.length > 1 ? (
              <>
                {preview.parts.length} qism: <b className="text-ink tabular-nums">{preview.parts.map(nf).join(' + ')}</b>
              </>
            ) : (
              <>
                Bitta buyurtma: <b className="text-ink tabular-nums">{nf(preview.parts[0])}</b> ta
              </>
            )}
          </p>
        ) : (
          <Notice tone="warning">{preview.error}</Notice>
        )
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={busy === 'review'} disabled={!preview?.ok || !link.trim() || (when === 'at' && !start)}>
          Ko‘rib chiqish
        </Button>
      </div>
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className={`min-w-0 break-words ${strong ? 'font-semibold' : 'font-medium'}`}>{value}</dd>
    </>
  );
}
