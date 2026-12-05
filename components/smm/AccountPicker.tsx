'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { SelectInput, TextInput } from '@/components/ui/Inputs';
import { smmProfileEnsure, smmProfileList, smmTargets } from '@/lib/actions/smm-plans';

type Profile = { id: string; username: string; display_name: string | null };

const NONE = 'none';
const NEW = 'new';

/** The profile card id of the picker's value; null for "no account" or no choice yet. */
export const accountId = (value: string) => (value && value !== NONE && value !== NEW ? value : null);
/** No account chosen yet (an explicit "Akkauntsiz" counts as a choice). */
export const accountMissing = (value: string) => !value || value === NEW;
export const ACCOUNT_REQUIRED = 'Akkauntni tanlang — Google Sheets’dagi PROJECT shu akkauntdan aniqlanadi.';

/**
 * Which account a post / reels order is for: a post link never names its profile, so the owner picks it — a profile
 * card, a new card by its username, or explicitly none. The sheet finds the PROJECT from this account's username.
 * A video ordered before with an account gets that account again (until the owner picks another). `autoFor` — the link
 * the value was picked for automatically (null: the owner's own choice) — is kept by the parent next to the value, so
 * the picker can be unmounted (review, mode switch, a cleared link) without an automatic pick sticking to another link.
 */
export function AccountPicker({
  targetKey,
  value,
  autoFor,
  onChange,
}: {
  targetKey: string;
  value: string;
  autoFor: string | null;
  onChange: (value: string, autoFor: string | null) => void;
}) {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [recent, setRecent] = useState<{ target_key: string; profile_id: string | null }[] | null>(null);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    smmProfileList().then(
      (p) => live && setProfiles(p),
      () => live && setProfiles([]),
    );
    smmTargets().then(
      (r) => live && setRecent(r),
      () => live && setRecent([]),
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!profiles || !recent) return;
    const known = recent.find((r) => r.target_key === targetKey)?.profile_id ?? null;
    const usable = known && profiles.some((p) => p.id === known) ? known : null;
    // The link changed after an automatic pick: pick again for the new link, or leave it to the owner.
    if (autoFor && autoFor !== targetKey) onChange(usable ?? '', usable ? targetKey : null);
    else if (!value && usable) onChange(usable, targetKey);
  }, [targetKey, recent, profiles, value, autoFor, onChange]);

  const pick = (v: string) => {
    setError(null);
    onChange(v, null);
  };

  const add = async () => {
    if (busy || !username.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await smmProfileEnsure(username);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setProfiles((list) => [...(list ?? []).filter((p) => p.id !== r.profile.id), r.profile].sort((a, b) => a.username.localeCompare(b.username)));
      setUsername('');
      pick(r.profile.id);
    } catch {
      setError('Saqlab bo‘lmadi. Internetni tekshiring.');
    } finally {
      setBusy(false);
    }
  };

  const auto = !!value && autoFor === targetKey;
  return (
    <div className="space-y-2">
      <SelectInput
        label="Akkaunt"
        required
        value={value}
        onChange={(e) => pick(e.target.value)}
        hint={auto ? 'Bu video avval shu akkaunt bilan berilgan.' : 'Google Sheets’dagi PROJECT shu akkauntdan aniqlanadi.'}
      >
        <option value="" disabled>
          {profiles ? 'Akkauntni tanlang' : 'Yuklanmoqda…'}
        </option>
        {(profiles ?? []).map((p) => (
          <option key={p.id} value={p.id}>
            @{p.username}
            {p.display_name ? ` — ${p.display_name}` : ''}
          </option>
        ))}
        <option value={NEW}>+ Yangi akkaunt qo‘shish</option>
        <option value={NONE}>Akkauntsiz (Sheets’da PROJECT bo‘sh qoladi)</option>
      </SelectInput>
      {value === NEW ? (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              label="Instagram username"
              placeholder="@akkaunt"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                void add();
              }}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          <Button type="button" onClick={() => void add()} loading={busy} disabled={!username.trim()}>
            Qo‘shish
          </Button>
        </div>
      ) : null}
      {error ? <p className="text-[12.5px] text-danger">{error}</p> : null}
    </div>
  );
}
