/** Small shared UI for the compact Smm Api lists; the labels themselves live in lib/neosmm/labels. */
export { extraLabel, nf, shortService, shortTarget } from '@/lib/neosmm/labels';

export function Progress({ value, total, label }: { value: number; total: number; label?: string }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((value / total) * 100))) : 0;
  return (
    <div className="w-full" title={label ?? `${pct}%`}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
