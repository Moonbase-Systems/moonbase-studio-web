import type { AssetId, SourceId } from './ids.domain';
import type { CameraSource } from './sources/camera-source.domain';
import type { ScreenSource } from './sources/screen-source.domain';

export type { CameraSource, CameraSourceSettings } from './sources/camera-source.domain';
export type { ScreenCaptureTarget, ScreenSource, ScreenSourceSettings } from './sources/screen-source.domain';

export type SourceType = 'camera' | 'screen' | 'image' | 'video' | 'text' | 'shape' | 'audio' | 'browser' | 'animation';

export type AnimationMediaKind = 'gif' | 'video';

export type AnimationFormat = 'gif' | 'webp' | 'apng' | 'webm' | 'mp4';

export type AnimationPlaybackMode = 'once' | 'loop';

export type AnimationEndBehavior = 'hold' | 'reset' | 'hide' | 'stop';

export type AnimationPlaybackTrigger =
  | 'manual'
  | 'on-activate'
  | 'on-scene-start'
  | 'on-appear'
  | 'on-click'
  | 'after-delay'
  | 'interval';

export type SourceMetadata = {
  notes?: string;
};

type SourceBase = {
  id: SourceId;
  name: string;
  metadata?: SourceMetadata;
};

export type BrowserRefreshSettings = {
  intervalMs: number | null;
  refreshOnActivate: boolean;
  bypassCache: boolean;
};

/** One shared input for every browser layer that includes page audio. The browser can only hand over the tab mix. */
export const BROWSER_TAB_AUDIO_DEVICE_ID = 'moonbase:browser-tab';

export type BrowserSource = SourceBase & {
  type: 'browser';
  url: string;
  width: number;
  height: number;
  /** When true, this page contributes the tab's audio to one global channel. */
  audio?: boolean;
  refreshSettings: BrowserRefreshSettings;
};

export type ImageSource = SourceBase & {
  type: 'image';
  assetId: AssetId;
};

export type VideoSource = SourceBase & {
  type: 'video';
  assetId: AssetId;
  loop?: boolean;
};

export type TextSource = SourceBase & {
  type: 'text';
  content: string;
  typography?: Record<string, unknown>;
};

export type ShapeSource = SourceBase & {
  type: 'shape';
  shapeKind: string;
  fill?: string;
  stroke?: string;
};

export type AudioSource = SourceBase & {
  type: 'audio';
  assetId?: AssetId;
  deviceId?: string;
};

/** Scene-layer media playback (GIF/video), not scene enter/exit animations. */
export type AnimationSource = SourceBase & {
  type: 'animation';
  mediaKind: AnimationMediaKind;
  format: AnimationFormat;
  assetId?: AssetId;
  startFrame: number;
  startOffsetMs: number;
  startPositionMs: number;
  durationMs: number | null;
  trigger: AnimationPlaybackTrigger;
  intervalMs: number | null;
  playbackMode: AnimationPlaybackMode;
  repeatCount: number | null;
  playbackRate: number;
  pauseOnHide: boolean;
  resetOnSceneStart: boolean;
  endBehavior: AnimationEndBehavior;
  /** Not read by Bridge or by Studio's sound. The sound of a video is a mixer channel (`isVisualSoundSource`). */
  volume: number;
};

/**
 * A source whose file can carry a sound track: an MP4 or WebM layer. It may have a mixer channel
 * of its own, and that channel is the whole of its sound. GIF, WebP and APNG never have one.
 */
export const isVisualSoundSource = (source: Source): boolean =>
  source.type === 'video' || (source.type === 'animation' && source.mediaKind === 'video');

/**
 * A source whose layer may have a mixer channel of its own: a video, or a web page, whose sound only
 * Bridge can put on Program (`browser_audio`).
 */
export const hasOwnSoundChannel = (source: Source): boolean => isVisualSoundSource(source) || source.type === 'browser';

export const defaultAnimationFormat = (mediaKind: AnimationMediaKind): AnimationFormat =>
  mediaKind === 'video' ? 'mp4' : 'gif';

export const createDefaultAnimationSourceFields = (
  mediaKind: AnimationMediaKind = 'gif',
): Omit<AnimationSource, 'id' | 'name' | 'type' | 'metadata'> => ({
  mediaKind,
  format: defaultAnimationFormat(mediaKind),
  startFrame: 0,
  startOffsetMs: 0,
  startPositionMs: 0,
  durationMs: null,
  trigger: 'manual',
  intervalMs: null,
  playbackMode: 'once',
  repeatCount: 1,
  playbackRate: 1,
  pauseOnHide: true,
  resetOnSceneStart: false,
  endBehavior: 'hold',
  volume: 1,
});

export type Source =
  | BrowserSource
  | CameraSource
  | ScreenSource
  | ImageSource
  | VideoSource
  | TextSource
  | ShapeSource
  | AudioSource
  | AnimationSource;
