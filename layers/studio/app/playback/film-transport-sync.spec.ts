import { describe, expect, it, vi } from 'vitest';

import { createFilmTransport, FILM_ACTION_GUARD_MS, type FilmElement } from './film-transport';

/** A deterministic random source, so a failing run can be repeated. */
const random = (seed: number) => {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
};

/** A film that plays in simulated time. A seek stalls it for `seekMs`, then it plays on from there. */
const simulatedFilm = (options: {
  durationMs: number;
  loop: boolean;
  seekMs: () => number;
  landsOffMs?: () => number;
}) => {
  const listeners = new Map<string, Set<() => void>>();
  const emit = (type: string) => listeners.get(type)?.forEach((listener) => listener());
  let positionMs = 0;
  let seekEndsAt: number | null = null;
  let seekTarget = 0;
  let clockMs = 0;
  let seeks = 0;
  let rate = 1;
  let ended = false;
  const element = {
    duration: options.durationMs / 1000,
    readyState: 4,
    loop: options.loop,
    get ended() {
      return ended;
    },
    get seeking() {
      return seekEndsAt !== null;
    },
    get playbackRate() {
      return rate;
    },
    set playbackRate(value: number) {
      rate = value;
    },
    get currentTime() {
      return positionMs / 1000;
    },
    set currentTime(value: number) {
      seeks += 1;
      seekTarget = value * 1000 + (options.landsOffMs?.() ?? 0);
      positionMs = value * 1000;
      seekEndsAt = clockMs + options.seekMs();
    },
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    addEventListener: (type: string, listener: () => void) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener: (type: string, listener: () => void) => listeners.get(type)?.delete(listener),
  };
  const advance = (toMs: number) => {
    const step = toMs - clockMs;
    clockMs = toMs;
    if (seekEndsAt !== null) {
      if (toMs >= seekEndsAt) {
        seekEndsAt = null;
        positionMs = seekTarget;
        emit('seeked');
      }
      return;
    }
    positionMs += step * rate;
    if (positionMs >= options.durationMs) {
      if (options.loop) {
        positionMs -= options.durationMs;
      } else {
        positionMs = options.durationMs;
        ended = true;
      }
    }
  };
  return {
    element: element as unknown as FilmElement,
    advance,
    get seeks() {
      return seeks;
    },
    get positionMs() {
      return positionMs;
    },
  };
};

type Run = { errors: number[]; seeks: number; rates: number };

/**
 * Bridge's sound runs from `startMs` on its own clock, and sends its position every 66.7 ms; each
 * event arrives 0 to `jitterMs` late. The canvas film starts at 0. Returns the error of the picture
 * against the sound, sampled every 5 ms from `settleMs` on.
 */
const run = (setup: {
  durationMs: number;
  periodMs?: number;
  loop: boolean;
  startMs: number;
  seekMs?: () => number;
  landsOffMs?: () => number;
  jitterMs?: number;
  seconds: number;
  settleMs?: number;
}): Run => {
  const next = random(11);
  const period = setup.periodMs ?? setup.durationMs;
  const film = simulatedFilm({
    durationMs: setup.durationMs,
    loop: setup.loop,
    seekMs: setup.seekMs ?? (() => 300),
    landsOffMs: setup.landsOffMs,
  });
  let now = 0;
  const transport = createFilmTransport({ now: () => now, hidden: () => false });
  transport.attach('film', film.element);
  const events: { sentAt: number; arrival: number }[] = [];
  let last = 0;
  for (let sentAt = 0; sentAt < setup.seconds * 1000; sentAt += 66.7) {
    last = Math.max(last, sentAt + next() * (setup.jitterMs ?? 0));
    events.push({ sentAt, arrival: last });
  }
  const sound = (at: number) => {
    const raw = setup.startMs + at;
    return setup.loop ? raw % period : Math.min(raw, setup.durationMs);
  };
  const errors: number[] = [];
  let cursor = 0;
  let rates = 0;
  let lastRate = 1;
  for (let t = 0; t <= setup.seconds * 1000; t += 5) {
    now = t;
    film.advance(t);
    for (let event = events[cursor]; event && event.arrival <= t; event = events[cursor]) {
      transport.steer('film', sound(event.sentAt), t);
      cursor += 1;
    }
    if (film.element.playbackRate !== lastRate) {
      rates += 1;
      lastRate = film.element.playbackRate;
    }
    if (t >= (setup.settleMs ?? 2000)) {
      let error = sound(t) - film.positionMs;
      if (setup.loop) {
        error =
          ((((error + setup.durationMs / 2) % setup.durationMs) + setup.durationMs) % setup.durationMs) -
          setup.durationMs / 2;
      }
      errors.push(Math.abs(error));
    }
  }
  return { errors, seeks: film.seeks, rates };
};

const percentile = (values: number[], q: number) => [...values].sort((a, b) => a - b)[Math.floor(values.length * q)];

