import {
  type AudioChannel,
  channelAudibleInScene,
  enabledChannelIdsInScene,
  LEVEL_FLOOR_DB,
} from '../models/audio.domain';
import type { AudioLevels as BridgeAudioLevels } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';

export type AudioLevelReading = {
  rmsDb: number;
  peakDb: number;
};

export type AudioLevels = {
  channels: Record<string, AudioLevelReading>;
  master: AudioLevelReading;
  overlay: AudioLevelReading;
  reductions: Record<string, number>;
  chainError: string | null;
  /** Who measured the channels and the master. */
  origin: 'browser' | 'bridge';
  /** Bridge mixes, but sent no reading for `LEVELS_STALE_MS`. */
  stale: boolean;
  /**
   * Channels whose meter is the browser's reading of a film that Bridge does not deliver. It is a
   * preview: that sound is in the headphones, not on Program.
   */
  preview: string[];
};

export const PEAK_HOLD_MS = 800;
export const LEVELS_STALE_MS = 500;

/** One frame of the browser's animation loop. The ballistics are defined per frame at 60 Hz. */
const FRAME_MS = 1000 / 60;
const RISE_KEEP = 0.35;
const FALL_KEEP = 0.82;
/** A reading this close to the target is the target, so a meter comes to rest exactly. */
const SNAP_DB = 0.05;
const MAX_STEP_MS = 1000;

export type MeterState = AudioLevelReading & { peakAt: number; at: number };

const floorReading = (): AudioLevelReading => ({ rmsDb: LEVEL_FLOOR_DB, peakDb: LEVEL_FLOOR_DB });

export const emptyAudioLevels = (): AudioLevels => ({
  channels: {},
  master: floorReading(),
  overlay: floorReading(),
  reductions: {},
  chainError: null,
  origin: 'browser',
  stale: false,
  preview: [],
});

/**
 * Moves a meter towards `reading`: fast up, slow down, and a peak held for `PEAK_HOLD_MS`.
 * The smoothing is a function of the time since the last step, so a reading every 66.7 ms gives
 * the numbers of four steps at 60 Hz.
 */
export const stepMeter = (previous: MeterState | undefined, reading: AudioLevelReading, now: number): MeterState => {
  const before = previous ?? { rmsDb: LEVEL_FLOOR_DB, peakDb: LEVEL_FLOOR_DB, peakAt: 0, at: now };
  const elapsed = previous ? Math.min(MAX_STEP_MS, Math.max(0, now - previous.at)) : FRAME_MS;
  const keep = (reading.rmsDb > before.rmsDb ? RISE_KEEP : FALL_KEEP) ** (elapsed / FRAME_MS);
  let rmsDb = before.rmsDb * keep + reading.rmsDb * (1 - keep);
  if (Math.abs(rmsDb - reading.rmsDb) < SNAP_DB) {
    rmsDb = reading.rmsDb;
  }
  const holdExpired = now - before.peakAt > PEAK_HOLD_MS;
  const peakDb = reading.peakDb >= before.peakDb || holdExpired ? reading.peakDb : before.peakDb;
  const peakAt = reading.peakDb >= before.peakDb ? now : before.peakAt;
  return { rmsDb, peakDb, peakAt, at: now };
};

/** What Bridge's `audio.levels` became: a smoothed meter per channel, the master and the overlay. */
export type BridgeMeters = {
  channels: Record<string, MeterState>;
  master: MeterState;
  overlay: MeterState;
  reductions: Record<string, number>;
  stale: boolean;
};

const resting = (at: number): MeterState => ({ rmsDb: LEVEL_FLOOR_DB, peakDb: LEVEL_FLOOR_DB, peakAt: 0, at });

const readingOf = ({ rmsDb, peakDb }: AudioLevelReading): AudioLevelReading => ({ rmsDb, peakDb });

/** Everything at the floor. `stale` says Bridge mixes but has sent nothing for a while. */
export const restingBridgeMeters = (now: number, stale = false): BridgeMeters => ({
  channels: {},
  master: resting(now),
  overlay: resting(now),
  reductions: {},
  stale,
});

/**
 * Moves the meters towards one `audio.levels`. A channel the event does not list is dropped, and
 * a new one starts at the floor as of the last step.
 */
export const stepBridgeMeters = (previous: BridgeMeters, event: BridgeAudioLevels, now: number): BridgeMeters => {
  const channels: Record<string, MeterState> = {};
  for (const level of event.channels) {
    channels[level.channelId] = stepMeter(
      previous.channels[level.channelId] ?? resting(previous.master.at),
      level,
      now,
    );
  }
  return {
    channels,
    master: stepMeter(previous.master, event.master, now),
    overlay: stepMeter(previous.overlay, event.overlay, now),
    reductions: Object.fromEntries(event.reductions.map((reduction) => [reduction.effectId, reduction.db])),
    stale: false,
  };
};

