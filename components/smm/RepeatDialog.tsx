'use client';

import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Notice } from '@/components/ui/Notice';
import { smmServiceInfo } from '@/lib/actions/smm-plans';
import { platformOf, type Service } from '@/lib/neosmm/catalog';
import { formatSom } from '@/lib/neosmm/decimal';
import { parseTarget } from '@/lib/neosmm/targets';

import { ACCOUNT_REQUIRED, AccountPicker, accountId, accountMissing } from './AccountPicker';
import { SplitPlanner } from './SplitPlanner';

/** What a repeat starts from: a saved service, a plan or an order (service + target + its extras + last amounts). */
export type RepeatSource = {
  serviceId: number;
  serviceName: string;
  target: string;
  profileId: string | null;
  extra: Record<string, string>;
  total: number | null;
  windowHours: number | null;
  parts: number | null;
  title?: string | null;
};

type Info = { service: Service; health: { label: string; reason: string | null; orderable: boolean }; rateUnit: number | null };

/** "Qayta yuborish": the same service on the same target — only the amount and the time are chosen again. */
export function RepeatDialog({ source, onClose, onDone }: { source: RepeatSource; onClose: () => void; onDone?: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The account a post / reels repeat goes out with: the one it had (changeable here), or asked for if it had none.
  const [account, setAccount] = useState<{ value: string; autoFor: string | null }>({ value: source.profileId ?? '', autoFor: null });

  useEffect(() => {
    let live = true;
    smmServiceInfo(source.serviceId).then(
      (r) => live && (r.ok ? setInfo({ service: r.service, health: r.health, rateUnit: r.rateUnit }) : setError(r.message)),
      () => live && setError('Xizmat ma’lumotini olib bo‘lmadi. Internetni tekshiring.'),
    );
    return () => {
      live = false;
    };
  }, [source.serviceId]);

  const link = info ? parseTarget(source.target, platformOf(info.service)) : null;
  const askAccount = link?.platform === 'Instagram' && link.kind === 'post' ? link : null;

  return (
    <Dialog open onClose={onClose} title="Qayta yuborish" description={source.title || source.serviceName} size="lg">
      {error ? (
        <div className="space-y-4">
          <Notice tone="warning">{error}</Notice>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Yopish
            </Button>
          </div>
        </div>
      ) : !info ? (
        <p className="py-6 text-center text-sm text-muted">Xizmatning joriy narxi va chegaralari tekshirilmoqda…</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            <Badge tone={info.health.orderable ? 'success' : 'danger'} dot>
              {info.health.label}
            </Badge>
            <span>ID {info.service.id}</span>
            <span>
              · {formatSom(info.service.rate)}
              {info.rateUnit ? ` / ${info.rateUnit.toLocaleString('ru-RU')} ta` : ''}
            </span>
            <span>
              · {info.service.min?.toLocaleString('ru-RU') ?? '?'}–{info.service.max?.toLocaleString('ru-RU') ?? '?'}
            </span>
          </div>
          {!info.health.orderable ? <Notice tone="danger">{info.health.reason ?? 'Bu xizmat hozir buyurtma qabul qilmaydi.'}</Notice> : null}
          <SplitPlanner
            service={info.service}
            link={source.target}
            profileId={askAccount ? accountId(account.value) : source.profileId}
            reviewBlock={askAccount && accountMissing(account.value) ? ACCOUNT_REQUIRED : null}
            targetField={
              askAccount ? (
                <div className="space-y-3">
                  <p className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-[13px] break-all">
                    <span className="text-muted">Havola: </span>
                    {source.target}
                  </p>
                  <AccountPicker targetKey={askAccount.key} value={account.value} autoFor={account.autoFor} onChange={(value, autoFor) => setAccount({ value, autoFor })} />
                </div>
              ) : null
            }
            initial={{ total: source.total, windowHours: source.windowHours, parts: source.parts, extra: source.extra }}
            onClose={onClose}
            onDone={onDone}
          />
        </div>
      )}
    </Dialog>
  );
}
