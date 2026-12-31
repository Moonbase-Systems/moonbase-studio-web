import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import { optionTextActionClass } from '../../../../studio/app/components/studio-top-bar/studio-option-classes';

/** A quiet action in a row of text. */
export const textActionClass = cn(
  optionTextActionClass,
  'disabled:cursor-not-allowed disabled:text-on-surface-dim disabled:hover:text-on-surface-dim',
);

/** The parts of the picture of the set: a line around the module, and its controls inside. */
export const moduleClass = 'gap-x-sm p-x-sm border-line relative flex shrink-0 flex-col border';

/** The fault or the state of a module, under its name. It wraps instead of widening the module. */
export const warningClass = 'text-label text-warning w-0 min-w-full font-mono uppercase';

export const controlClass = (state: {
  selected: boolean;
  touched: boolean;
  onProgram: boolean;
  active: boolean;
  disabled: boolean;
  warning: boolean;
}) =>
  cn(
    'group relative flex min-w-0 flex-col items-center justify-center gap-tiny overflow-visible border bg-surface-container px-px py-xxx-sm text-center transition-colors duration-short',
    inspectorFocusRingClass,
    state.disabled ? 'border-dashed border-line text-on-surface-dim' : 'border-line text-on-surface',
    'hover:border-on-surface-dim',
    state.active && 'border-accent text-accent',
    state.warning && 'border-warning text-warning',
    state.onProgram && 'border-accent bg-accent text-on-accent',
    state.touched && 'border-accent',
  );
