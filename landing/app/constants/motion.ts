export const MOTION_QUERIES = {
  desktop: '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
  mobile: '(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)',
} as const;

/** Length of the pinned launch, in heights of the window. */
export const LAUNCH_PIN_VIEWPORTS = 1.8;

/** Scroll after the pin in which the mission plan is uncovered, in heights of the window. */
export const LAUNCH_REVEAL_VIEWPORTS = 0.6;

/* Shared by the countdown and the 3D scene, so both fire at the same scroll position. */
export const LAUNCH_CUES = { ignition: 0.2, liftoff: 0.38, wipe: 0.72 } as const;
