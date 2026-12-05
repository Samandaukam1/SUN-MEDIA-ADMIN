/**
 * Smm Api → Google Sheets: one sheet row per order "unit" (pure; unit-tested). A unit is a plain order, or a whole plan
 * (split or queued) however many parts it has. The row is rebuilt from the database each time and sent only when its
 * fingerprint changed; the sheet side (Apps Script) upserts it by `key`. Nothing here is guessed: an unknown value
 * stays empty in the sheet.
 */

import { type Dec, decText, parseDec } from './decimal';
import { isFinal } from './catalog';
import { parseTarget } from './targets';

export type SheetOrder = {
  id: string;
  state: string;
  item_name: string;
  item_category: string | null;
  target: string;
  quantity: number | null;
  estimate: string | null;
  charge: string | null;
  status: string | null;
  start_count: string | null;
  remains?: string | null;
  created_at: string;
  accepted_at: string | null;
  completed_at: string | null;
};

export type SheetPlan = {
  id: string;
  service_name: string;
  service_category: string | null;
  target: string;
  total_quantity: number;
  estimate: string;
  status: string;
  created_at: string;
  /** The planned time of the last part (the plan's end). */
  last_due_at: string | null;
};

/** What the Apps Script writes: A..J of the sheet, plus the key and the hints it uses to find the project. */
export type SheetRow = {
  key: string;
  date: string;
  active: string;
  until: string;
  type: string;
  start: string;
  done: string;
  waiting: string;
  som: string;
  url: string;
  username: string;
  service: string;
};

const TZ = 'Asia/Tashkent';
/** "05.12.2026" in Tashkent time; '' for no date. */
export function sheetDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(t));
  const g = (k: string) => p.find((x) => x.type === k)?.value ?? '';
  return `${g('day')}.${g('month')}.${g('year')}`;
}