/**
 * What the meters show. Without Bridge's readings it is what the browser measured. With them,
 * channels and master are Bridge's, because that is what goes on air. The overlay bus stays the
 * browser's until Bridge plays overlay sounds, with the reductions of its compressors. The chain
 * error is always the browser's, because the browser still monitors and records.
 *
 * A film that the browser plays because Bridge does not deliver it (`browserFilms`) shows the
 * browser's reading, and is listed in `preview`: Bridge's reading of it is the floor, and the
 * film is not on Program.
 */
export const routeMeters = (input: {
  browser: AudioLevels;
  bridge: BridgeMeters | null;
  overlayFromBridge: boolean;
  overlayEffectIds: readonly string[];
  browserFilms?: ReadonlySet<string>;
}): AudioLevels => {
  const { browser, bridge, overlayFromBridge, overlayEffectIds, browserFilms = new Set<string>() } = input;
  if (!bridge) {
    return browser;
  }
  const reductions = { ...bridge.reductions };
  if (!overlayFromBridge) {
    for (const effectId of overlayEffectIds) {
      const value = browser.reductions[effectId];
      if (value !== undefined) {
        reductions[effectId] = value;
      }
    }
  }
  const channels = Object.fromEntries(Object.entries(bridge.channels).map(([id, meter]) => [id, readingOf(meter)]));
  const preview: string[] = [];
  for (const id of browserFilms) {
    channels[id] = browser.channels[id] ? { ...browser.channels[id] } : floorReading();
    preview.push(id);
  }
  return {
    channels,
    master: readingOf(bridge.master),
    overlay: overlayFromBridge ? readingOf(bridge.overlay) : browser.overlay,
    reductions,
    chainError: browser.chainError,
    origin: 'bridge',
    stale: bridge.stale,
    preview,
  };
};

const sameReading = (a: AudioLevelReading, b: AudioLevelReading): boolean =>
  a.rmsDb === b.rmsDb && a.peakDb === b.peakDb;

const assignReading = (target: AudioLevelReading, next: AudioLevelReading): void => {
  if (target.rmsDb !== next.rmsDb) {
    target.rmsDb = next.rmsDb;
  }
  if (target.peakDb !== next.peakDb) {
    target.peakDb = next.peakDb;
  }
};

/**
 * Writes `next` into `target` and touches only what changed, so a reading that equals the last
 * one wakes nobody. A reading is changed in place, which keeps its object.
 */
export const assignLevels = (target: AudioLevels, next: AudioLevels): void => {
  for (const id of Object.keys(target.channels)) {
    if (!(id in next.channels)) {
      Reflect.deleteProperty(target.channels, id);
    }
  }
  for (const [id, reading] of Object.entries(next.channels)) {
    const current = target.channels[id];
    if (current) {
      if (!sameReading(current, reading)) {
        assignReading(current, reading);
      }
    } else {
      target.channels[id] = { ...reading };
    }
  }
  assignReading(target.master, next.master);
  assignReading(target.overlay, next.overlay);
  for (const id of Object.keys(target.reductions)) {
    if (!(id in next.reductions)) {
      Reflect.deleteProperty(target.reductions, id);
    }
  }
  for (const [id, value] of Object.entries(next.reductions)) {
    if (target.reductions[id] !== value) {
      target.reductions[id] = value;
    }
  }
  if (target.chainError !== next.chainError) {
    target.chainError = next.chainError;
  }
  if (target.origin !== next.origin) {
    target.origin = next.origin;
  }
  if (target.stale !== next.stale) {
    target.stale = next.stale;
  }
  if (target.preview.length !== next.preview.length || target.preview.some((id, index) => id !== next.preview[index])) {
    target.preview = [...next.preview];
  }
};

/** The channels the mixer row shows for a scene: global ones, and those a visible layer lets through. */
export const audibleChannels = (
  project: Pick<Project, 'scenes' | 'sources' | 'audioMixer'>,
  sceneId: string | null,
): AudioChannel[] => {
  const scene = sceneId === null ? undefined : project.scenes.find((item) => item.id === sceneId);
  const enabled = enabledChannelIdsInScene(scene, project.audioMixer.channels, project.sources);
  return project.audioMixer.channels.filter((channel) => channelAudibleInScene(channel, enabled));
};
