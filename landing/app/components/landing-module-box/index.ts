export interface LandingModuleBoxProps {
  label: string;
  title: string;
  state?: string;
  stateTone?: 'accent' | 'warning';
  /** Adds the corner brackets (Orbit "active block"). */
  active?: boolean;
}

export { default as LandingModuleBox } from './LandingModuleBox.vue';
