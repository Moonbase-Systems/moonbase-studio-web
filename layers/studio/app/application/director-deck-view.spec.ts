import { describe, expect, it } from 'vitest';

import type { DirectorDecision, DirectorStatePayload } from '../models/bridge/contract.generated';
import type { SceneElement } from '../models/scene-element.domain';
import type { StudioCamera, VirtualStudio } from '../models/studio.domain';
import { directorPluginsState } from '../test-utils/director-demo';
import { directorBarView } from './director-bar-view';
import { DECK_FLOOR, DECK_TOP, deckSceneForKey, deckSceneOrder, directorDeckView } from './director-deck-view';

const camera = (id: string, sourceId: string, shot: StudioCamera['shot']): StudioCamera => ({
  id,
  name: `Name ${id}`,
  sourceId,
  position: { x: 1, z: 1 },
  height: 1.4,
  rotationDeg: 0,
  fovDeg: 60,
  shot,
  priority: 3,
  target: { mode: 'auto', personIds: [] },
});

const studio: VirtualStudio = {
  room: { width: 6, depth: 4 },
  cameras: [camera('cam-1', 'src-1', 'close'), camera('cam-2', 'src-2', 'close'), camera('cam-3', 'src-3', 'wide')],
  people: [{ id: 'anna', name: 'Anna', position: { x: 1, z: 1 }, rotationDeg: 0 }],
  microphones: [],
};

const scene = (id: string, sourceIds: string[], enabled = true) => ({
  id,
  name: `Scene ${id}`,
  settings: { director: { enabled } },
  elements: sourceIds.map(
    (sourceId) =>
      ({ id: `el-${id}-${sourceId}`, sourceId, visibility: true, type: 'camera' }) as unknown as SceneElement,
  ),
});

/** s-mixed draws a camera but its director switch is off, so it goes to the orbit with s-break. */
const project = (withStudio = true) =>
  ({
    scenes: [
      scene('s-anna', ['src-1']),
      scene('s-both', ['src-1', 'src-2']),
      scene('s-wide', ['src-3']),
      scene('s-break', []),
      scene('s-mixed', ['src-1', 'src-3'], false),
    ],
    studio: withStudio ? studio : undefined,
    settings: { director: { plugin: 'moonbase.podcast', values: {} } },
  }) as never;

const NOW = Date.parse('2026-12-19T18:00:15.6Z');
const iso = (agoMs: number) => new Date(NOW - agoMs).toISOString();
const score = (sceneId: string, value: number, withParts = true) => ({
  sceneId,
  score: value,
  contributions: withParts ? [{ rule: 'speaker', value }] : [],
});
const decision = (sceneId: string, agoMs = 5000): DirectorDecision => ({
  sceneId,
  at: iso(agoMs),
  reason: { code: 'speaker' },
});
const state = (overrides: Partial<DirectorStatePayload> = {}): DirectorStatePayload => ({
  mode: 'auto',
  failed: false,
  paused: false,
  decision: decision('s-anna'),
  signals: [],
  scores: [score('s-anna', 0.8), score('s-both', 0.4), score('s-wide', 0.2)],
  ...overrides,
});

const deck = (
  stateValue: DirectorStatePayload,
  extra: { program?: string | null; keepsAuto?: boolean; canPick?: boolean; availability?: 'ready' | 'offline' } = {},
) => {
  const program = extra.program === undefined ? 's-anna' : extra.program;
  const bar = directorBarView({
    availability: extra.availability ?? 'ready',
    state: stateValue,
    plugins: directorPluginsState(),
    project: project(),
    locale: 'en',
    programSceneId: program,
    onAir: false,
    nowMs: NOW,
  });
  return directorDeckView({
    bar,
    project: project(),
    nowMs: NOW,
    keepsAuto: extra.keepsAuto ?? true,
    canPick: extra.canPick ?? true,
  });
};
const next = (sceneId: string, inMs: number | null = 2500) => ({
  id: 'n-1',
  sceneId,
  at: inMs === null ? null : new Date(NOW + inMs).toISOString(),
  reason: { code: 'speaker' },
});
const lane = (result: ReturnType<typeof deck>, id: string) => result.lanes.find((item) => item.sceneId === id)!;

describe('deckSceneOrder', () => {
  it('puts the director scenes on rockets and the others on the orbit, both in document order', () => {
    expect(deckSceneOrder(project())).toEqual({
      lanes: ['s-anna', 's-both', 's-wide'],
      orbit: ['s-break', 's-mixed'],
    });
  });

  it('puts everything on the orbit without a studio', () => {
    expect(deckSceneOrder(project(false))).toEqual({
      lanes: [],
      orbit: ['s-anna', 's-both', 's-wide', 's-break', 's-mixed'],
    });
  });
});

