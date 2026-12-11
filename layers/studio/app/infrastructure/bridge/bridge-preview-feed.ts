import { ref } from 'vue';

import {
  type BridgePreviewStatus,
  type PreviewAttemptOutcome,
  previewRetryDelayMs,
} from '../../application/bridge-preview-retry';
import type { PreviewWireFormat } from '../../models/preview-transport.domain';
import { type MjpegFrame, MultipartReader, RGBA_PART_TYPE } from './mjpeg-parts';

export type { BridgePreviewStatus };

type FrameCommon = {
  seq: number;
  width: number;
  height: number;
  /** Age of the capture when this frame was handed to the caller, in milliseconds. */
  ageMs: number;
  path: string | null;
};

/**
 * The picture Pixi uploads. A JPEG arrives as a decoded bitmap, which the feed owns and closes
 * once a later one has replaced it. A raw part arrives as tight RGBA rows, uploaded as they are.
 */
export type BridgePreviewFrame =
  | (FrameCommon & { kind: 'bitmap'; bitmap: ImageBitmap })
  | (FrameCommon & { kind: 'rgba'; pixels: Uint8Array });

export type BridgePreviewClientStats = {
  receivedFps: number;
  decodedFps: number;
  textureUpdateFps: number;
  decodeTimeMs: number | null;
  frameAgeMs: number | null;
  droppedFrames: number;
  decodeQueueDepth: number;
  width: number | null;
  height: number | null;
  path: string | null;
  /** What the stream carries now. */
  transport: PreviewWireFormat;
  /** Raw was asked for, and Bridge did not offer it, so the feed reads JPEG. */
  fellBack: boolean;
  status: BridgePreviewStatus;
};

export type BridgePreviewFeed = {
  /** Stays the same while the feed lives, paused or not. A new feed gets a new id, so the editor rebuilds the texture. */
  id: string;
  subscribe(listener: (frame: BridgePreviewFrame | null) => void): () => void;
  latest(): BridgePreviewFrame | null;
  stats(): BridgePreviewClientStats;
  /** The editor calls this when it points a Pixi texture at the current bitmap. */
  noteTextureUpdate(ageMs: number): void;
  /**
   * `true` opens the stream, or keeps it open. `false` closes it, which frees Bridge's slot, and
   * keeps the last picture and the id, so the editor does not rebuild the element.
   */
  setActive(active: boolean): void;
  status(): BridgePreviewStatus;
  /** Called when the status changes, never once per frame. Not called with the current one. */
  subscribeStatus(listener: (status: BridgePreviewStatus) => void): () => void;
  dispose(): void;
};

type Options = {
  url: (attempt: number, format: PreviewWireFormat) => string;
  /** Wire format to try first. `raw` falls back to `jpeg` when Bridge answers 404. */
  format?: PreviewWireFormat;
  /** Opens the stream right away. Otherwise the feed waits for `setActive(true)`. */
  autostart?: boolean;
  fetchImpl?: typeof fetch;
  /** Random number in [0, 1), for the retry jitter. */
  random?: () => number;
  /** Wall clock in milliseconds, for a `Retry-After` date. */
  now?: () => number;
};

const feeds = new Map<string, BridgePreviewFeed>();
export const bridgePreviewRevision = ref(0);

const touch = (): void => {
  bridgePreviewRevision.value += 1;
};

/** The Bridge preview `sourceId` shows now. */
export function holdBridgePreview(sourceId: string, feed: BridgePreviewFeed): void {
  const previous = feeds.get(sourceId);
  if (previous && previous !== feed) {
    previous.dispose();
  }
  feeds.set(sourceId, feed);
  touch();
}

/** Stops the Bridge preview for `sourceId`. A browser capture held beside it stays. */
export function releaseBridgePreview(sourceId: string): void {
  const feed = feeds.get(sourceId);
  if (!feed) {
    return;
  }
  feeds.delete(sourceId);
  feed.dispose();
  touch();
}

export function peekBridgePreview(sourceId: string): BridgePreviewFeed | null {
  return feeds.get(sourceId) ?? null;
}

/** The busiest open preview, for the readout. `null` when Studio is not showing one. */
export function bridgePreviewSnapshot(): BridgePreviewClientStats | null {
  let chosen: BridgePreviewClientStats | null = null;
  for (const feed of feeds.values()) {
    const stats = feed.stats();
    if (!chosen || stats.receivedFps > chosen.receivedFps) {
      chosen = stats;
    }
  }
  return chosen;
}

/**
 * Reads `/sources/{id}.rgba` or `.mjpeg` on its own, off the editor's animation frame. Raw parts
 * go to Pixi as they are. JPEG parts are decoded one at a time, and a newer part replaces one that
 * is still waiting. The feed starts idle and reads only while active. After a failed attempt it
 * waits as `previewRetryDelayMs` says: a busy Bridge as long as `Retry-After` asks, a missing
 * source longer each time.
 */
