import type { LandingSceneId } from '../../constants/scenes';
import type { BridgeRelease } from '../../models/bridge-release.domain';

export interface LandingTransitionProps {
  media: 'separation' | 'translunar';
  scene: LandingSceneId;
  label: string;
  line: string;
  alt: string;
}

export interface LandingBridgeDownloadProps {
  release: BridgeRelease;
}

export { default as LandingBridge } from './LandingBridge.vue';
export { default as LandingBridgeDownload } from './LandingBridgeDownload.vue';
export { default as LandingCommander } from './LandingCommander.vue';
export { default as LandingFinale } from './LandingFinale.vue';
export { default as LandingHero } from './LandingHero.vue';
export { default as LandingLaunch } from './LandingLaunch.vue';
export { default as LandingStudio } from './LandingStudio.vue';
export { default as LandingSystem } from './LandingSystem.vue';
export { default as LandingTransition } from './LandingTransition.vue';
