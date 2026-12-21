import { MOTION_QUERIES } from '../constants/motion';
import type { MotionMode, ScrollSceneSetups } from '../models/motion.domain';
import { loadMotion, type Motion, refreshLateTriggers } from '../motion/load-motion';

/**
 * Runs the scroll animation of one element for the modes that match. GSAP is not downloaded
 * until one of them does, so reduced motion costs nothing.
 */
export const useScrollScene = (root: Readonly<Ref<HTMLElement | null>>, setups: ScrollSceneSetups): void => {
  const modes = Object.keys(setups) as MotionMode[];
  let queries: MediaQueryList[] = [];
  let media: ReturnType<Motion['gsap']['matchMedia']> | null = null;
  let disposed = false;

  const fail = (error: unknown) => {
    console.warn('The scroll scene did not start', error);
    media?.revert();
    media = null;
  };

  const start = async (late: boolean) => {
    try {
      const motion = await loadMotion();
      const element = root.value;
      if (disposed || !element) return;

      const { gsap, ScrollTrigger } = motion;
      media = gsap.matchMedia(element);
      for (const mode of modes) {
        media.add(MOTION_QUERIES[mode], () => {
          // Caught here: an error thrown through gsap would leave its context open.
          try {
            return setups[mode]?.({ gsap, ScrollTrigger, mode, root: element });
          } catch (error) {
            queueMicrotask(() => fail(error));
            return undefined;
          }
        });
      }
      if (late) refreshLateTriggers(motion);
    } catch (error) {
      fail(error);
    }
  };

  const stopWaiting = () => queries.forEach((query) => query.removeEventListener('change', onChange));

  function onChange() {
    if (!queries.some((query) => query.matches)) return;
    stopWaiting();
    void start(true);
  }

  onMounted(() => {
    queries = modes.map((mode) => window.matchMedia(MOTION_QUERIES[mode]));
    if (queries.some((query) => query.matches)) void start(false);
    else queries.forEach((query) => query.addEventListener('change', onChange));
  });

  onBeforeUnmount(() => {
    disposed = true;
    stopWaiting();
    media?.revert();
    media = null;
  });
};