export function createBridgePreviewFeed(options: Options): BridgePreviewFeed {
  const fetchImpl: typeof fetch = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  const random = options.random ?? Math.random;
  const now = options.now ?? Date.now;
  const id = `bridge-preview-${crypto.randomUUID()}`;
  const listeners = new Set<(frame: BridgePreviewFrame | null) => void>();
  const statusListeners = new Set<(status: BridgePreviewStatus) => void>();
  const preferred: PreviewWireFormat = options.format ?? 'jpeg';
  let disposed = false;
  let active = false;
  let status: BridgePreviewStatus = 'idle';
  let attempt = 0;
  /** Failed attempts in a row. */
  let failures = 0;
  let format: PreviewWireFormat = preferred;
  let fellBack = false;
  /**
   * `.rgba` answered 404 and the feed tries `.mjpeg`. Only a JPEG picture proves an older Bridge:
   * a 404 on both means the source is not there (yet), and the next try asks for raw again.
   */
  let probingJpeg = false;
  let controller: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let latest: (BridgePreviewFrame & { receivedAt: number; bridgeDelayMs: number }) | null = null;
  let retire: ImageBitmap | null = null;
  let decoding = false;
  let pending: MjpegFrame | null = null;
  let decodeQueueDepth = 0;
  let dropped = 0;
  let decoded = 0;
  let decodeTimeMs: number | null = null;
  let frameAgeMs: number | null = null;
  let windowStarted = performance.now();
  let receivedInWindow = 0;
  let decodedInWindow = 0;
  let updatesInWindow = 0;
  let receivedFps = 0;
  let decodedFps = 0;
  let textureUpdateFps = 0;

  const ageOf = (bridgeDelayMs: number, receivedAt: number): number => bridgeDelayMs + (performance.now() - receivedAt);

  const publish = (
    picture: { kind: 'bitmap'; bitmap: ImageBitmap } | { kind: 'rgba'; pixels: Uint8Array },
    width: number,
    height: number,
    frame: MjpegFrame,
    receivedAt: number,
  ): void => {
    const previous = latest?.kind === 'bitmap' ? latest.bitmap : null;
    const bridgeDelayMs =
      frame.capturedNs !== null && frame.readyNs !== null && frame.readyNs >= frame.capturedNs
        ? Number(frame.readyNs - frame.capturedNs) / 1e6
        : 0;
    const held = {
      ...picture,
      seq: frame.seq ?? decoded,
      width,
      height,
      ageMs: bridgeDelayMs,
      path: frame.path,
      receivedAt,
      bridgeDelayMs,
    };
    held.ageMs = ageOf(held.bridgeDelayMs, held.receivedAt);
    latest = held;
    frameAgeMs = held.ageMs;
    for (const listener of listeners) {
      listener(held);
    }
    retire?.close();
    retire = previous;
  };

  const decodeNext = async (): Promise<void> => {
    if (decoding || disposed) {
      return;
    }
    const frame = pending;
    pending = null;
    decodeQueueDepth = pending ? 1 : 0;
    if (!frame) {
      return;
    }
    decoding = true;
    const started = performance.now();
    try {
      const blob = new Blob([frame.bytes.slice()], { type: 'image/jpeg' });
      const bitmap = await createImageBitmap(blob);
      decoded += 1;
      decodedInWindow += 1;
      decodeTimeMs = performance.now() - started;
      if (!disposed) {
        publish({ kind: 'bitmap', bitmap }, bitmap.width, bitmap.height, frame, started);
      } else {
        bitmap.close();
      }
    } catch {
      dropped += 1;
    } finally {
      decoding = false;
      decodeQueueDepth = pending ? 1 : 0;
      if (pending) {
        void decodeNext();
      }
    }
  };

  /** A raw part needs no decode: it is shown as soon as it is complete. */
  const showRaw = (frame: MjpegFrame): void => {
    const { width, height } = frame;
    if (width === null || height === null || width <= 0 || height <= 0 || frame.bytes.length !== width * height * 4) {
      dropped += 1;
      return;
    }
    decoded += 1;
    decodedInWindow += 1;
    decodeTimeMs = 0;
    publish({ kind: 'rgba', pixels: frame.bytes }, width, height, frame, performance.now());
  };

  const push = (frame: MjpegFrame): void => {
    receivedInWindow += 1;
    if (frame.contentType === RGBA_PART_TYPE) {
      showRaw(frame);
      return;
    }
    if (decoding || pending) {
      if (pending) {
        dropped += 1;
      }
      pending = frame;
      decodeQueueDepth = 1;
      return;
    }
    pending = frame;
    decodeQueueDepth = 1;
    void decodeNext();
  };

  const setStatus = (next: BridgePreviewStatus): void => {
    if (status === next) {
      return;
    }
    status = next;
    for (const listener of statusListeners) {
      listener(next);
    }
    touch();
  };

  const clearRetry = (): void => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const schedule = (outcome: PreviewAttemptOutcome): void => {
    failures = outcome.kind === 'ended' && outcome.hadFrames ? 1 : failures + 1;
    const delay = previewRetryDelayMs(outcome, failures, now(), random());
    setStatus(outcome.kind === 'ended' ? 'retrying' : outcome.kind);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      attempt += 1;
      void open();
    }, delay);
  };

  const open = async (): Promise<void> => {
    if (disposed || !active) {
      return;
    }
    clearRetry();
    controller?.abort();
    const next = new AbortController();
    controller = next;
    const current = (): boolean => !disposed && active && controller === next;
    const parts = new MultipartReader();
    let hadFrames = false;
    let outcome: PreviewAttemptOutcome;
    setStatus('connecting');
    try {
      const response = await fetchImpl(options.url(attempt, format), { signal: next.signal });
      if (!current()) {
        void response.body?.cancel().catch(() => undefined);
        return;
      }
      if (response.status === 503) {
        void response.body?.cancel().catch(() => undefined);
        outcome = { kind: 'busy', retryAfter: response.headers.get('Retry-After') };
      } else if (response.status === 404 && format === 'raw') {
        // Either a Bridge without the raw stream, or a source it does not show yet. JPEG tells.
        void response.body?.cancel().catch(() => undefined);
        format = 'jpeg';
        probingJpeg = true;
        attempt += 1;
        void open();
        return;
      } else if (response.status === 404) {
        void response.body?.cancel().catch(() => undefined);
        if (probingJpeg) {
          format = preferred;
          probingJpeg = false;
        }
        outcome = { kind: 'missing' };
      } else if (!response.ok || !response.body) {
        void response.body?.cancel().catch(() => undefined);
        outcome = { kind: 'refused', status: response.status };
      } else {
        const reader = response.body.getReader();
        while (current()) {
          const chunk = await reader.read();
          if (chunk.done) {
            break;
          }
          const frames = parts.push(chunk.value);
          const newest = frames.at(-1);
          if (!newest) {
            continue;
          }
          if (!hadFrames) {
            hadFrames = true;
            failures = 0;
            if (probingJpeg) {
              fellBack = true;
              probingJpeg = false;
            }
            setStatus('live');
          }
          if (frames.length > 1) {
            dropped += frames.length - 1;
          }
          push(newest);
        }
        outcome = { kind: 'ended', hadFrames };
      }
    } catch {
      // Abort, network and stream errors all land here.
      outcome = { kind: 'ended', hadFrames };
    }
    // A paused or disposed feed, or one opened again meanwhile, does not retry from here.
    if (!current()) {
      return;
    }
    schedule(outcome);
  };

  const setActive = (value: boolean): void => {
    if (disposed || active === value) {
      return;
    }
    active = value;
    if (value) {
      void open();
      return;
    }
    controller?.abort();
    controller = null;
    clearRetry();
    failures = 0;
    if (probingJpeg) {
      format = preferred;
      probingJpeg = false;
    }
    setStatus('idle');
  };

  const roll = (): void => {
    const elapsed = (performance.now() - windowStarted) / 1000;
    if (elapsed < 1) {
      return;
    }
    receivedFps = receivedInWindow / elapsed;
    decodedFps = decodedInWindow / elapsed;
    textureUpdateFps = updatesInWindow / elapsed;
    receivedInWindow = 0;
    decodedInWindow = 0;
    updatesInWindow = 0;
    windowStarted = performance.now();
  };

  if (options.autostart) {
    setActive(true);
  }

  return {
    id,
    subscribe(listener) {
      listeners.add(listener);
      if (latest) {
        listener(latest);
      }
      return () => {
        listeners.delete(listener);
      };
    },
    latest() {
      if (latest) {
        latest.ageMs = ageOf(latest.bridgeDelayMs, latest.receivedAt);
      }
      return latest;
    },
    stats() {
      roll();
      return {
        receivedFps,
        decodedFps,
        textureUpdateFps,
        decodeTimeMs,
        frameAgeMs,
        droppedFrames: dropped,
        decodeQueueDepth,
        width: latest?.width ?? null,
        height: latest?.height ?? null,
        path: latest?.path ?? null,
        transport: format,
        fellBack,
        status,
      };
    },
    noteTextureUpdate(ageMs) {
      updatesInWindow += 1;
      frameAgeMs = ageMs;
    },
    setActive,
    status() {
      return status;
    },
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      active = false;
      controller?.abort();
      controller = null;
      clearRetry();
      statusListeners.clear();
      for (const listener of listeners) {
        listener(null);
      }
      listeners.clear();
      if (latest?.kind === 'bitmap') {
        latest.bitmap.close();
      }
      retire?.close();
      latest = null;
      retire = null;
      pending = null;
    },
  };
}
