import type { OverlayVoiceEnded } from '../models/bridge/contract.generated';
import {
  OVERLAY_PLAYBACK_RATE_MAX,
  OVERLAY_PLAYBACK_RATE_MIN,
  OVERLAY_VOLUME_DB_MAX,
  OVERLAY_VOLUME_DB_MIN,
} from '../models/overlay-sound.domain';
import type { BridgeClient, BridgeCommandError } from '../ports/bridge-client';
import type { OverlayAudioPort, OverlayInstanceStart } from './overlay-playback-session';

/**
 * Something the operator should know about an overlay sound while Bridge plays them.
 *
 * - `bridge-missing`: Bridge does not have the file or the document yet. The browser plays it.
 * - `bridge-decode`: Bridge cannot read the file. The browser plays it.
 * - `browser-only`: Bridge cannot play this sound (an https file, an asset without a digest).
 *   It reaches the local recording but not Program or the headphones.
 * - `browser-decode`: the browser cannot read the file, so the local recording lacks it.
 */
export type BridgeOverlayIssue = 'bridge-missing' | 'bridge-decode' | 'browser-only' | 'browser-decode';

/** The text key under `studio.audio.bridge` for each issue. */
export const BRIDGE_OVERLAY_ISSUE_NOTES: Readonly<Record<BridgeOverlayIssue, string>> = {
  'bridge-missing': 'overlayMissing',
  'bridge-decode': 'overlayBroken',
  'browser-only': 'overlayUrlOnly',
  'browser-decode': 'overlayRecordingMissing',
};

export type BridgeOverlayDeps = {
  /** The Web Audio voices. They stay: they feed the local recording. */
  browser: OverlayAudioPort;
  /** Bridge plays overlay sounds, mixes this tab's project and is connected. Read once per call. */
  active: () => boolean;
  /** Bridge can take this asset: a local file with a digest. */
  bridgeCanPlay: (assetId: string) => boolean;
  send: BridgeClient['send'];
  onIssue: (issue: BridgeOverlayIssue) => void;
  /**
   * An instance ended without an event of the voice the controller could see: Bridge failed, was
   * lost or refused, and the browser has no voice left that could end it. Call the controller.
   */
  finish: (instanceId: string) => void;
};

export type BridgeOverlayPort = OverlayAudioPort & {
  /** Bridge reported the end of a voice. The id to finish in the controller, or null. */
  voiceEnded: (event: OverlayVoiceEnded) => string | null;
  /**
   * The browser voice of an instance ended. True when the controller should finish the instance
   * now. False while Bridge plays it: Bridge's end is the audible one, so a queued sound waits.
   */
  browserEnded: (instanceId: string) => boolean;
  activeChanged: (active: boolean) => void;
};

/** What `loadBuffer` hands out while Bridge plays: the decode runs for the local recording only. */
class PendingBuffer {
  constructor(readonly decoded: Promise<unknown>) {
    // The decode result is read by `start`. Without a reader a failure must not be unhandled.
    decoded.catch(() => undefined);
  }
}

type BrowserVoice = 'pending' | 'playing' | 'ended' | 'failed';

type Tracked = {
  request: OverlayInstanceStart;
  volumeDb: number;
  muted: boolean;
  /** Who finishes the instance: Bridge's `ended` or the end of the browser voice. */
  route: 'bridge' | 'browser';
  browser: BrowserVoice;
  /** Bridge refused or failed it once. It is not started again when Bridge comes back. */
  bridgeFailed: boolean;
  /** Counts the starts sent to Bridge, so an answer to an old one is dropped. */
  epoch: number;
};

const finite = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback);

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * The previous scene to apply the scene-change policy to, or null. The scene that counts is
 * Bridge's Program scene while Bridge plays and the editor's scene otherwise. Switching between
 * the two is a change of source, not of scene, so it is not a scene change.
 */
export const sceneChangeFrom = (
  previous: { active: boolean; sceneId: string | null },
  next: { active: boolean; sceneId: string | null },
): string | null => {
  if (previous.active !== next.active || !previous.sceneId || previous.sceneId === next.sceneId) {
    return null;
  }
  return previous.sceneId;
};

