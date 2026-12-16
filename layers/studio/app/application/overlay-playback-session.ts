import type { OverlaySceneChangePolicy, OverlaySound } from '../models/overlay-sound.domain';
import {
  acceptOverlayPlay,
  decideOverlayPlay,
  dropOverlayInstance,
  emptyOverlayPlaybackBook,
  noteOverlayInstance,
  type OverlayPlaybackBook,
  type OverlayRuntimeInstance,
  overlayStopsForSceneChange,
  stopAllOverlayPlayback,
} from './overlay-playback';

export type OverlayPlaybackError = 'missing-bytes' | 'decode-failed';

export type OverlayPlayOutcome = 'started' | 'ignored' | OverlayPlaybackError;

export type OverlayInstanceStart = {
  instanceId: string;
  assetId: string;
  buffer: unknown;
  volumeDb: number;
  muted: boolean;
  loop: boolean;
  playbackRate: number;
  startTimeSec: number;
  endTimeSec?: number;
};

export type OverlayAudioPort = {
  loadBuffer: (cacheKey: string, url: string, assetId: string) => Promise<unknown>;
  start: (request: OverlayInstanceStart) => void;
  stop: (instanceId: string) => void;
  setGain: (instanceId: string, volumeDb: number, muted: boolean) => void;
  retain: (keys: ReadonlySet<string>) => void;
};

export type OverlayAssetLocation = {
  cacheKey: string;
  url: string;
};

/**
 * Session playback for overlay sounds. The project stores the bus. This object stores
 * voices, and it never touches Web Audio itself.
 */
export class OverlayPlaybackController {
  private book: OverlayPlaybackBook = emptyOverlayPlaybackBook();
  private chain: Promise<void> = Promise.resolve();
  private ticket = 0;
  private blockedBefore = 0;
  private readonly cacheKeyByInstance = new Map<string, string>();

  constructor(
    private readonly deps: {
      port: OverlayAudioPort;
      createId: () => string;
      resolve: (assetId: string) => OverlayAssetLocation | null;
      onChange?: () => void;
      onError?: (error: OverlayPlaybackError) => void;
    },
  ) {}

  get instances(): readonly OverlayRuntimeInstance[] {
    return this.book.instances;
  }

  play(sound: OverlaySound): Promise<OverlayPlayOutcome> {
    const ticket = ++this.ticket;
    return this.run(() => this.playNow(sound, ticket));
  }

  onEnded(instanceId: string): Promise<void> {
    return this.run(async () => this.finish(instanceId));
  }

  stop(instanceId: string): Promise<void> {
    return this.run(async () => {
      this.deps.port.stop(instanceId);
      this.finish(instanceId);
    });
  }

  stopAll(): Promise<void> {
    return this.run(async () => {
      this.blockedBefore = this.ticket;
      this.halt(stopAllOverlayPlayback(this.book));
    });
  }

  applySceneChange(policy: OverlaySceneChangePolicy): Promise<void> {
    return this.run(async () => {
      if (policy === 'stop-all-overlay-sounds') {
        this.blockedBefore = this.ticket;
      }
      this.halt(overlayStopsForSceneChange(policy, this.book));
    });
  }

  syncSounds(sounds: readonly OverlaySound[]): Promise<void> {
    return this.run(async () => {
      const live = new Map(sounds.map((sound) => [sound.id, sound]));
      for (const instance of [...this.book.instances]) {
        const sound = live.get(instance.soundId);
        if (!sound) {
          this.releaseInstance(instance.id);
          continue;
        }
        this.deps.port.setGain(instance.id, sound.volumeDb, sound.muted);
      }
      const keep = new Set<string>();
      for (const sound of sounds) {
        const located = this.deps.resolve(sound.assetId);
        if (located) {
          keep.add(located.cacheKey);
        }
      }
      for (const cacheKey of this.cacheKeyByInstance.values()) {
        keep.add(cacheKey);
      }
      this.deps.port.retain(keep);
      this.deps.onChange?.();
    });
  }

  private finish(instanceId: string): void {
    const dropped = dropOverlayInstance(this.book, instanceId);
    if (!dropped.soundId) {
      return;
    }
    this.book = dropped.book;
    this.cacheKeyByInstance.delete(instanceId);
    this.deps.onChange?.();
  }

  private async playNow(sound: OverlaySound, ticket: number): Promise<OverlayPlayOutcome> {
    const decision = decideOverlayPlay({ book: this.book, sound });
    if (decision.kind === 'ignore') {
      return 'ignored';
    }
    this.book = acceptOverlayPlay(this.book, decision);
    for (const instanceId of decision.stopInstanceIds) {
      this.cacheKeyByInstance.delete(instanceId);
      this.deps.port.stop(instanceId);
    }
    return this.startSound(sound, ticket);
  }

  private async startSound(sound: OverlaySound, ticket: number): Promise<OverlayPlayOutcome> {
    const located = this.deps.resolve(sound.assetId);
    if (!located) {
      this.deps.onError?.('missing-bytes');
      return 'missing-bytes';
    }
    let buffer: unknown;
    try {
      buffer = await this.deps.port.loadBuffer(located.cacheKey, located.url, sound.assetId);
    } catch {
      this.deps.onError?.('decode-failed');
      return 'decode-failed';
    }
    if (this.isBlocked(ticket)) {
      return 'ignored';
    }
    const instanceId = this.deps.createId();
    this.deps.port.start({
      instanceId,
      assetId: sound.assetId,
      buffer,
      volumeDb: sound.volumeDb,
      muted: sound.muted,
      loop: sound.loop,
      playbackRate: sound.playbackRate,
      startTimeSec: sound.startTimeSec,
      endTimeSec: sound.endTimeSec,
    });
    this.cacheKeyByInstance.set(instanceId, located.cacheKey);
    this.book = noteOverlayInstance(this.book, { id: instanceId, soundId: sound.id });
    this.deps.onChange?.();
    return 'started';
  }

  private isBlocked(ticket: number): boolean {
    return ticket <= this.blockedBefore;
  }

  private releaseInstance(instanceId: string): void {
    this.book = dropOverlayInstance(this.book, instanceId).book;
    this.cacheKeyByInstance.delete(instanceId);
    this.deps.port.stop(instanceId);
  }

  private halt(result: { book: OverlayPlaybackBook; stoppedIds: string[] }): void {
    this.book = result.book;
    for (const instanceId of result.stoppedIds) {
      this.cacheKeyByInstance.delete(instanceId);
      this.deps.port.stop(instanceId);
    }
    this.deps.onChange?.();
  }

  private run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.chain.then(task, task);
    this.chain = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
