import { type MaybeRefOrGetter, onScopeDispose, shallowReadonly, shallowRef, toValue, watch } from 'vue';

import { followTourAnchor, type TourAnchorTarget } from '../application/tour-anchor';
import { createBrowserTourAnchorPage } from '../infrastructure/browser-tour-anchor-page';
import type { TourStep } from '../models/tour.domain';

/**
 * The element a step points at and its place, kept up to date while the scope lives: the one of `anchor`,
 * and while that cannot be seen, the one of `fallbackAnchor`. `null` without either. Observes the page only
 * for a step with an anchor.
 */
export function useTourAnchor(step: MaybeRefOrGetter<Pick<TourStep, 'anchor' | 'fallbackAnchor'> | null>) {
  const target = shallowRef<TourAnchorTarget | null>(null);
  let stop: (() => void) | null = null;

  watch(
    [() => toValue(step)?.anchor, () => toValue(step)?.fallbackAnchor],
    (names) => {
      stop?.();
      stop = null;
      target.value = null;
      const anchors = names.filter((name) => name !== undefined);
      if (anchors.length > 0 && !import.meta.server) {
        stop = followTourAnchor(anchors, createBrowserTourAnchorPage(), (next) => {
          target.value = next;
        });
      }
    },
    // The step may name an element that appears together with it.
    { immediate: true, flush: 'post' },
  );

  onScopeDispose(() => stop?.());

  return shallowReadonly(target);
}
