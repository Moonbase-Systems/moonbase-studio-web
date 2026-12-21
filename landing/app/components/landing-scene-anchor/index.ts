import type { LandingSceneId } from '../../constants/scenes';

export interface LandingSceneAnchorProps {
  scene: LandingSceneId;
  /** Rendered element. */
  as?: string;
}

export { default as LandingSceneAnchor } from './LandingSceneAnchor.vue';
