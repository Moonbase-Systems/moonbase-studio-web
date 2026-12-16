import { reactive } from 'vue';

import {
  type FilmClockState,
  filmPositionAt,
  type FilmSyncState,
  idleFilmSync,
  restFilmSync,
  stepFilmClock,
  stepFilmSync,
} from '../application/film-sync';

/** What the operator sees for a film: the buttons light up from this. */
export type FilmState = 'playing' | 'paused' | 'stopped' | 'ended';

export type FilmAction = 'play' | 'pause' | 'stop' | 'restart';

/** What Bridge holds (contract 1.12 `media.state`). A film it does not list plays. */
export type HeldFilm = { sourceId: string; state: 'paused' | 'stopped' | 'ended' };

/** The part of `HTMLVideoElement` the transport uses. Tests pass a fake. */
export type FilmElement = {
  readonly ended: boolean;
  readonly duration: number;
  readonly seeking: boolean;
  readonly readyState: number;
  currentTime: number;
  playbackRate: number;
  loop: boolean;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};

type Hold = 'paused' | 'stopped' | 'ended';

/** After a film action, positions that were sent before Bridge heard it may still arrive. */
export const FILM_ACTION_GUARD_MS = 500;

/** Plain state of one film's steering: never reactive, it changes at 15 Hz. */
type Entry = {
  element: FilmElement;
  hold: Hold | null;
  detach: () => void;
  clock: FilmClockState | null;
  sync: FilmSyncState;
  /** Positions before this time are ignored (`performance.now()` time). */
  ignoreUntil: number;
  seekedAt: number | null;
};

/** Has `<video>.readyState` enough data to play on (`HAVE_FUTURE_DATA`). */
const READY_TO_PLAY = 3;

type TransportOptions = {
  /** The tab's clock in milliseconds. */
  now?: () => number;
  /** A hidden tab does not draw: its film is left alone and seeks once on return. */
  hidden?: () => boolean;
};

/**
 * The state of a film from what is held and what the element says. A hold wins. Without one, a
 * film that ended (a "Once" film) is `ended`; any other is `playing`.
 */
export const filmStateOf = (hold: Hold | null, ended: boolean): FilmState => {
  if (hold) {
    return hold;
  }
  return ended ? 'ended' : 'playing';
};

const EVENTS = ['ended', 'play', 'playing', 'seeked', 'emptied'] as const;

/**
 * The film on the canvas, by source id: the one `<video>` the Pixi layers share, whose sound goes
 * through the audio engine. Pause, Stop and Play act on that element, so the picture and the
 * browser's sound move together. Never part of the document, never in undo.
 *
 * A hold ends when the element changes (a new file builds a new element) and on Play or Restart.
 */
