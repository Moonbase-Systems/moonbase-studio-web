import type { AudioEffect } from './audio-effect.domain';
import type { AssetId, OverlaySoundId } from './ids.domain';

/** Same three positions as a channel strip. The bus does not grow extra send flags. */
export type OverlayMonitoringMode = 'off' | 'monitor' | 'monitor-and-output';

export type OverlayRestartPolicy = 'allow' | 'restart';

export type OverlaySceneChangePolicy = 'continue' | 'stop-all-overlay-sounds';

export const OVERLAY_FADER_DB_MIN = -60;
export const OVERLAY_FADER_DB_MAX = 12;
export const OVERLAY_VOLUME_DB_MIN = -24;
export const OVERLAY_VOLUME_DB_MAX = 12;
export const OVERLAY_PLAYBACK_RATE_MIN = 0.25;
export const OVERLAY_PLAYBACK_RATE_MAX = 4;
/** Voices of one sound that may play at once. A fixed safety limit, not a choice of the operator. */
export const OVERLAY_SOUND_VOICE_LIMIT = 4;
/** Voices on the whole overlay bus that may play at once. */
export const OVERLAY_BUS_VOICE_LIMIT = 16;

export type OverlaySound = {
  id: OverlaySoundId;
  name: string;
  assetId: AssetId;
  volumeDb: number;
  muted: boolean;
  loop: boolean;
  startTimeSec: number;
  endTimeSec?: number;
  playbackRate: number;
  restartPolicy: OverlayRestartPolicy;
};

/**
 * Project-level overlay bus. Instances, buffers, and queues stay in the session.
 * The fader is in dB, unity at 0, like a channel fader.
 */
export type OverlayBus = {
  faderDb: number;
  muted: boolean;
  solo: boolean;
  monitoring: OverlayMonitoringMode;
  effects: AudioEffect[];
  sceneChangePolicy: OverlaySceneChangePolicy;
  sounds: OverlaySound[];
};

export const createDefaultOverlayBus = (): OverlayBus => ({
  faderDb: 0,
  muted: false,
  solo: false,
  monitoring: 'off',
  effects: [],
  sceneChangePolicy: 'continue',
  sounds: [],
});

export const createOverlaySound = (
  input: Pick<OverlaySound, 'id' | 'name' | 'assetId'> & Partial<Omit<OverlaySound, 'id' | 'name' | 'assetId'>>,
): OverlaySound => ({
  id: input.id,
  name: input.name,
  assetId: input.assetId,
  volumeDb: input.volumeDb ?? 0,
  muted: input.muted ?? false,
  loop: input.loop ?? false,
  startTimeSec: input.startTimeSec ?? 0,
  endTimeSec: input.endTimeSec,
  playbackRate: input.playbackRate ?? 1,
  restartPolicy: input.restartPolicy ?? 'allow',
});
