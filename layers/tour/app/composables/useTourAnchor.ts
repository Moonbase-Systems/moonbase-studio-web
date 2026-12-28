import { type MaybeRefOrGetter, onScopeDispose, shallowReadonly, shallowRef, toValue, watch } from 'vue';

import { followTourAnchor, type TourAnchorTarget } from '../application/tour-anchor';
import { createBrowserTourAnchorPage } from '../infrastructure/browser-tour-anchor-page';

/**
 * The element of a `data-tour` anchor and its place, kept up to date while the scope lives. `null`
 * without an anchor, and while no such element can be seen. Observes the page only for an anchor.
 */
export function useTourAnchor(anchor: MaybeRefOrGetter<string | null | undefined>) {
  const target = shallowRef<TourAnchorTarget | null>(null);
  let stop: (() => void) | null = null;

  watch(
    () => toValue(anchor) ?? null,
    (name) => {
      stop?.();
      stop = null;
      target.value = null;
      if (name !== null && !import.meta.server) {
        stop = followTourAnchor(name, createBrowserTourAnchorPage(), (next) => {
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
