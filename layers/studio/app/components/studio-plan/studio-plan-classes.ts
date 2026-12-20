import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';

export const planLabelClass = 'font-mono text-label uppercase text-on-surface-dim';
export const planCaptionClass = 'font-sans text-body-x-sm text-on-surface-dim';
export const planGroupClass = 'flex flex-col gap-xxx-sm';

/** Outlined action button (add, remove). */
export const planButtonClass = cn(
  'font-sans text-body-sm text-on-surface h-control px-x-sm border border-line bg-transparent transition-colors duration-short hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:border-dashed disabled:text-on-surface-dim disabled:hover:border-line disabled:hover:text-on-surface-dim',
  inspectorFocusRingClass,
);

/** Segment of a button group. */
export const planSegmentClass = (active: boolean) =>
  cn(
    'font-sans text-body-sm h-control px-x-sm flex-1 border transition-colors duration-short',
    inspectorFocusRingClass,
    active
      ? 'border-accent text-accent'
      : 'border-line text-on-surface-dim hover:border-on-surface-dim hover:text-on-surface',
  );

/** Row of a list in the sidebar. */
export const planRowClass = (selected: boolean) =>
  cn(
    'h-row gap-xxx-sm px-xxx-sm flex w-full min-w-0 items-center justify-between text-left font-sans text-body-sm',
    'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
    selected ? 'bg-surface-container-high text-accent' : 'text-on-surface hover:bg-surface-container-high',
  );
