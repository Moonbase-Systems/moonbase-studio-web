import type { ScrollSceneContext } from '../models/motion.domain';

export type Motion = Pick<ScrollSceneContext, 'gsap' | 'ScrollTrigger'>;

let pending: Promise<Motion> | null = null;

const afterTwoFrames = (run: () => void) => requestAnimationFrame(() => requestAnimationFrame(run));

/*
 * A pin makes the page longer after the browser has already jumped to the hash. Jump again,
 * unless the visitor has moved the page in the meantime.
 */
const watchVisitor = () => {
  let moved = false;
  const events = ['wheel', 'touchmove', 'keydown'] as const;
  const onMove = () => {
    moved = true;
    stop();
  };
  const stop = () => events.forEach((name) => window.removeEventListener(name, onMove));
  events.forEach((name) => window.addEventListener(name, onMove, { passive: true }));

  return {
    stop,
    followHash: () => {
      if (moved || !window.location.hash) return;
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    },
  };
};

/* Runs after the callers of loadMotion have created their triggers. */
const settle = ({ ScrollTrigger }: Motion, visitor: ReturnType<typeof watchVisitor>) =>
  afterTwoFrames(() => {
    ScrollTrigger.refresh();
    visitor.followHash();
    void document.fonts.ready.then(() => {
      ScrollTrigger.refresh();
      visitor.followHash();
      visitor.stop();
    });
  });

export const loadMotion = (): Promise<Motion> => {
  if (pending) return pending;

  const visitor = watchVisitor();
  pending = import('./gsap').then(
    ({ gsap, ScrollTrigger }) => {
      const motion = { gsap, ScrollTrigger };
      settle(motion, visitor);
      return motion;
    },
    (error: unknown) => {
      pending = null;
      visitor.stop();
      throw error;
    },
  );
  return pending;
};

/*
 * For a scene that starts after the page has settled (the window crossed a breakpoint): its
 * triggers were created last, so a pin among them has to be sorted back above the ones below it.
 */
export const refreshLateTriggers = ({ ScrollTrigger }: Motion) =>
  afterTwoFrames(() => {
    ScrollTrigger.sort();
    ScrollTrigger.refresh();
  });
