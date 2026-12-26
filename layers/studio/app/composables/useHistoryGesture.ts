import { useStudioSessionStore } from '../store/studio-session.store';

/**
 * Makes the many changes of one drag (a scrub field, a color picker) one undo step.
 * `begin` is safe to call again, and a control that goes away ends its gesture.
 */
export function useHistoryGesture() {
  const store = useStudioSessionStore();
  let active = false;

  function begin() {
    if (!active) {
      active = true;
      store.beginGesture();
    }
  }

  function end() {
    if (active) {
      active = false;
      store.endGesture();
    }
  }

  onBeforeUnmount(end);

  return { begin, end };
}
