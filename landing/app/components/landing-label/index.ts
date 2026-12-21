export type LandingLabelTone = 'dim' | 'bright' | 'accent' | 'warning';

export interface LandingLabelProps {
  /** Rendered element. */
  as?: string;
  tone?: LandingLabelTone;
}

export { default as LandingLabel } from './LandingLabel.vue';
