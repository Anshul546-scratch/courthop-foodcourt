import type { DietaryType } from '@foodcourt/shared';

const CONFIG: Record<
  DietaryType,
  { label: string; border: string; dot: string; text: string }
> = {
  VEG: {
    label: 'Veg',
    border: 'border-emerald-600',
    dot: 'bg-emerald-600',
    text: 'text-emerald-700',
  },
  VEGAN: {
    label: 'Vegan',
    border: 'border-teal-600',
    dot: 'bg-teal-600',
    text: 'text-teal-700',
  },
  NON_VEG: {
    label: 'Non-Veg',
    border: 'border-rose-600',
    dot: 'bg-rose-600',
    text: 'text-rose-700',
  },
};

export function DietaryBadge({ type }: { type: DietaryType }) {
  const style = CONFIG[type];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${style.border}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      </span>
      <span className={style.text}>{style.label}</span>
    </span>
  );
}
