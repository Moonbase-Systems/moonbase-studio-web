import type { TourStepPhase, TourStepStatus } from '../models/tour.domain';

export type TourCardState = 'info' | 'waiting' | 'done' | 'unavailable';

/** What the card says about the step. The phase wins over a requirement that is gone once the action is done. */
export const tourCardState = (phase: TourStepPhase, available: boolean): TourCardState => {
  if (phase === 'done' || phase === 'just-done') {
    return 'done';
  }
  return available ? phase : 'unavailable';
};

/**
 * Whether the page around the card lets the user in. A step with an action leaves its element open until the
 * next step, also after the action: who still types there must not lose the focus. `null` is a step another
 * device shows: its action is done on that device, so the page stays blocked.
 */
export const tourSpotlightMode = (phase: TourStepPhase | null): 'block' | 'interact' =>
  phase === null || phase === 'info' ? 'block' : 'interact';

/**
 * The controls in the card, `null` without them. A step of another device whose element is not on screen has only its
 * label: controls without the text would not say what they are for.
 */
export const tourCardWidget = <T>(body: string | undefined, widget: T | null): T | null => (body ? widget : null);

/** Where a tour was left, for "step n of N". A step the tour no longer has: it opens from the start. */
export const tourPlace = (steps: readonly TourStepStatus[]): { n: number; total: number } => ({
  n: steps.find((step) => step.current)?.position ?? 1,
  total: steps.length,
});
