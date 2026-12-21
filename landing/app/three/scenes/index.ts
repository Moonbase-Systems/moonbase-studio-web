import type { LandingSceneFactory, StageMode } from '../types';
import { createHeroRocketScene } from './hero-rocket';
import { createLaunchScene } from './launch';
import { createSeparationScene } from './separation';
import { createSystemRocketScene } from './system-rocket';

/* The phone draws the hero only. */
export const STAGE_SCENES: Record<StageMode, LandingSceneFactory[]> = {
  viewport: [createHeroRocketScene, createLaunchScene, createSystemRocketScene, createSeparationScene],
  anchor: [createHeroRocketScene],
};
