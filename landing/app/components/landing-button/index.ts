import { cva } from 'class-variance-authority';

export type LandingButtonVariant = 'primary' | 'secondary';
export type LandingButtonVisibility = 'always' | 'desktop' | 'mobile';

export interface LandingButtonProps {
  href: string;
  variant?: LandingButtonVariant;
  fullWidthOnMobile?: boolean;
  visibility?: LandingButtonVisibility;
  hreflang?: string;
  lang?: string;
}

/* The hover of the white button never turns its text green: that pair has no contrast. */
export const landingButtonVariants = cva('min-h-bar items-center justify-center border px-xx-lg text-body-md', {
  variants: {
    variant: {
      primary:
        'border-on-surface bg-on-surface text-on-surface-inverted hover:border-on-surface-dim hover:bg-on-surface-dim',
      secondary: 'border-on-surface bg-surface text-on-surface hover:border-accent hover:text-accent',
    },
    visibility: {
      always: 'inline-flex',
      desktop: 'hidden lg:inline-flex',
      mobile: 'inline-flex lg:hidden',
    },
    fullWidthOnMobile: {
      true: 'w-full lg:w-auto',
      false: '',
    },
  },
});

export { default as LandingButton } from './LandingButton.vue';
