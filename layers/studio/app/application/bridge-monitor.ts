import type { Asset } from '../models/asset.domain';
import {
  type AudioSource,
  BROWSER_TAB_AUDIO_DEVICE_ID,
  isVisualSoundSource,
  type Source,
} from '../models/source.domain';
import { bridgeCanPlayAsset } from './bridge-asset-upload';
import type { BridgeConnectionState } from './bridge-connection';

/**
 * Who plays the headphone monitor: this tab or Bridge (contract 1.7, `audio_monitor`).
 *
 * Bridge mixes microphones and, with `system_audio`, system sound itself, so the browser must not
 * play them again. With `overlay_sounds` it also plays overlay sounds and the audio files of file
 * sources it has (a local asset with a digest). Tab audio, files that exist only as a URL, and
 * everything Bridge does not play yet stay in the browser. Session state, never written to the
 * document.
 */
export type MonitorSplit = {
  player: 'bridge' | 'browser';
  /** Bridge captures system audio, so the browser leaves it out of the monitor. */
  systemAudio: boolean;
  /** Bridge plays overlay sounds, so the browser leaves them out of the monitor. */
  overlaySounds: boolean;
  /** Bridge mixes the sound of video layers (`visual_audio`), so the browser leaves it out. */
  visualAudio: boolean;
};

/**
 * Bridge closes its monitor after this long without a Studio. Studio gives up on Bridge after the
 * same time, so neither side plays over the other for long.
 */
export const MONITOR_HOLD_MS = 10_000;

export const initialMonitorSplit: MonitorSplit = {
  player: 'browser',
  systemAudio: false,
  overlaySounds: false,
  visualAudio: false,
};

const BRIDGE_SYSTEM_DEVICE_ID = 'system';

/**
 * The player after the connection went `from` to `to`, for the project `projectId` of this tab.
 *
 * - Not `connected` keeps the player through the short gaps a restart makes: a closed socket, a
 *   handshake, a first probe. A failed probe, an incompatible Bridge or `stopped` gives it to the
 *   browser. The page's first state (`offline`, attempt 0) is Bridge's: it is silent for the
 *   moment the first probe takes.
 * - `connected` is Bridge's only with `audio_monitor` and the project of this tab. Without a
 *   session yet it keeps the player.
 * - The flags follow Bridge's features while `connected` and stay as they were while it is down.
 */
export const nextMonitorSplit = (input: {
  previous: MonitorSplit;
  from: BridgeConnectionState;
  to: BridgeConnectionState;
  projectId: string | null;
}): MonitorSplit => {
  const { previous, from, to, projectId } = input;
  switch (to.status) {
    case 'stopped':
    case 'incompatible':
      return { ...previous, player: 'browser' };
    case 'offline': {
      if (from.status === 'stopped') {
        return { ...previous, player: 'bridge' };
      }
      if (from.status === 'incompatible' || (from.status === 'offline' && to.attempt > from.attempt)) {
        return { ...previous, player: 'browser' };
      }
      return previous;
    }
    case 'connecting':
    case 'handshaking':
      return previous;
    case 'connected': {
      const { features } = to.hello.capabilities;
      const flags = {
        systemAudio: features.includes('system_audio'),
        overlaySounds: features.includes('overlay_sounds'),
        visualAudio: features.includes('visual_audio'),
      };
      if (!features.includes('audio_monitor')) {
        return { ...flags, player: 'browser' };
      }
      if (to.session === null) {
        return { ...previous, ...flags };
      }
      return { ...flags, player: projectId !== null && to.session.projectId === projectId ? 'bridge' : 'browser' };
    }
  }
};

/**
 * Bridge, not the browser, monitors this source while `split` says Bridge plays. A film is
 * Bridge's only while `filmOnBridge`: Bridge proved it delivers the film's sound
 * (`film-sound-proof.ts`). Without that proof the browser plays it, so the film is never silent.
 */
export const sourceMonitorsOnBridge = (
  source: Source,
  split: MonitorSplit,
  assets: readonly Pick<Asset, 'id' | 'location' | 'metadata'>[] = [],
  filmOnBridge = false,
): boolean => {
  if (split.player !== 'bridge') {
    return false;
  }
  if (isVisualSoundSource(source)) {
    // The sound of a video layer is Bridge's only when it mixes it and can read the file itself.
    const assetId = source.type === 'video' || source.type === 'animation' ? source.assetId : undefined;
    return split.visualAudio && filmOnBridge && bridgeCanPlayAsset(assets.find((asset) => asset.id === assetId));
  }
  if (source.type !== 'audio') {
    return false;
  }
  const audio: AudioSource = source;
  if (audio.assetId) {
    // Bridge plays files with `overlay_sounds`, and only the ones it can take from Studio. Its
    // `deviceId` wins over `assetId`, so a source with both is not a file there: it stays as it was.
    return (
      !audio.deviceId && split.overlaySounds && bridgeCanPlayAsset(assets.find((asset) => asset.id === audio.assetId))
    );
  }
  if (!audio.deviceId || audio.deviceId === BROWSER_TAB_AUDIO_DEVICE_ID) {
    return false;
  }
  return audio.deviceId === BRIDGE_SYSTEM_DEVICE_ID ? split.systemAudio : true;
};

/**
 * The browser keeps the channel in its monitor unless Bridge monitors one of its sources. A
 * channel that mixes both kinds goes to Bridge only: the file or tab part is then missing in the
 * headphones, which beats hearing the microphone twice.
 */
export const channelMonitorsInBrowser = (
  sourceIds: readonly string[],
  sources: readonly Source[],
  split: MonitorSplit,
  assets: readonly Pick<Asset, 'id' | 'location' | 'metadata'>[] = [],
  filmOnBridge = false,
): boolean => {
  if (split.player !== 'bridge') {
    return true;
  }
  return !sources.some(
    (source) => sourceIds.includes(source.id) && sourceMonitorsOnBridge(source, split, assets, filmOnBridge),
  );
};