describe('deckSceneForKey', () => {
  const order = deckSceneOrder(project());
  it('maps a key to a rocket and Shift to a satellite', () => {
    expect(deckSceneForKey(order, { orbit: false, n: 1 })).toBe('s-anna');
    expect(deckSceneForKey(order, { orbit: true, n: 1 })).toBe('s-break');
  });

  it('has nothing for 0, 10 and numbers past the scenes', () => {
    expect(deckSceneForKey(order, { orbit: false, n: 0 })).toBeNull();
    expect(deckSceneForKey(order, { orbit: false, n: 10 })).toBeNull();
    expect(deckSceneForKey(order, { orbit: false, n: 4 })).toBeNull();
    expect(deckSceneForKey(order, { orbit: true, n: 3 })).toBeNull();
  });

  it('gives the tenth rocket no key', () => {
    const many = { lanes: Array.from({ length: 10 }, (_, i) => `s-${i}`), orbit: [] };
    expect(deckSceneForKey(many, { orbit: false, n: 9 })).toBe('s-8');
    expect(deckSceneForKey(many, { orbit: false, n: 10 })).toBeNull();
  });
});

describe('directorDeckView: rockets', () => {
  it('numbers the rockets and puts Program at the end of the track', () => {
    const result = deck(state());
    expect(result.lanes.map((item) => item.key)).toEqual([1, 2, 3]);
    expect(lane(result, 's-anna')).toMatchObject({ position: 1, state: 'program', effect: 'onProgram' });
    expect(result.satellites.map((item) => [item.sceneId, item.key])).toEqual([
      ['s-break', 1],
      ['s-mixed', 2],
    ]);
  });

  it('places a rocket by its score, between the floor and the top', () => {
    const result = deck(state({ scores: [score('s-anna', 1), score('s-both', 0.5), score('s-wide', 0)] }));
    expect(lane(result, 's-both').position).toBeCloseTo(0.5 * DECK_TOP, 9);
    expect(lane(result, 's-wide').position).toBe(DECK_FLOOR);
    expect(lane(deck(state({ scores: [score('s-both', 1)] })), 's-both').position).toBe(DECK_TOP);
  });

  it('parks a rocket without a score at the floor', () => {
    const result = deck(state({ scores: [score('s-anna', 0.8)] }));
    expect(lane(result, 's-wide')).toMatchObject({ position: DECK_FLOOR, state: 'idle', score: null });
  });

  it('marks the announced scene, not the best one', () => {
    const result = deck(state({ next: next('s-wide') }));
    expect(lane(result, 's-wide').state).toBe('next');
    expect(lane(result, 's-both').state).toBe('idle');
  });

  it('carries the contributions of a score with the names of the tools', () => {
    expect(lane(deck(state()), 's-both').contributions).toEqual([{ rule: 'speaker', name: 'Who speaks', value: 0.4 }]);
  });
});

describe('directorDeckView: next, note, countdown', () => {
  it('has no next scene without an announcement', () => {
    const result = deck(state());
    expect(result).toMatchObject({ next: null, note: 'none', countdownMs: null, canCut: false, canCancel: false });
  });

  it('counts down to the announced time, never below zero', () => {
    const result = deck(state({ next: next('s-both') }));
    expect(result).toMatchObject({ note: 'announced', countdownMs: 2500, canCut: true, canCancel: true });
    expect(result.next).toMatchObject({ id: 'n-1', sceneId: 's-both', shot: 'close' });
    expect(deck(state({ next: next('s-both', -1000) })).countdownMs).toBe(0);
    expect(deck(state({ next: next('s-both', null) })).countdownMs).toBeNull();
  });

  it('does not count down while paused or in manual, but the announcement can be cancelled', () => {
    for (const [patch, note] of [
      [{ paused: true }, 'paused'],
      [{ mode: 'manual' as const }, 'manual'],
    ] as const) {
      const result = deck(state({ ...patch, next: next('s-both') }));
      expect(result).toMatchObject({ note, countdownMs: null, canCancel: true });
    }
  });
});

describe('directorDeckView: modes and states', () => {
  it('still places the rockets in manual takeover', () => {
    const result = deck(state({ mode: 'manual' }));
    expect(result.shown).toBe(true);
    expect(result.note).toBe('manual');
    expect(result.lanes.map((item) => item.effect)).toEqual(['onProgram', 'plain', 'plain']);
    expect(lane(result, 's-both').position).toBeCloseTo(0.4 * DECK_TOP, 9);
  });

  it('shows nothing for a failed director or without Bridge', () => {
    for (const result of [deck(state({ failed: true })), deck(state(), { availability: 'offline' })]) {
      expect(result).toMatchObject({ shown: false, lanes: [], satellites: [], canCut: false, next: null });
    }
  });

  it('names the effect of a click', () => {
    const auto = deck(state());
    expect(auto.lanes.map((item) => item.effect)).toEqual(['onProgram', 'keepsAuto', 'keepsAuto']);
    expect(auto.satellites.map((item) => item.effect)).toEqual(['pauses', 'pauses']);
    const paused = deck(state({ paused: true }));
    expect(paused.lanes.map((item) => item.effect)).toEqual(['onProgram', 'resumes', 'resumes']);
    const old = deck(state(), { keepsAuto: false });
    expect(old.lanes.map((item) => item.effect)).toEqual(['onProgram', 'plain', 'plain']);
    expect(old.satellites.map((item) => item.effect)).toEqual(['plain', 'plain']);
  });

  it('cannot cut when a pick cannot go out', () => {
    const announced = state({ next: next('s-both') });
    expect(deck(announced, { canPick: false }).canCut).toBe(false);
    expect(deck(announced).canCut).toBe(true);
  });
});
