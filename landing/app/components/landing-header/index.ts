/** Text link of the header and the footer. The caller sets the display and the color. */
export const LANDING_NAV_LINK =
  'min-h-[4.4rem] min-w-[4.4rem] lg:min-w-0 items-center justify-center font-mono text-label uppercase hover:text-accent';

export const LANDING_NAV_SECTIONS = ['studio', 'bridge', 'commander'] as const;

export { default as LandingHeader } from './LandingHeader.vue';
export { default as LandingLanguageLink } from './LandingLanguageLink.vue';
