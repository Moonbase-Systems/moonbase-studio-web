import type { LandingMediaId } from '../../models/landing-media.domain';

export type LandingMediaPosition = 'center' | 'top' | 'bottom';

export interface LandingMediaProps {
  media: LandingMediaId;
  alt: string;
  position?: LandingMediaPosition;
  positionLg?: LandingMediaPosition;
}

export { default as LandingMedia } from './LandingMedia.vue';