export const createFilmTransport = (options: TransportOptions = {}) => {
  const now = options.now ?? (() => performance.now());
  const hidden = options.hidden ?? (() => typeof document !== 'undefined' && document.hidden);
  const entries = new Map<string, Entry>();
  /**
   * What Bridge holds for a source, asked when its element appears (after a reload the list comes
   * before the picture). `null` while Bridge gives no list: nothing is followed then.
   */
  let held: ((sourceId: string) => HeldFilm['state'] | undefined | null) | null = null;

  /** Reactive, so a button reads its state without knowing the element. */
  const states = reactive<Record<string, FilmState>>({});

  const refresh = (sourceId: string) => {
    const entry = entries.get(sourceId);
    if (!entry) {
      Reflect.deleteProperty(states, sourceId);
      return;
    }
    const next = filmStateOf(entry.hold, entry.element.ended);
    if (states[sourceId] !== next) {
      states[sourceId] = next;
    }
  };

  const setRate = (element: FilmElement, rate: number) => {
    if (element.playbackRate !== rate) {
      element.playbackRate = rate;
    }
  };

  /**
   * The film is no longer steered: rate 1, no clock, no half-done correction. The learned seek
   * lead stays. `guard` also ignores the positions that are still on their way.
   */
  const release = (entry: Entry, guard: boolean) => {
    setRate(entry.element, 1);
    entry.clock = null;
    entry.sync = idleFilmSync(entry.sync.lead);
    entry.seekedAt = null;
    if (guard) {
      entry.ignoreUntil = now() + FILM_ACTION_GUARD_MS;
    }
  };

  const playElement = (element: FilmElement) => {
    void element.play().catch(() => undefined);
  };

  const attach = (sourceId: string, element: FilmElement | null) => {
    const previous = entries.get(sourceId);
    if (previous && previous.element === element) {
      return;
    }
    previous?.detach();
    if (previous) {
      setRate(previous.element, 1);
    }
    entries.delete(sourceId);
    if (!element) {
      refresh(sourceId);
      return;
    }
    const listener = () => refresh(sourceId);
    const onSeeked = () => {
      const current = entries.get(sourceId);
      if (current) {
        current.seekedAt = now();
      }
    };
    for (const type of EVENTS) {
      element.addEventListener(type, listener);
    }
    element.addEventListener('seeked', onSeeked);
    entries.set(sourceId, {
      element,
      hold: null,
      detach: () => {
        for (const type of EVENTS) {
          element.removeEventListener(type, listener);
        }
        element.removeEventListener('seeked', onSeeked);
      },
      clock: null,
      sync: idleFilmSync(),
      ignoreUntil: 0,
      seekedAt: null,
    });
    refresh(sourceId);
    const known = held?.(sourceId);
    if (known !== null && held) {
      followOne(sourceId, known);
    }
  };

  const setHold = (sourceId: string, hold: Hold | null) => {
    const entry = entries.get(sourceId);
    if (entry) {
      entry.hold = hold;
      refresh(sourceId);
    }
  };

  /** Does the action on the canvas film. Nothing happens for a source without an element. */
  const control = (sourceId: string, action: FilmAction): boolean => {
    const entry = entries.get(sourceId);
    if (!entry) {
      return false;
    }
    const { element } = entry;
    release(entry, true);
    switch (action) {
      case 'play':
        setHold(sourceId, null);
        if (element.ended) {
          element.currentTime = 0;
        }
        playElement(element);
        return true;
      case 'pause':
        setHold(sourceId, 'paused');
        element.pause();
        return true;
      case 'stop':
        setHold(sourceId, 'stopped');
        element.pause();
        element.currentTime = 0;
        return true;
      case 'restart':
        setHold(sourceId, null);
        element.currentTime = 0;
        playElement(element);
        return true;
    }
  };

  const holdEnded = (sourceId: string, entry: Entry) => {
    setHold(sourceId, 'ended');
    entry.element.pause();
    const { element } = entry;
    if (Number.isFinite(element.duration)) {
      element.currentTime = element.duration;
      return;
    }
    // A film just attached has no length yet: show its last frame once it has.
    const onMetadata = () => {
      element.removeEventListener('loadedmetadata', onMetadata);
      if (entries.get(sourceId) === entry && entry.hold === 'ended' && Number.isFinite(element.duration)) {
        element.currentTime = element.duration;
      }
    };
    element.addEventListener('loadedmetadata', onMetadata);
  };

  /** One film follows Bridge: a state it holds, or `undefined` when it does not list the film. */
  const followOne = (sourceId: string, state: HeldFilm['state'] | undefined) => {
    const entry = entries.get(sourceId);
    if (!entry) {
      return;
    }
    if (state === undefined) {
      if (entry.hold !== null) {
        control(sourceId, 'play');
      }
    } else if (state === 'paused') {
      control(sourceId, 'pause');
    } else if (state === 'stopped') {
      control(sourceId, 'stop');
    } else if (entry.hold !== 'ended') {
      holdEnded(sourceId, entry);
    }
  };

  /**
   * Follows what Bridge holds. Bridge wins: a film it lists is paused, stopped or at its end, and
   * a film it does not list plays, also one the operator paused while Bridge was away.
   */
  const applyHeld = (held: readonly HeldFilm[]) => {
    const byId = new Map(held.map((item) => [item.sourceId, item.state]));
    for (const sourceId of [...entries.keys()]) {
      followOne(sourceId, byId.get(sourceId));
    }
  };

  /**
   * Steers one film toward Bridge's sound: `positionMs` from the latest `audio.levels`, or `null`
   * when Bridge gives no position for it, which also gives the film's rate back at once. Called
   * before the browser's own copy of the sound is unmuted, so that copy never plays at a rate.
   */
  const steer = (sourceId: string, positionMs: number | null, at: number = now()) => {
    const entry = entries.get(sourceId);
    if (!entry) {
      return;
    }
    if (positionMs === null || !Number.isFinite(positionMs)) {
      if (entry.clock !== null || entry.element.playbackRate !== 1) {
        release(entry, false);
      }
      return;
    }
    if (at < entry.ignoreUntil) {
      return;
    }
    // The clock keeps listening while the film is left alone, so it is ready when it is not.
    entry.clock = stepFilmClock(entry.clock, positionMs, at);
    const { element } = entry;
    const durationMs = element.duration * 1000;
    const leftAlone =
      entry.hold !== null ||
      element.ended ||
      element.seeking ||
      element.readyState < READY_TO_PLAY ||
      !Number.isFinite(durationMs) ||
      durationMs <= 0 ||
      hidden();
    if (leftAlone) {
      setRate(element, 1);
      entry.sync = restFilmSync(entry.sync);
      return;
    }
    const result = stepFilmSync(entry.sync, {
      targetMs: filmPositionAt(entry.clock, at),
      currentMs: element.currentTime * 1000,
      durationMs,
      loop: element.loop,
      now: at,
      seekedAt: entry.seekedAt,
    });
    entry.sync = result.state;
    setRate(element, result.rate);
    if (result.seekToMs !== null) {
      element.currentTime = result.seekToMs / 1000;
    }
  };

  /** The film's run changed without an action here (loop on or off): old positions are stale. */
  const noteRunChange = (sourceId: string) => {
    const entry = entries.get(sourceId);
    if (entry) {
      release(entry, true);
    }
  };

  return {
    states,
    attach,
    control,
    steer,
    noteRunChange,
    applyHeld,
    followBridge: (provider: typeof held) => {
      held = provider;
    },
    /** The canvas must not start this film by itself: it is held, or it ended as "Once". */
    isHeld: (sourceId: string): boolean => {
      const entry = entries.get(sourceId);
      return Boolean(entry && (entry.hold !== null || (entry.element.ended && !entry.element.loop)));
    },
    stateOf: (sourceId: string): FilmState | null => states[sourceId] ?? null,
    has: (sourceId: string): boolean => entries.has(sourceId),
  };
};

export type FilmTransport = ReturnType<typeof createFilmTransport>;

/** The one registry of this tab. */
export const filmTransport: FilmTransport = createFilmTransport();
