export interface LandingSectionIntroProps {
  label: string;
  title: string;
  text: string;
  headingId: string;
  /** State word next to the label, e.g. "Coming soon". */
  state?: string;
  textWidth?: 'default' | 'wide';
}

export { default as LandingSectionIntro } from './LandingSectionIntro.vue';
