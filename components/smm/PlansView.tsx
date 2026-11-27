"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { smmPlanControl, smmPlans } from "@/lib/actions/smm-plans";
import { isFinal, statusLabel } from "@/lib/neosmm/catalog";
import { decText, formatSom, parseDec } from "@/lib/neosmm/decimal";
import { PLAN_PHASE, planPhase } from "@/lib/neosmm/schedule";
import { projectSending } from "@/lib/neosmm/split";
import { formatShortDateTime } from "@/lib/time";

import { extraLabel, nf, Progress, shortService, shortTarget } from "./compact";
import { RepeatDialog, type RepeatSource } from "./RepeatDialog";

export type SmmPlan = Awaited<ReturnType<typeof smmPlans>>["plans"][number];

const POLL_MS = 60_000;
const PART_STATE: Record<string, string> = {
  planned: "Navbatda",
  dispatching: "Tekshirilmoqda",
  sending: "Yuborilmoqda",
  sent: "Yuborilgan",
  rejected: "Qabul qilinmadi",
  unknown: "Natija noma’lum — tekshirish kerak",
  not_placed: "Provayderga tushmagan",
  cancelled: "Bekor qilingan (yuborilmagan)",
};

type Filter = "open" | "done" | "all";
const isOpen = (p: SmmPlan) => p.status === "active" || p.status === "paused";

const add = (a: string | null, b: string | null) => {
  const x = parseDec(a ?? "0")!;
  const y = parseDec(b ?? "0");
  if (!y) return decText(x);
  const s = Math.max(x.s, y.s);
  return decText({
    n: x.n * 10n ** BigInt(s - x.s) + y.n * 10n ** BigInt(s - y.s),
    s,
  });
};

const extraOf = (params: unknown): Record<string, string> => {
  const p = (params ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    (["answer_number", "hashtag"] as const)
      .filter((k) => typeof p[k] === "string" && p[k])
      .map((k) => [k, String(p[k])]),
  );
};

const repeatOf = (p: SmmPlan): RepeatSource => ({
  serviceId: p.service_id,
  serviceName: p.service_name,
  target: p.target,
  profileId: p.profile_id,
  extra: extraOf(p.params),
  total: p.total_quantity,
  windowHours:
    p.part_count > 1 ? Math.round((p.window_seconds / 3600) * 100) / 100 : null,
  parts: p.part_count,
  title: `${shortService(p.service_name)} → ${shortTarget(p.target)}`,
});

