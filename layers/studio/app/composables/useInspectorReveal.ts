import { nextTick, shallowRef, watch } from 'vue';

import type { InspectorRailId } from '../application/inspector-sections';

/** A part of Properties to bring on screen: a tab, and in the settings of a sound channel "Advanced". */
export type InspectorPart = { rail: InspectorRailId; advanced?: boolean };

const requested = shallowRef<InspectorPart | null>(null);

/**
 * Asks the inspector on screen to show a part. A selection made in the same moment counts: its inspector
 * appears first and then answers. The request is gone after that, so a later selection opens as usual.
 */
export function revealInspectorPart(part: InspectorPart): void {
  requested.value = part;
  void nextTick(() => {
    if (requested.value === part) {
      requested.value = null;
    }
  });
}

/** For the component that holds the part. `show` runs for a request, also one made just before it appeared. */
export function useInspectorReveal(show: (part: InspectorPart) => void): void {
  watch(
    requested,
    (part) => {
      if (part) {
        show(part);
      }
    },
    { immediate: true },
  );
}