/** SO'M: rounded UP to the next hundred, no unit — "13245" → "13 300", "13305.9" → "13 400", "75" → "100"; '' for none. */
export function sheetSom(amount: string | null | undefined): string {
  const d = parseDec(amount);
  if (!d) return '';
  const step = 100n * 10n ** BigInt(d.s);
  let q = d.n / step;
  if (d.n > 0n && d.n % step !== 0n) q += 1n;
  return (q * 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Exact sum of provider amounts. */
export function sumDec(values: string[]): string {
  const ds = values.map((v) => parseDec(v)).filter((d): d is Dec => !!d);
  const s = Math.max(0, ...ds.map((d) => d.s));
  return decText({ n: ds.reduce((acc, d) => acc + d.n * 10n ** BigInt(s - d.s), 0n), s });
}

/** "1439" → "1 439"; '' for no number. */
export function sheetCount(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  const s = String(v).trim();
  if (!/^\d+$/.test(s)) return '';
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

// Order matters: "Story Views" before "Views", "Reel Likes" stays "Likes"…
const TYPES: [RegExp, string][] = [
  [/story|stories/i, 'Story Views'],
  [/follow|subscri|obunachi|members?\b/i, 'Follower'],
  [/comment|izoh/i, 'Comments'],
  [/like|layk|heart/i, 'Likes'],
  [/save|saqla/i, 'Saves'],
  [/repost/i, 'Repost'],
  [/share|ulash/i, 'Shares'],
  [/reach|impression|qamrov/i, 'Reach'],
  [/view|play|ko.?rish|prosmotr/i, 'Views'],
];

/** The sheet's TYPE from the provider's service name (then its category); '' when nothing matches. */
export function sheetType(name: string, category?: string | null): string {
  for (const text of [name.split(/\s*[|│]\s*/)[0] ?? name, name, category ?? '']) {
    for (const [re, label] of TYPES) if (re.test(text)) return label;
  }
  return '';
}

/** COMPLATED: "Completed" / "Canceled" / "Partial" once final; '' while running. */
export function sheetDone(statuses: (string | null)[], planStatus?: string): string {
  const k = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const final = statuses.filter((s) => isFinal(s));
  if (planStatus === 'cancelled') return final.some((s) => k(s) === 'completed' || k(s) === 'partial') ? 'Partial' : 'Canceled';
  if (planStatus && planStatus !== 'completed') return '';
  if (!statuses.length || final.length < statuses.length) return '';
  if (final.every((s) => k(s) === 'completed')) return 'Completed';
  if (final.every((s) => ['canceled', 'cancelled', 'refunded', 'failed'].includes(k(s)))) return 'Canceled';
  return 'Partial';
}

/**
 * SONI: the count before the boost (e.g. the reel's views), as the provider measured it. While the order still waits the
 * provider reports 0 — not measured yet, so it stays empty and is filled once the provider starts the order.
 */
export function sheetStart(o: Pick<SheetOrder, 'start_count' | 'status'> | undefined): string {
  if (!o) return '';
  const waiting = !o.status || /^pending$/i.test(o.status.trim());
  if (waiting && /^0*$/.test((o.start_count ?? '').trim())) return '';
  return sheetCount(o.start_count);
}

const int = (v: string | number | null | undefined) => {
  const t = String(v ?? '').trim();
  return /^-?\d+$/.test(t) ? Number(t) : null;
};

/**
 * WAITING once the order is finished: the count after the boost — the provider's start count plus what was delivered
 * (quantity − remains). '' when it cannot be told (no start count measured, or nothing measured and nothing delivered).
 */
export function sheetFinal(o: Pick<SheetOrder, 'start_count' | 'quantity' | 'remains'>): string {
  const start = int(o.start_count);
  const remains = int(o.remains) ?? 0;
  if (start === null || !o.quantity) return '';
  const delivered = Math.max(0, o.quantity - remains);
  if (start === 0 && delivered === 0) return '';
  return sheetCount(start + delivered);
}

/**
 * WAITING while it runs: the count expected at the end — what is there now plus what is still to come ("15+": 10 there,
 * 5 ordered). Re-checked part by part: the latest part whose start the provider measured already includes every earlier
 * part, so it is that start plus the plan's total minus what the earlier parts delivered. '' until a start is measured.
 */
export function sheetExpected(placed: Pick<SheetOrder, 'start_count' | 'status' | 'quantity' | 'remains'>[], total: number): string {
  for (let k = placed.length - 1; k >= 0; k--) {
    const start = sheetStart(placed[k]) ? int(placed[k].start_count) : null;
    if (start === null) continue;
    const before = placed.slice(0, k).reduce((sum, o) => sum + Math.max(0, (o.quantity ?? 0) - (int(o.remains) ?? 0)), 0);
    return `${sheetCount(start + Math.max(0, total - before))}+`;
  }
  return '';
}

const usernameOf = (target: string, known: string | null) => known ?? parseTarget(target, 'Instagram')?.username ?? '';

/** A plain order (not part of a plan). */
export function orderRow(o: SheetOrder, profileUsername: string | null): SheetRow {
  const done = sheetDone([o.status]);
  return {
    key: `o:${o.id}`,
    date: sheetDate(o.created_at),
    active: sheetDate(o.accepted_at),
    until: done ? sheetDate(o.completed_at) : '',
    type: sheetType(o.item_name, o.item_category),
    start: sheetStart(o),
    done,
    // The expected count while it runs ("15+"), the final count once it is finished.
    waiting: (done && sheetFinal(o)) || (o.quantity ? sheetExpected([o], o.quantity) : ''),
    som: sheetSom(o.charge ?? o.estimate),
    url: o.target,
    username: usernameOf(o.target, profileUsername),
    service: o.item_name,
  };
}

/** A plan with the orders its sent parts became. SO'M: the actual charges, plus the estimate of parts not sent yet. */
export function planRow(p: SheetPlan, orders: SheetOrder[], profileUsername: string | null): SheetRow {
  const placed = orders.filter((o) => o.state === 'accepted').sort((a, b) => a.created_at.localeCompare(b.created_at));
  const firstAccepted = placed.map((o) => o.accepted_at).filter(Boolean).sort()[0] ?? null;
  const allCharged = placed.length > 0 && placed.every((o) => o.charge) && (p.status === 'completed' || p.status === 'cancelled');
  let som = p.estimate;
  if (allCharged) som = sumDec(placed.map((o) => o.charge!));
  const done = sheetDone(placed.map((o) => o.status), p.status);
  const lastDone = placed.map((o) => o.completed_at).filter(Boolean).sort().pop() ?? null;
  // The final count: the last part's measured start plus what it delivered (it already includes every earlier part).
  const final = done ? ([...placed].reverse().map(sheetFinal).find(Boolean) ?? '') : '';
  return {
    key: `p:${p.id}`,
    date: sheetDate(p.created_at),
    active: sheetDate(firstAccepted),
    until: sheetDate(done ? (lastDone ?? p.last_due_at) : p.last_due_at),
    type: sheetType(p.service_name, p.service_category),
    start: sheetStart(placed[0]),
    done,
    waiting: final || sheetExpected(placed, p.total_quantity),
    som: sheetSom(som),
    url: p.target,
    username: usernameOf(p.target, profileUsername),
    service: p.service_name,
  };
}

/** Stable text of a row: a changed fingerprint is what makes it go to the sheet again. */
export const rowFingerprint = (r: SheetRow) =>
  [r.date, r.active, r.until, r.type, r.start, r.done, r.waiting, r.som, r.url, r.username, r.service].join('\u001f');
