import { describe, expect, it, vi } from 'vitest';

import { createFilmTransport, type FilmElement, filmStateOf } from './film-transport';

const fakeFilm = () => {
  const listeners = new Map<string, Set<() => void>>();
  const element = {
    ended: false,
    duration: 10,
    seeking: false,
    readyState: 4,
    currentTime: 4,
    playbackRate: 1,
    loop: false,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    addEventListener: (type: string, listener: () => void) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener: (type: string, listener: () => void) => listeners.get(type)?.delete(listener),
  };
  const emit = (type: string) => listeners.get(type)?.forEach((listener) => listener());
  return { element: element as FilmElement & typeof element, emit, listeners };
};

describe('filmStateOf', () => {
  it('lets a hold win, then looks at the end', () => {
    expect(filmStateOf('paused', true)).toBe('paused');
    expect(filmStateOf(null, true)).toBe('ended');
    expect(filmStateOf(null, false)).toBe('playing');
  });
});

describe('film transport', () => {
  it('pauses the element, keeps the position, and plays on', () => {
    const { element } = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', element);
    expect(transport.control('film', 'pause')).toBe(true);
    expect(element.pause).toHaveBeenCalledTimes(1);
    expect(element.currentTime).toBe(4);
    expect(transport.stateOf('film')).toBe('paused');
    expect(transport.isHeld('film')).toBe(true);
    transport.control('film', 'play');
    expect(element.play).toHaveBeenCalledTimes(1);
    expect(transport.stateOf('film')).toBe('playing');
    expect(transport.isHeld('film')).toBe(false);
  });

  it('stops at the first frame and holds there', () => {
    const { element } = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', element);
    transport.control('film', 'stop');
    expect(element.pause).toHaveBeenCalled();
    expect(element.currentTime).toBe(0);
    expect(transport.stateOf('film')).toBe('stopped');
    expect(element.play).not.toHaveBeenCalled();
  });

  it('restarts from the start and plays, also from a hold', () => {
    const { element } = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', element);
    transport.control('film', 'pause');
    transport.control('film', 'restart');
    expect(element.currentTime).toBe(0);
    expect(element.play).toHaveBeenCalledTimes(1);
    expect(transport.stateOf('film')).toBe('playing');
  });

  it('plays an ended Once film from the start and reports it as ended', () => {
    const { element, emit } = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', element);
    element.ended = true;
    emit('ended');
    expect(transport.stateOf('film')).toBe('ended');
    expect(transport.isHeld('film')).toBe(true);
    transport.control('film', 'play');
    expect(element.currentTime).toBe(0);
    expect(element.play).toHaveBeenCalled();
  });

  it('does not call a looping film ended or held', () => {
    const { element } = fakeFilm();
    element.ended = true;
    element.loop = true;
    const transport = createFilmTransport();
    transport.attach('film', element);
    expect(transport.isHeld('film')).toBe(false);
  });

  it('drops the hold when the element changes, and the state when it goes', () => {
    const first = fakeFilm();
    const second = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', first.element);
    transport.control('film', 'pause');
    transport.attach('film', second.element);
    expect(transport.isHeld('film')).toBe(false);
    expect(transport.stateOf('film')).toBe('playing');
    expect([...first.listeners.values()].every((set) => set.size === 0)).toBe(true);
    transport.attach('film', null);
    expect(transport.stateOf('film')).toBeNull();
    expect(transport.control('film', 'play')).toBe(false);
  });

  it('keeps the hold when the same element is attached again', () => {
    const { element } = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', element);
    transport.control('film', 'pause');
    transport.attach('film', element);
    expect(transport.stateOf('film')).toBe('paused');
  });

  it('follows what Bridge holds, and plays a film it does not list', () => {
    const { element } = fakeFilm();
    const other = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', element);
    transport.attach('other', other.element);
    transport.applyHeld([{ sourceId: 'film', state: 'paused' }]);
    expect(transport.stateOf('film')).toBe('paused');
    expect(transport.stateOf('other')).toBe('playing');
    transport.applyHeld([{ sourceId: 'other', state: 'stopped' }]);
    expect(transport.stateOf('film')).toBe('playing');
    expect(element.play).toHaveBeenCalled();
    expect(transport.stateOf('other')).toBe('stopped');
    expect(other.element.currentTime).toBe(0);
  });

  it('holds a film that ended on Bridge at its last frame', () => {
    const { element } = fakeFilm();
    const transport = createFilmTransport();
    transport.attach('film', element);
    transport.applyHeld([{ sourceId: 'film', state: 'ended' }]);
    expect(transport.stateOf('film')).toBe('ended');
    expect(element.currentTime).toBe(10);
    expect(element.pause).toHaveBeenCalled();
    transport.applyHeld([{ sourceId: 'film', state: 'ended' }]);
    expect(element.pause).toHaveBeenCalledTimes(1);
    transport.applyHeld([]);
    expect(transport.stateOf('film')).toBe('playing');
    expect(element.play).toHaveBeenCalledTimes(1);
  });

  it('follows what Bridge holds for a film whose element appears after the list', () => {
    const transport = createFilmTransport();
    transport.followBridge((sourceId) => (sourceId === 'film' ? 'stopped' : undefined));
    const film = fakeFilm();
    transport.attach('film', film.element);
    expect(transport.stateOf('film')).toBe('stopped');
    expect(film.element.currentTime).toBe(0);
    const other = fakeFilm();
    transport.attach('other', other.element);
    expect(transport.stateOf('other')).toBe('playing');
  });

  it('follows nothing when Bridge gives no list', () => {
    const transport = createFilmTransport();
    transport.followBridge(() => null);
    const film = fakeFilm();
    transport.attach('film', film.element);
    expect(transport.stateOf('film')).toBe('playing');
    expect(film.element.pause).not.toHaveBeenCalled();
  });

  it('shows the last frame of an ended film once its length is known', () => {
    const transport = createFilmTransport();
    transport.followBridge(() => 'ended');
    const film = fakeFilm();
    film.element.duration = Number.NaN;
    transport.attach('film', film.element);
    expect(film.element.currentTime).toBe(4);
    film.element.duration = 8;
    film.emit('loadedmetadata');
    expect(film.element.currentTime).toBe(8);
  });
});
