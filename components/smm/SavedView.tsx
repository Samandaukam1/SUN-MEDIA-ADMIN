"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import {
  smmSaved,
  smmSavedUpdate,
  type SavedService,
} from "@/lib/actions/smm-plans";
import { formatShortDateTime } from "@/lib/time";

import { extraLabel, nf, shortService, shortTarget } from "./compact";
import { RepeatDialog, type RepeatSource } from "./RepeatDialog";

const fromSaved = (s: SavedService): RepeatSource => ({
  serviceId: s.service_id,
  serviceName: s.service_name,
  target: s.target,
  profileId: s.profile_id,
  extra: s.extra,
  total: s.last_total,
  windowHours: s.last_window_hours,
  parts: s.last_parts,
  title:
    s.label ?? `${shortService(s.service_name)} → ${shortTarget(s.target)}`,
});

/**
 * "Saqlanganlar": every service given here once (video views, poll votes, comments…) is kept with its link and the
 * last amount. "Qayta yuborish" asks only the amount and the time.
 */
export function SavedView({
  initial,
  error: initialError,
}: {
  initial: SavedService[];
  error: string | null;
}) {
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState(initialError);
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState<string>("");
  const [repeat, setRepeat] = useState<RepeatSource | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = async () => {
    const r = await smmSaved().catch(() => null);
    if (!r) return setError("Yangilab bo‘lmadi.");
    setSaved(r.saved);
    setError(r.ok ? null : r.message);
  };

  const platforms = useMemo(
    () => [...new Set(saved.map((s) => s.platform ?? "Boshqa"))].sort(),
    [saved],
  );
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return saved.filter(
      (s) =>
        (!platform || (s.platform ?? "Boshqa") === platform) &&
        (!t ||
          s.service_name.toLowerCase().includes(t) ||
          s.target.toLowerCase().includes(t) ||
          (s.label ?? "").toLowerCase().includes(t) ||
          String(s.service_id) === t),
    );
  }, [saved, q, platform]);

  const update = async (
    s: SavedService,
    patch: { pinned?: boolean; label?: string | null; hidden?: boolean },
  ) => {
    setSaved((all) =>
      patch.hidden
        ? all.filter((x) => x.id !== s.id)
        : all.map((x) =>
            x.id === s.id
              ? {
                  ...x,
                  ...("pinned" in patch ? { pinned: !!patch.pinned } : {}),
                  ...("label" in patch ? { label: patch.label ?? null } : {}),
                }
              : x,
          ),
    );
    const r = await smmSavedUpdate(s.id, patch).catch(() => ({
      ok: false,
      message: "Saqlab bo‘lmadi.",
    }));
    setMsg(r.message);
    if (!r.ok || patch.pinned !== undefined) void reload();
  };

  const chip = (on: boolean) =>
    `h-8 shrink-0 rounded-full border px-3 text-[13px] font-medium ${on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted hover:text-ink"}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Qidirish: xizmat, havola, nom…"
          aria-label="Saqlanganlardan qidirish"
          className="h-9 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm sm:w-auto sm:max-w-xs sm:flex-1"
        />
        <div className="flex w-full gap-1.5 overflow-x-auto sm:w-auto">
          <button
            type="button"
            className={chip(!platform)}
            onClick={() => setPlatform("")}
          >
            Hammasi ({saved.length})
          </button>
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              className={chip(platform === p)}
              onClick={() => setPlatform(p)}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      {error ? <Notice tone="warning">{error}</Notice> : null}
      {msg ? <p className="text-[12.5px] text-muted">{msg}</p> : null}

      {list.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted">
          {saved.length
            ? "Topilmadi."
            : "Hali saqlangan xizmat yo‘q. “Xizmatlar”dan buyurtma bering — u shu yerda saqlanadi va keyin bitta tugma bilan qayta yuboriladi."}
        </Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {list.map((s) => {
            const extra = extraLabel(s.extra);
            return (
              <li
                key={s.id}
                className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <button
                    type="button"
                    onClick={() => void update(s, { pinned: !s.pinned })}
                    aria-label={s.pinned ? "Tepadan olish" : "Tepaga qadash"}
                    title={s.pinned ? "Tepadan olish" : "Tepaga qadash"}
                    className={`mt-0.5 text-lg leading-none ${s.pinned ? "text-warning" : "text-subtle hover:text-ink"}`}
                  >
                    {s.pinned ? "★" : "☆"}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-[14px] font-medium"
                      title={s.service_name}
                    >
                      {s.label ?? shortService(s.service_name)}
                    </p>
                    <p
                      className="truncate text-[12.5px] text-muted"
                      title={s.target}
                    >
                      {s.platform ? `${s.platform} · ` : ""}
                      {shortTarget(s.target)}
                      {extra ? ` · ${extra}` : ""}
                    </p>
                    <p className="truncate text-[12px] text-subtle">
                      Oxirgi: {s.last_total ? `${nf(s.last_total)} ta` : "—"}
                      {s.last_parts && s.last_parts > 1
                        ? ` · ${s.last_parts} qism, ${nf(Number(s.last_window_hours ?? 0))} soat`
                        : ""}{" "}
                      · {s.use_count} marta ·{" "}
                      {formatShortDateTime(s.last_used_at)}
                    </p>
                  </div>
                  {s.active ? (
                    <Link href="/smm-api?bolim=rejalar" className="shrink-0">
                      <Badge
                        tone={s.active.status === "paused" ? "warning" : "info"}
                        dot
                      >
                        {s.active.status === "paused"
                          ? "Pauzada"
                          : "Yuborilmoqda"}{" "}
                        {s.active.parts > 1
                          ? `${s.active.sent}/${s.active.parts}`
                          : ""}
                      </Badge>
                    </Link>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center justify-end gap-1">
                  <Button
                    onClick={() => setRepeat(fromSaved(s))}
                    icon={<Icon name="rotateCcw" size={15} />}
                  >
                    Qayta yuborish
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label="Nom berish"
                    title="Nom berish"
                    onClick={() => {
                      const name = window.prompt(
                        "Qisqa nom (masalan: “Reels ko‘rish — Dentique”). Bo‘sh — xizmat nomi.",
                        s.label ?? "",
                      );
                      if (name !== null) void update(s, { label: name });
                    }}
                    icon={<Icon name="edit" size={15} />}
                  />
                  <Button
                    variant="ghost"
                    aria-label="Ro‘yxatdan olish"
                    title="Ro‘yxatdan olish"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Saqlanganlardan olinsinmi? Buyurtmalar tarixi saqlanadi; xizmat yana berilsa qaytib chiqadi.",
                        )
                      )
                        void update(s, { hidden: true });
                    }}
                    icon={<Icon name="x" size={15} />}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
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
