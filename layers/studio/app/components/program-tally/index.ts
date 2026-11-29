export interface ProgramTallyProps {
  /** Short word on the tally, for example `PGM` or `Na antenie`. */
  label: string;
  /** RTMP is live: the tally fills and its light pulses. */
  onAir?: boolean;
  /**
   * `chip`: outlined tag for the scene list and the preview corner.
   * `inline`: light and word without a box, for the top bar.
   */
  variant?: 'chip' | 'inline';
  /** Full sentence for the tooltip and screen readers. */
  title?: string;
}

export { default as ProgramTally } from './ProgramTally.vue';