/** Plans: one compact line each (status, service, target, progress, next send); details open on click. */
export function PlansView({
  initial,
  error: initialError,
}: {
  initial: SmmPlan[];
  error: string | null;
}) {
  const [plans, setPlans] = useState(initial);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Filter>(
    initial.some(isOpen) ? "open" : "all",
  );
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<RepeatSource | null>(null);
  const active = plans.some(isOpen);

  const reload = useCallback(async () => {
    try {
      const r = await smmPlans();
      if (r.ok) setPlans(r.plans);
      setError(r.ok ? null : r.message);
    } catch {
      setError(
        "Rejalarni yangilab bo‘lmadi. Oxirgi ma’lum holat ko‘rsatilmoqda.",
      );
    }
  }, []);

  // While a plan is open and the page visible: a re-read every minute (the server does the sending, not this page).
  useEffect(() => {
    if (!active) return;
    const tick = () => document.visibilityState === "visible" && void reload();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, reload]);

  const control = async (id: string, action: "pause" | "resume" | "cancel") => {
    if (
      action === "cancel" &&
      !confirm(
        "Yuborilmagan qismlar bekor qilinsinmi? Allaqachon yuborilgan buyurtmalar provayderda o‘z holatida qoladi.",
      )
    )
      return;
    setBusy(id);
    try {
      const r = await smmPlanControl(id, action);
      setMessages((m) => ({ ...m, [id]: r.message }));
      await reload();
    } catch {
      setMessages((m) => ({ ...m, [id]: "Amalni bajarib bo‘lmadi." }));
    } finally {
      setBusy(null);
    }
  };

  const counts = useMemo(
    () => ({
      open: plans.filter(isOpen).length,
      done: plans.filter((p) => !isOpen(p)).length,
      paused: plans.filter((p) => p.status === "paused").length,
    }),
    [plans],
  );
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const now = Date.now();
    const next = (p: SmmPlan) => {
      const n = p.parts.find((x) => x.state === "planned");
      return n ? Math.max(Date.parse(n.due_at), now) : Infinity;
    };
    const shown = plans
      .filter((p) =>
        filter === "all" ? true : filter === "open" ? isOpen(p) : !isOpen(p),
      )
      .filter(
        (p) =>
          !t ||
          p.service_name.toLowerCase().includes(t) ||
          p.target.toLowerCase().includes(t) ||
          String(p.service_id) === t,
      );
    // Open plans: the next to send first; finished ones keep the newest-first order of the server.
    return filter === "open"
      ? [...shown].sort((a, b) => next(a) - next(b))
      : shown;
  }, [plans, filter, q]);

  const chip = (on: boolean) =>
    `h-8 shrink-0 rounded-full border px-3 text-[13px] font-medium ${on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted hover:text-ink"}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            className={chip(filter === "open")}
            onClick={() => setFilter("open")}
          >
            Ishlayotgan ({counts.open})
          </button>
          <button
            type="button"
            className={chip(filter === "done")}
            onClick={() => setFilter("done")}
          >
            Tugagan ({counts.done})
          </button>
          <button
            type="button"
            className={chip(filter === "all")}
            onClick={() => setFilter("all")}
          >
            Hammasi
          </button>
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Xizmat yoki havola…"
          aria-label="Rejalardan qidirish"
          className="h-9 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm sm:w-auto sm:max-w-xs sm:flex-1"
        />
        <Button
          variant="ghost"
          onClick={() => void reload()}
          icon={<Icon name="refresh" size={15} />}
        >
          Yangilash
        </Button>
      </div>
      {counts.paused ? (
        <p className="text-[12.5px] text-warning">
          {counts.paused} ta reja pauzada — ochib, sababini ko‘ring.
        </p>
      ) : null}
      {error ? <Notice tone="warning">{error}</Notice> : null}

      {list.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted">
          {plans.length
            ? "Bu filtrda reja yo‘q."
            : "Hali reja yo‘q. “Saqlanganlar”dan qayta yuboring yoki “Xizmatlar”da “Vaqt / bo‘lib yuborish”ni tanlang."}
        </Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {list.map((p) => (
            <PlanRow
              key={p.id}
              plan={p}
              open={openId === p.id}
              onToggle={() => setOpenId((x) => (x === p.id ? null : p.id))}
              busy={busy === p.id}
              message={messages[p.id]}
              onControl={control}
              onRepeat={() => setRepeat(repeatOf(p))}
            />
          ))}
        </ul>
      )}
      <p className="text-[12px] text-subtle">
        Server qismlarni o‘zi yuboradi (har daqiqada tekshiradi) — brauzer yopiq
        bo‘lsa ham. Bir xizmat va bir havolada bir vaqtda bitta buyurtma
        bo‘ladi: oldingisi tugamaguncha keyingisi kutadi.
      </p>
      {repeat ? (
        <RepeatDialog
          source={repeat}
          onClose={() => setRepeat(null)}
          onDone={() => void reload()}
        />
      ) : null}
    </div>
  );
}

function PlanRow({
  plan: p,
  open,
  onToggle,
  busy,
  message,
  onControl,
  onRepeat,
}: {
  plan: SmmPlan;
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  message?: string;
  onControl: (id: string, a: "pause" | "resume" | "cancel") => void;
  onRepeat: () => void;
}) {
  const now = Date.now();
  const orderOf = (id: string) => p.orders.find((o) => o.id === id) ?? null;
  const projected = projectSending(p.parts, p.spacing_seconds, now);
  const sentParts = p.parts.filter((x) => x.state === "sent");
  const submitted = sentParts.reduce((n, x) => n + x.quantity, 0);
  let reportedDone = 0;
  let reportedLeft = 0;
  let unknownProgress = 0;
  let charged: string | null = null;
  let uncharged = 0;
  for (const x of sentParts) {
    const o = orderOf(x.order_id);
    const remains =
      o?.remains && /^\d+$/.test(o.remains) ? Number(o.remains) : null;
    if (o?.status && /completed/i.test(o.status)) reportedDone += x.quantity;
    else if (remains !== null) {
      reportedDone += Math.max(0, x.quantity - remains);
      reportedLeft += remains;
    } else unknownProgress += x.quantity;
    if (o?.charge) charged = add(charged, o.charge);
    else uncharged++;
  }
  const nextIdx = p.parts.findIndex((x) => x.state === "planned");
  const waitingForQueue =
    !!p.queue &&
    nextIdx >= 0 &&
    !p.parts.some((x) => x.order_id === p.queue!.order_id) &&
    Date.parse(p.parts[nextIdx].due_at) <= now;
  const lastProjected =
    [...projected].reverse().find((x) => x !== null) ?? null;
  const st = PLAN_PHASE[planPhase(p, now)];
  const left = p.parts.filter(
    (x) => x.state === "planned" || x.state === "dispatching",
  );
  const h = p.holder;
  const live = p.status === "active" || p.status === "paused";
  const extra = extraLabel(extraOf(p.params));
  const nextAt =
    live && nextIdx >= 0 && projected[nextIdx] !== null
      ? projected[nextIdx]!
      : null;

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-2"
      >
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-[14px] font-medium"
            title={p.service_name}
          >
            {shortService(p.service_name)}
          </p>
          <p className="truncate text-[12.5px] text-muted" title={p.target}>
            {shortTarget(p.target)}
            {extra ? ` · ${extra}` : ""} · {nf(p.total_quantity)} ta
            {p.part_count > 1
              ? ` · ${sentParts.length}/${p.part_count} qism`
              : ""}
          </p>
        </div>
        <div className="hidden w-28 shrink-0 sm:block">
          <Progress
            value={submitted}
            total={p.total_quantity}
            label={`Yuborilgan: ${nf(submitted)} / ${nf(p.total_quantity)}`}
          />
          <p className="mt-1 text-right text-[11.5px] text-subtle tabular-nums">
            {nf(submitted)}/{nf(p.total_quantity)}
          </p>
        </div>
        <div className="hidden w-28 shrink-0 text-right text-[12px] leading-tight text-muted md:block">
          {nextAt ? (
            <>
              Keyingi
              <br />
              {nextAt <= now + 60_000
                ? "hozir"
                : formatShortDateTime(new Date(nextAt).toISOString())}
            </>
          ) : (
            formatShortDateTime(p.created_at)
          )}
        </div>
        <Badge tone={st.tone} dot>
          {st.label}
        </Badge>
        <Icon
          name="chevronDown"
          size={16}
          className={`shrink-0 text-subtle transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div className="space-y-3 border-t border-line bg-surface-2 px-3 py-3 text-sm">
          <p className="text-[12px] break-all text-muted">
            {p.origin === "queued" ? "Navbatdagi buyurtma" : "Reja"} ·{" "}
            {p.service_name} · ID {p.service_id} · {p.target}
          </p>
          {p.pause_reason && p.status === "paused" ? (
            <Notice tone="warning">{p.pause_reason}</Notice>
          ) : null}
          {waitingForQueue && p.status === "active" ? (
            <Notice tone="info">
              Oldingi buyurtma tugashini kutmoqda (shu xizmat va shu havolada
              {h
                ? ` #${h.provider_order_id ?? h.id.slice(0, 8)}${h.quantity ? `, ${nf(h.quantity)} ta` : ""}${h.status ? `, ${statusLabel(h.status).label}` : ""}`
                : " boshqa buyurtma"}
              ). NeoSMM bir havolaga bir xizmatdan bir vaqtda bitta buyurtma
              oladi.
            </Notice>
          ) : null}

          <div className="grid gap-x-5 gap-y-1 text-[12.5px] sm:grid-cols-2">
            <span>
              Reja: <b>{nf(p.total_quantity)}</b> ta, {p.part_count} qism
              {p.part_count > 1
                ? ` · ${Math.round(p.window_seconds / 3600)} soat oralig‘ida`
                : ""}
            </span>
            <span>
              Yuborilgan: {nf(submitted)} ta · {sentParts.length}/{p.part_count}{" "}
              qism
              {live && left.length
                ? ` · qolgan ${left.length} qism (${nf(left.reduce((n, x) => n + x.quantity, 0))} ta)`
                : ""}
            </span>
            <span>
              Provayder: bajarilgan {nf(reportedDone)}
              {reportedLeft ? ` · qoldi ${nf(reportedLeft)}` : ""}
              {unknownProgress
                ? ` · ${nf(unknownProgress)} ta hali ma’lum emas`
                : ""}
            </span>
            <span>
              Taxminiy: {formatSom(p.estimate, p.currency)} · Yechilgan:{" "}
              {charged ? formatSom(charged, p.currency) : "—"}
              {uncharged && sentParts.length
                ? ` (${uncharged} tasida hali yo‘q)`
                : ""}
            </span>
            {live && nextIdx >= 0 && lastProjected && p.part_count > 1 ? (
              <span>
                Oxirgi qism taxminan:{" "}
                {formatShortDateTime(new Date(lastProjected).toISOString())}
              </span>
            ) : null}
          </div>

          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-left text-[12.5px]">
              <tbody>
                {p.parts.map((x, i) => {
                  const o = orderOf(x.order_id);
                  const s =
                    o?.state === "accepted" ? statusLabel(o.status) : null;
                  return (
                    <tr
                      key={x.part_index}
                      className="border-t border-line align-top first:border-t-0"
                    >
                      <td className="px-3 py-1.5 text-muted">
                        {x.part_index + 1}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">
                        {nf(x.quantity)}
                      </td>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        {o?.submitted_at
                          ? formatShortDateTime(o.submitted_at)
                          : projected[i] !== null && live
                            ? `≈ ${formatShortDateTime(new Date(projected[i]!).toISOString())}`
                            : formatShortDateTime(x.planned_at)}
                      </td>
                      <td className="px-3 py-1.5">
                        <span className="font-medium">
                          {PART_STATE[x.state] ?? x.state}
                        </span>
                        {o?.provider_order_id ? (
                          <span className="text-muted">
                            {" "}
                            · #{o.provider_order_id}
                          </span>
                        ) : null}
                        {s ? (
                          <span className="text-muted"> · {s.label}</span>
                        ) : null}
                        {o?.remains &&
                        o.remains !== "0" &&
                        !isFinal(o.status) ? (
                          <span className="text-muted">
                            {" "}
                            · qoldi {o.remains}
                          </span>
                        ) : null}
                        {x.note && x.state !== "sent" ? (
                          <span className="block text-[12px] text-muted">
                            {x.note}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              onClick={onRepeat}
              icon={<Icon name="rotateCcw" size={15} />}
            >
              Qayta yuborish
            </Button>
            {live ? (
              p.status === "active" ? (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => onControl(p.id, "pause")}
                  icon={<Icon name="pause" size={15} />}
                >
                  Pauza
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => onControl(p.id, "resume")}
                >
                  Davom ettirish
                </Button>
              )
            ) : null}
            {live &&
            p.parts.some((x) =>
              ["planned", "dispatching", "rejected", "not_placed"].includes(
                x.state,
              ),
            ) ? (
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => onControl(p.id, "cancel")}
              >
                Qolganini bekor qilish
              </Button>
            ) : null}
          </div>
          {message ? (
            <p className="text-[12.5px] text-muted">{message}</p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
