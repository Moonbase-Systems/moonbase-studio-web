import type { SourceId } from '../ids.domain';
import type { SceneElementBase } from './scene-element-base.domain';
import { createDefaultVisualFitSettings, type VisualFitSettings } from './visual-element-settings.domain';

export type VideoElementSettings = VisualFitSettings & {
  loop: boolean;
  autoplay: boolean;
  restartOnSceneActivate: boolean;
  playbackRate: number;
  /** Not read by Bridge or by Studio's sound. The sound of a video is a mixer channel (`isVisualSoundSource`). */
  muted: boolean;
  /** Not read by Bridge or by Studio's sound. Use the fader of the layer's channel. */
  volume: number;
  startTime: number;
  endTime: number | null;
};

export type VideoElement = SceneElementBase & {
  type: 'video';
  sourceId: SourceId;
  settings: VideoElementSettings;
};

export const createDefaultVideoElementSettings = (sourceLoop?: boolean): VideoElementSettings => ({
  ...createDefaultVisualFitSettings(),
  loop: sourceLoop ?? false,
  autoplay: true,
  restartOnSceneActivate: false,
  playbackRate: 1,
  muted: false,
  volume: 1,
  startTime: 0,
  endTime: null,
});
