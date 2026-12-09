import { ref } from 'vue';

import { BRIDGE_PREVIEW_FPS } from '../../application/bridge-screen-preview';
import type { PreviewWireFormat } from '../../models/preview-transport.domain';
import { type MjpegFrame, MultipartReader, RGBA_PART_TYPE } from './mjpeg-parts';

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
};

export type BridgePreviewFeed = {
  /** Changes when the stream is opened again, so the editor rebuilds the texture. */
  id: string;
  subscribe(listener: (frame: BridgePreviewFrame | null) => void): () => void;
  latest(): BridgePreviewFrame | null;
  stats(): BridgePreviewClientStats;
  /** The editor calls this when it points a Pixi texture at the current bitmap. */
  noteTextureUpdate(ageMs: number): void;
  dispose(): void;
};

type Options = {
  url: (attempt: number, format: PreviewWireFormat) => string;
  /** Wire format to try first. `raw` falls back to `jpeg` when Bridge answers 404. */
  format?: PreviewWireFormat;
  fps?: number;
  retryMs?: number;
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
 * is still waiting.
 */
export function createBridgePreviewFeed(options: Options): BridgePreviewFeed {
  const retryMs = options.retryMs ?? 1500;
  void options.fps;
  const id = `bridge-preview-${crypto.randomUUID()}`;
  const listeners = new Set<(frame: BridgePreviewFrame | null) => void>();
  let disposed = false;
  let attempt = 0;
  let format: PreviewWireFormat = options.format ?? 'jpeg';
  let fellBack = false;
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

  const open = async (): Promise<void> => {
    if (disposed) {
      return;
    }
    controller?.abort();
    const next = new AbortController();
    controller = next;
    const parts = new MultipartReader();
    let retryAt = retryMs;
    try {
      const response = await fetch(options.url(attempt, format), { signal: next.signal });
      if (response.status === 404 && format === 'raw') {
        // A Bridge without the raw stream. Read JPEG from now on, without waiting.
        format = 'jpeg';
        fellBack = true;
        retryAt = 0;
        throw new Error('raw preview not offered');
      }
      if (!response.ok || !response.body) {
        throw new Error(`preview ${response.status}`);
      }
      const reader = response.body.getReader();
      while (!disposed) {
        const chunk = await reader.read();
        if (chunk.done) {
          break;
        }
        const frames = parts.push(chunk.value);
        const newest = frames.at(-1);
        if (newest) {
          if (frames.length > 1) {
            dropped += frames.length - 1;
          }
          push(newest);
        }
      }
    } catch {
      // Abort, network and stream errors all land here. A disposed feed does not retry.
    }
    if (disposed || controller !== next) {
      return;
    }
    retryTimer = setTimeout(() => {
      attempt += 1;
      void open();
    }, retryAt);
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

  void open();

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
      };
    },
    noteTextureUpdate(ageMs) {
      updatesInWindow += 1;
      frameAgeMs = ageMs;
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      controller?.abort();
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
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

/** Default rate used when a caller does not pass one. */
export const bridgePreviewFeedFps = BRIDGE_PREVIEW_FPS;
