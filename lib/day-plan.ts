import type { BadgeTone } from '@/components/ui/Badge';

/** Kun rejasidagi ish turlari — bazadagi day_plan_items.kind bilan bir xil. */
export const DAY_PLAN_KINDS = ['syomka', 'montaj', 'post', 'uchrashuv', 'boshqa'] as const;
export type DayPlanKind = (typeof DAY_PLAN_KINDS)[number];

export const DAY_PLAN_KIND: Record<DayPlanKind, { label: string; tone: BadgeTone }> = {
  syomka: { label: 'Syomka', tone: 'accent' },
  montaj: { label: 'Montaj', tone: 'violet' },
  post: { label: 'Post', tone: 'info' },
  uchrashuv: { label: 'Uchrashuv', tone: 'warning' },
  boshqa: { label: 'Boshqa', tone: 'neutral' },
};

export const dayPlanKind = (kind: string) => DAY_PLAN_KIND[kind as DayPlanKind] ?? DAY_PLAN_KIND.boshqa;