describe('film transport steering, simulated', () => {
  it('lands a 2 s loop within 50 ms from 2 s on, after a seek that takes 300 ms (F5 case)', () => {
    const result = run({ durationMs: 2000, periodMs: 2019, loop: true, startMs: 1300, jitterMs: 60, seconds: 60 });
    expect(percentile(result.errors, 0.95)).toBeLessThan(50);
    expect(Math.max(...result.errors)).toBeLessThan(100);
    expect(result.seeks).toBeLessThanOrEqual(2);
  });

  it('lands a long once film where Bridge already is, with one seek', () => {
    const result = run({ durationMs: 600_000, loop: false, startMs: 300_000, jitterMs: 30, seconds: 30 });
    expect(percentile(result.errors, 0.95)).toBeLessThan(50);
    expect(Math.max(...result.errors)).toBeLessThan(100);
    expect(result.seeks).toBe(1);
  });

  it('holds a 15 s loop in step through its seams with no seeks after the first', () => {
    const result = run({
      durationMs: 15_000,
      periodMs: 15_004,
      loop: true,
      startMs: 0,
      jitterMs: 10,
      seconds: 60,
      settleMs: 100,
    });
    expect(Math.max(...result.errors)).toBeLessThan(50);
    expect(result.seeks).toBe(0);
  });

  it('does not seek again and again when the browser cannot land', () => {
    const next = random(3);
    const result = run({
      durationMs: 20_000,
      loop: true,
      startMs: 7000,
      seconds: 40,
      landsOffMs: () => 400 + next() * 800,
      settleMs: 100_000,
    });
    expect(result.seeks).toBeLessThanOrEqual(12);
  });
});

describe('film transport steering', () => {
  const setup = () => {
    let now = 0;
    const film = simulatedFilm({ durationMs: 10_000, loop: true, seekMs: () => 1 });
    const transport = createFilmTransport({ now: () => now, hidden: () => false });
    transport.attach('film', film.element);
    return {
      film,
      transport,
      at: (time: number) => {
        now = time;
        film.advance(time);
      },
    };
  };

  it('ignores the positions that were sent before a Restart was heard', () => {
    const { film, transport, at } = setup();
    at(1000);
    transport.control('film', 'restart');
    at(1100);
    // Old readings: Bridge was at 8 s. Two in a row would seek if they counted.
    transport.steer('film', 8000, 1100);
    transport.steer('film', 8067, 1167);
    expect(film.seeks).toBe(1); // only the restart itself
    at(1000 + FILM_ACTION_GUARD_MS + 1);
    // New readings, close to the film: nothing to seek for.
    transport.steer('film', film.positionMs + 20, 1501);
    at(1568);
    transport.steer('film', film.positionMs + 20, 1568);
    expect(film.seeks).toBe(1);
  });

  it('catches up fast right after a Restart, and gently once it was in step', () => {
    const { film, transport, at } = setup();
    at(1000);
    transport.control('film', 'restart');
    at(1010);
    const follow = (from: number, to: number, sound: (t: number) => number) => {
      for (let t = from; t <= to; t += 67) {
        at(t);
        transport.steer('film', sound(t), t);
      }
    };
    // Bridge's sound starts 160 ms after the picture.
    follow(1077, 2500, (t) => t - 1170);
    expect(film.seeks).toBe(1); // only the restart itself
    expect(Math.abs(film.positionMs - (2500 - 1170))).toBeLessThan(30);
    // The same distance later on is taken back without a speed that shows.
    follow(2567, 2900, (t) => t - 1170 + 160);
    expect(film.seeks).toBe(1);
    expect(film.element.playbackRate).toBeGreaterThan(1);
    expect(film.element.playbackRate).toBeLessThanOrEqual(1.1);
  });

  it('gives the rate back at once when Bridge sends no position', () => {
    const { film, transport, at } = setup();
    at(100);
    transport.steer('film', 160, 100);
    expect(film.element.playbackRate).toBeGreaterThan(1);
    transport.steer('film', null, 166);
    expect(film.element.playbackRate).toBe(1);
  });

  it('leaves a held film, an ended film and a hidden tab alone, at rate 1', () => {
    const { film, transport, at } = setup();
    at(100);
    transport.control('film', 'pause');
    at(700);
    transport.steer('film', 5000, 700);
    transport.steer('film', 5067, 767);
    expect(film.seeks).toBe(0);
    expect(film.element.playbackRate).toBe(1);

    let hidden = true;
    const other = simulatedFilm({ durationMs: 10_000, loop: true, seekMs: () => 1 });
    const transport2 = createFilmTransport({ now: () => 0, hidden: () => hidden });
    transport2.attach('film', other.element);
    transport2.steer('film', 5000, 0);
    transport2.steer('film', 5067, 67);
    expect(other.seeks).toBe(0);
    hidden = false;
    transport2.steer('film', 5134, 134);
    transport2.steer('film', 5201, 201);
    expect(other.seeks).toBe(1);
  });

  it('leaves a film alone while the browser is seeking it for another reason', () => {
    const { film, transport, at } = setup();
    at(100);
    film.element.currentTime = 0.1;
    expect(film.element.seeking).toBe(true);
    transport.steer('film', 160, 100);
    transport.steer('film', 227, 167);
    expect(film.element.playbackRate).toBe(1);
    expect(film.seeks).toBe(1);
  });

  it('does nothing for a film without a known length', () => {
    const { film, transport } = setup();
    (film.element as unknown as { duration: number }).duration = Number.POSITIVE_INFINITY;
    transport.steer('film', 5000, 0);
    transport.steer('film', 5067, 67);
    expect(film.seeks).toBe(0);
    (film.element as unknown as { duration: number }).duration = Number.NaN;
    transport.steer('film', 5134, 134);
    expect(film.seeks).toBe(0);
    expect(film.element.playbackRate).toBe(1);
  });

  it('does not take a step back at the loop seam for a restart', () => {
    const { film, transport, at } = setup();
    at(0);
    // The film is where Bridge is; the position wraps at 10 s while the film wraps with it.
    for (let t = 0; t <= 12_000; t += 67) {
      at(t);
      transport.steer('film', t % 10_000, t);
    }
    expect(film.seeks).toBe(0);
  });
});
