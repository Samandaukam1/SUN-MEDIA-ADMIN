/** Short labels for the compact Smm Api lists (saved services, plans, orders) — pure, unit-tested. */

export const nf = (n: number) => n.toLocaleString('ru-RU');

/** "https://www.instagram.com/reel/DCx12/?igsh=…" → "instagram.com/reel/DCx12"; a profile link → "@name". */
export function shortTarget(target: string): string {
  const t = target.trim();
  if (!/^https?:\/\//i.test(t)) return t.startsWith('@') ? t : `@${t}`;
  try {
    const u = new URL(t);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    const path = u.pathname.replace(/\/+$/, '');
    const profile = /^\/([A-Za-z0-9._]{2,30})$/.exec(path);
    if (profile && /instagram\.com|tiktok\.com|threads\.(net|com)|t\.me/.test(host)) return `@${profile[1].replace(/^@/, '')}`;
    const s = `${host}${path}`;
    return s.length > 44 ? `${s.slice(0, 42)}…` : s;
  } catch {
    return t.slice(0, 44);
  }
}

/** Provider names are long ("Instagram Views | Max 10M | Instant…"): the first two segments carry the meaning. */
export function shortService(name: string): string {
  const parts = name.split(/\s*[|│]\s*/).filter(Boolean);
  const s = parts.slice(0, 2).join(' · ');
  return s.length > 70 ? `${s.slice(0, 68)}…` : s;
}

export function extraLabel(extra: Record<string, string> | null | undefined): string | null {
  if (!extra) return null;
  if (extra.answer_number) return `javob ${extra.answer_number}`;
  if (extra.hashtag) return extra.hashtag;
  if (extra.comments) return `${extra.comments.split('\n').filter((l) => l.trim()).length} ta izoh`;
  if (extra.usernames) return `${extra.usernames.split('\n').filter((l) => l.trim()).length} ta foydalanuvchi`;
  return null;
}
