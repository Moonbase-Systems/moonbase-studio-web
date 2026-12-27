import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import { planButtonClass } from './studio-plan-classes';

/** "Back to auto": the one green fill of the desk (ui-design-rules: a fill only for Start / Resume). */
export const deckResumeClass = cn(
  'font-sans text-body-sm h-control px-md gap-xxx-sm inline-flex items-center bg-accent text-on-accent transition-colors duration-short hover:bg-accent-dim',
  inspectorFocusRingClass,
);

/** Outlined action that may be unavailable: `aria-disabled` keeps it in the Tab order and focused. */
export const deckActionClass = (enabled: boolean) =>
  cn(
    planButtonClass,
    'gap-xxx-sm inline-flex items-center',
    !enabled && 'cursor-not-allowed border-dashed text-on-surface-dim hover:border-line hover:text-on-surface-dim',
  );

/** A row of the track or the orbit (44 px as in the mock-up; no size token is this tall). */
export const deckLaneClass = (enabled: boolean) =>
  cn(
    'flex h-[4.4rem] w-full min-w-0 items-center border-t border-line text-left font-sans text-body-sm outline-none',
    'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
    enabled ? 'hover:bg-surface-container-high' : 'cursor-not-allowed',
  );
