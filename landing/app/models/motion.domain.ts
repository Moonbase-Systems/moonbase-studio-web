import type { gsap as Gsap } from 'gsap';
import type { ScrollTrigger as ScrollTriggerPlugin } from 'gsap/ScrollTrigger';

export type MotionMode = 'desktop' | 'mobile';

export type ScrollSceneContext = {
  gsap: typeof Gsap;
  ScrollTrigger: typeof ScrollTriggerPlugin;
  mode: MotionMode;
  root: HTMLElement;
};

/** Runs once for every time its mode starts to match; the returned function is the cleanup. */
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- a setup may return nothing at all
export type ScrollSceneSetup = (context: ScrollSceneContext) => void | (() => void);

export type ScrollSceneSetups = Partial<Record<MotionMode, ScrollSceneSetup>>;

export type SceneProgressKey =
  | 'launch'
  | 'launch-reveal'
  | 'system-rocket'
  | 'separation'
  | 'translunar'
  | 'studio-layers'
  | 'commander-dock';
