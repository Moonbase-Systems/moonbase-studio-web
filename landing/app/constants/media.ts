import type { LandingMediaId, LandingMediaSource } from '../models/landing-media.domain';

/* Part D adds the video sources. */
export const LANDING_MEDIA = {
  separation: { poster: '/posters/separation.jpg', width: 1184, height: 900 },
  engine: { poster: '/posters/engine.jpg', width: 1600, height: 900 },
  translunar: { poster: '/posters/translunar.jpg', width: 1600, height: 900 },
  landing: { poster: '/posters/landing.jpg', width: 1600, height: 1066 },
} as const satisfies Record<LandingMediaId, LandingMediaSource>;
