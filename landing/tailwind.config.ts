import type { Config } from 'tailwindcss';

/**
 * Fonts, colors and scales come from the moonbase-core layer (Orbit design system).
 * Keep app-level overrides out of here so the core stays the single source.
 */
export default {
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      /* Marketing sizes of the public site only; everything else comes from the core. */
      fontSize: {
        'landing-hero': ['4.4rem', { lineHeight: '4.6rem', letterSpacing: '-0.03em', fontWeight: '300' }],
        'landing-hero-lg': [
          'clamp(4.4rem, 5.6vw, 8rem)',
          { lineHeight: '1', letterSpacing: '-0.03em', fontWeight: '300' },
        ],
        'landing-heading': ['3.4rem', { lineHeight: '3.8rem', letterSpacing: '-0.02em', fontWeight: '300' }],
        'landing-heading-lg': [
          'clamp(3.6rem, 4.4vw, 6rem)',
          { lineHeight: '1.08', letterSpacing: '-0.02em', fontWeight: '300' },
        ],
        'landing-heading-xl': [
          'clamp(4rem, 5.4vw, 7.6rem)',
          { lineHeight: '1.08', letterSpacing: '-0.02em', fontWeight: '300' },
        ],
        'landing-statement': ['2.4rem', { lineHeight: '3rem', fontWeight: '300' }],
        'landing-statement-lg': ['clamp(2.4rem, 3vw, 4rem)', { lineHeight: '1.15', fontWeight: '300' }],
        'landing-lead': ['2rem', { lineHeight: '3rem' }],
        'landing-metric': ['3.2rem', { lineHeight: '3.6rem', fontWeight: '300' }],
        'landing-metric-lg': ['4rem', { lineHeight: '4.4rem', fontWeight: '300' }],
      },
    },
  },
} satisfies Partial<Config>;