/**
 * Sends overlay voices to Bridge while it plays them, and keeps the browser voices for the local
 * recording. Pure: it reaches Bridge and the browser only through `deps`.
 *
 * Who ends an instance: while Bridge plays it, only Bridge's `ended`. The browser voice then
 * ends silently, so a queued sound does not start while the first is still audible on Program,
 * and the browser voice cannot end it a second time. When Bridge fails, refuses or is lost, the
 * browser voice takes over, and when none is left the instance finishes at once. Without Bridge
 * the browser voice ends it, as it always did.
 */
export const createBridgeOverlayPort = (deps: BridgeOverlayDeps): BridgeOverlayPort => {
  const tracked = new Map<string, Tracked>();

  const browserAlive = (entry: Tracked): boolean => entry.browser === 'pending' || entry.browser === 'playing';

  const startBrowser = (entry: Tracked, buffer: unknown) => {
    entry.browser = 'playing';
    deps.browser.start({
      ...entry.request,
      buffer,
      volumeDb: entry.volumeDb,
      muted: entry.muted,
    });
  };

  const sendStart = async (entry: Tracked): Promise<void> => {
    const { request } = entry;
    if (request.assetId === null) {
      return;
    }
    entry.epoch += 1;
    const epoch = entry.epoch;
    const end = request.endTimeSec;
    const result = await deps.send('overlay.voice.start', {
      instanceId: request.instanceId,
      assetId: request.assetId,
      volumeDb: clamp(finite(entry.volumeDb, 0), OVERLAY_VOLUME_DB_MIN, OVERLAY_VOLUME_DB_MAX),
      muted: entry.muted,
      loop: request.loop,
      playbackRate: clamp(finite(request.playbackRate, 1), OVERLAY_PLAYBACK_RATE_MIN, OVERLAY_PLAYBACK_RATE_MAX),
      startTimeSec: Math.max(0, finite(request.startTimeSec, 0)),
      ...(end !== undefined && Number.isFinite(end) ? { endTimeSec: end } : {}),
    });
    if (result.ok || tracked.get(request.instanceId) !== entry || entry.route !== 'bridge' || entry.epoch !== epoch) {
      return;
    }
    refused(entry, result.error);
  };

  /** Bridge did not take the start. A Bridge that may still play it later is told to stop. */
  const refused = (entry: Tracked, error: BridgeCommandError) => {
    const { instanceId } = entry.request;
    if (error.kind === 'timeout') {
      void deps.send('overlay.voice.stop', { instanceId });
    }
    if (error.kind === 'rejected') {
      deps.onIssue(error.code === 'invalid_payload' ? 'bridge-missing' : 'browser-only');
    }
    entry.bridgeFailed = true;
    if (releaseToBrowser(entry)) {
      deps.finish(instanceId);
    }
  };

  /**
   * Bridge no longer plays this instance. True when nothing else can end it, so the caller must
   * finish it. Otherwise the browser voice carries on and its end finishes the instance.
   */
  const releaseToBrowser = (entry: Tracked): boolean => {
    entry.route = 'browser';
    if (browserAlive(entry)) {
      return false;
    }
    tracked.delete(entry.request.instanceId);
    return true;
  };

  const stopBrowser = (instanceId: string) => {
    deps.browser.stop(instanceId);
  };

  return {
    loadBuffer: (cacheKey, url, assetId) => {
      const active = deps.active();
      const decoded = deps.browser.loadBuffer(cacheKey, url, assetId);
      if (!active || assetId === null || !deps.bridgeCanPlay(assetId)) {
        return decoded;
      }
      return Promise.resolve(new PendingBuffer(decoded));
    },

    start: (request) => {
      const active = deps.active();
      const eligible = active && request.assetId !== null && deps.bridgeCanPlay(request.assetId);
      const entry: Tracked = {
        request,
        volumeDb: request.volumeDb,
        muted: request.muted,
        route: eligible ? 'bridge' : 'browser',
        browser: 'pending',
        bridgeFailed: false,
        epoch: 0,
      };
      tracked.set(request.instanceId, entry);
      if (active && !eligible) {
        deps.onIssue('browser-only');
      }
      if (eligible) {
        void sendStart(entry);
      }
      if (!(request.buffer instanceof PendingBuffer)) {
        startBrowser(entry, request.buffer);
        return;
      }
      request.buffer.decoded.then(
        (buffer) => {
          if (tracked.get(request.instanceId) === entry && entry.browser === 'pending') {
            startBrowser(entry, buffer);
          }
        },
        () => {
          if (tracked.get(request.instanceId) !== entry || entry.browser !== 'pending') {
            return;
          }
          entry.browser = 'failed';
          deps.onIssue('browser-decode');
          if (entry.route === 'browser') {
            tracked.delete(request.instanceId);
            deps.finish(request.instanceId);
          }
        },
      );
    },

    stop: (instanceId) => {
      const entry = tracked.get(instanceId);
      tracked.delete(instanceId);
      if (entry?.route === 'bridge') {
        void deps.send('overlay.voice.stop', { instanceId });
      }
      stopBrowser(instanceId);
    },

    setGain: (instanceId, volumeDb, muted) => {
      const entry = tracked.get(instanceId);
      if (!entry) {
        deps.browser.setGain(instanceId, volumeDb, muted);
        return;
      }
      // `syncSounds` calls this for every instance whenever the library changes.
      if (entry.volumeDb === volumeDb && entry.muted === muted) {
        return;
      }
      entry.volumeDb = volumeDb;
      entry.muted = muted;
      if (entry.browser === 'playing') {
        deps.browser.setGain(instanceId, volumeDb, muted);
      }
      if (entry.route === 'bridge') {
        void deps.send('overlay.voice.gain', {
          instanceId,
          volumeDb: clamp(finite(volumeDb, 0), OVERLAY_VOLUME_DB_MIN, OVERLAY_VOLUME_DB_MAX),
          muted,
        });
      }
    },

    retain: (keys) => deps.browser.retain(keys),

    voiceEnded: (event) => {
      const entry = tracked.get(event.instanceId);
      if (!entry || entry.route !== 'bridge') {
        return null;
      }
      if (event.reason === 'ended') {
        tracked.delete(event.instanceId);
        if (browserAlive(entry)) {
          stopBrowser(event.instanceId);
        }
        return event.instanceId;
      }
      if (event.reason === 'failed') {
        deps.onIssue(event.code === 'decode_failed' ? 'bridge-decode' : 'bridge-missing');
        entry.bridgeFailed = true;
      }
      // `stopped` of an instance Studio did not stop: the document went, or Bridge dropped a loop.
      return releaseToBrowser(entry) ? event.instanceId : null;
    },

    browserEnded: (instanceId) => {
      const entry = tracked.get(instanceId);
      if (!entry) {
        // Stopped by Studio or already finished: the controller ignores a second end.
        return true;
      }
      entry.browser = 'ended';
      if (entry.route === 'bridge') {
        return false;
      }
      tracked.delete(instanceId);
      return true;
    },

    activeChanged: (active) => {
      for (const entry of [...tracked.values()]) {
        const { instanceId } = entry.request;
        if (!active) {
          if (entry.route !== 'bridge') {
            continue;
          }
          // Disconnected, Bridge stops them with the socket. If it is another project, say so.
          void deps.send('overlay.voice.stop', { instanceId });
          if (releaseToBrowser(entry)) {
            deps.finish(instanceId);
          }
          continue;
        }
        const { assetId } = entry.request;
        if (
          entry.route === 'browser' &&
          entry.request.loop &&
          !entry.bridgeFailed &&
          browserAlive(entry) &&
          assetId !== null &&
          deps.bridgeCanPlay(assetId)
        ) {
          entry.route = 'bridge';
          void sendStart(entry);
        }
      }
    },
  };
};
