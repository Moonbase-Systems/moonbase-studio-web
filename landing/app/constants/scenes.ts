/*
 * Anchors for the 3D scenes of the later parts:
 * F: hero-rocket, launch, system-rocket, separation; G: studio-layers; H: translunar; I: commander-dock.
 */
export const LANDING_SCENES = [
  'hero-rocket',
  'launch',
  'system-rocket',
  'studio-layers',
  'separation',
  'translunar',
  'commander-dock',
] as const;

export type LandingSceneId = (typeof LANDING_SCENES)[number];
