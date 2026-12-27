import { describe, expect, it } from 'vitest';

import type { DirectorDecision, DirectorStatePayload } from '../models/bridge/contract.generated';
import type { SceneElement } from '../models/scene-element.domain';
import type { StudioCamera, VirtualStudio } from '../models/studio.domain';
import { directorBarView } from './director-bar-view';
import { DECK_FLOOR, DECK_THRESHOLD, deckSceneForKey, deckSceneOrder, directorDeckView } from './director-deck-view';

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
    settings: {},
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
    project: project(),
    programSceneId: program,
    onAir: false,
    nowMs: NOW,
  });
  return directorDeckView({
    bar,
    project: project(),
    decision: stateValue.decision ?? null,
    nowMs: NOW,
    keepsAuto: extra.keepsAuto ?? true,
    canPick: extra.canPick ?? true,
  });
};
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

  it('places a rocket by the score it lacks to the threshold', () => {
    // gap = 0.8 + 0.15 - 0.4 = 0.55
    const result = deck(state());
    expect(lane(result, 's-both').position).toBeCloseTo(DECK_THRESHOLD - 0.55 * DECK_THRESHOLD, 9);
    expect(lane(result, 's-both').state).toBe('idle');
  });

  it('puts a rocket that leads by enough on the threshold, ready', () => {
    const result = deck(state({ scores: [score('s-anna', 0.3), score('s-both', 0.7), score('s-wide', 0.1)] }));
    expect(lane(result, 's-both')).toMatchObject({ position: DECK_THRESHOLD, state: 'ready' });
  });

  it('keeps a far rocket at the floor', () => {
    const result = deck(state({ scores: [score('s-anna', 1), score('s-both', 0), score('s-wide', 0)] }));
    expect(lane(result, 's-both').position).toBe(DECK_FLOOR);
  });

  it('counts a rocket exactly on the threshold as ready', () => {
    // 0.5 + 0.15 - 0.65 is not exactly 0 in floating point.
    const result = deck(state({ scores: [score('s-anna', 0.5), score('s-both', 0.65), score('s-wide', 0.1)] }));
    expect(lane(result, 's-both')).toMatchObject({ position: DECK_THRESHOLD, state: 'ready' });
  });

  it('parks a rocket without a score at the floor', () => {
    const result = deck(state({ scores: [score('s-anna', 0.8), score('s-both', 0.4)] }));
    expect(lane(result, 's-wide')).toMatchObject({ position: DECK_FLOOR, state: 'idle', score: null });
  });

  it('places rockets by their own score when Program is on the orbit, and readies the best one', () => {
    const result = deck(
      state({ decision: decision('s-break'), scores: [score('s-anna', 0.3), score('s-both', 0.6)] }),
      {
        program: 's-break',
      },
    );
    expect(lane(result, 's-both').position).toBeCloseTo(0.6 * DECK_THRESHOLD, 9);
    expect(lane(result, 's-both').state).toBe('ready');
    expect(lane(result, 's-anna').state).toBe('idle');
    expect(result.next?.sceneId).toBe('s-both');
    expect(result.note).toBe('ready');
    expect(result.countdownMs).toBe(0);
    expect(result.satellites.find((item) => item.sceneId === 's-break')?.onProgram).toBe(true);
  });

  it('names the earlier scene of a tie as next', () => {
    const result = deck(state({ scores: [score('s-anna', 0.8), score('s-both', 0.4), score('s-wide', 0.4)] }));
    expect(result.next?.sceneId).toBe('s-both');
  });

  it('carries the contributions of a score', () => {
    expect(lane(deck(state()), 's-both').contributions).toEqual([{ rule: 'speaker', value: 0.4 }]);
  });
});

describe('directorDeckView: next, note, countdown', () => {
  it('says a rocket is short of the threshold', () => {
    const result = deck(state());
    expect(result.next).toMatchObject({ sceneId: 's-both', shot: 'close' });
    expect(result.note).toBe('short');
    expect(result.gap).toBeCloseTo(0.55, 9);
    expect(result.countdownMs).toBeNull();
  });

  it('has no next scene when the only director scene is on Program', () => {
    const result = deck(state({ scores: [score('s-anna', 0.8)] }));
    expect(result.next).toBeNull();
    expect(result.note).toBe('none');
    expect(result.canCut).toBe(false);
  });

  it('counts down the shot lock for a ready scene', () => {
    const ready = { scores: [score('s-anna', 0.3), score('s-both', 0.7)] };
    const result = deck(state({ ...ready, decision: decision('s-anna', 1200) }));
    expect(result.note).toBe('ready');
    expect(result.lock).toEqual({ elapsedMs: 1200, remainingMs: 1800, lit: 4 });
    expect(result.countdownMs).toBe(1800);
  });

  it('releases the lock after the minimum shot time', () => {
    const ready = { scores: [score('s-anna', 0.3), score('s-both', 0.7)] };
    const result = deck(state({ ...ready, decision: decision('s-anna', 5000) }));
    expect(result.lock).toEqual({ elapsedMs: 5000, remainingMs: 0, lit: 10 });
    expect(result.countdownMs).toBe(0);
  });

  it('treats a decision from the future as no time passed', () => {
    const result = deck(state({ decision: decision('s-anna', -4000) }));
    expect(result.lock).toEqual({ elapsedMs: 0, remainingMs: 3000, lit: 0 });
  });

  it('has no lock without a decision, and no countdown for a ready scene', () => {
    const result = deck(state({ decision: null, scores: [score('s-anna', 0.3), score('s-both', 0.7)] }));
    expect(result.lock).toBeNull();
    expect(result.note).toBe('ready');
    expect(result.countdownMs).toBeNull();
  });

  it('has no lock when the decision names another scene than Program', () => {
    const result = deck(state({ decision: decision('s-both') }));
    expect(result.lock).toBeNull();
  });

  it('waits while paused with Program on the orbit', () => {
    const result = deck(
      state({ paused: true, decision: decision('s-break'), scores: [score('s-anna', 0.3), score('s-both', 0.6)] }),
      { program: 's-break' },
    );
    expect(result.note).toBe('pausedOutside');
    expect(result.countdownMs).toBeNull();
    expect(result.lock).toBeNull();
    expect(result.lanes.every((item) => item.state !== 'ready')).toBe(true);
    expect(result.satellites.find((item) => item.sceneId === 's-break')?.onProgram).toBe(true);
  });

  it('tells a paused lead from a paused shortfall', () => {
    const lead = deck(state({ paused: true, scores: [score('s-anna', 0.3), score('s-both', 0.7)] }));
    expect(lead.note).toBe('pausedReady');
    expect(lead.gap).toBeNull();
    const short = deck(state({ paused: true }));
    expect(short.note).toBe('pausedShort');
    expect(short.gap).toBeCloseTo(0.55, 9);
    expect(short.countdownMs).toBeNull();
    expect(short.lock).toBeNull();
  });

  it('says every analysis is off when no score has a contribution', () => {
    const result = deck(
      state({ scores: [score('s-anna', 0, false), score('s-both', 0, false), score('s-wide', 0, false)] }),
    );
    expect(result.note).toBe('noAnalyses');
    expect(result.next).toBeNull();
  });
});

describe('directorDeckView: modes and states', () => {
  it('has no next scene in manual takeover but still places the rockets', () => {
    const result = deck(state({ mode: 'manual' }));
    expect(result.shown).toBe(true);
    expect(result.note).toBe('manual');
    expect(result.next).toBeNull();
    expect(result.canCut).toBe(false);
    expect(result.lanes.map((item) => item.effect)).toEqual(['onProgram', 'plain', 'plain']);
    expect(lane(result, 's-both').position).toBeCloseTo(DECK_THRESHOLD - 0.55 * DECK_THRESHOLD, 9);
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
    expect(deck(state(), { canPick: false }).canCut).toBe(false);
    expect(deck(state(), { canPick: true }).canCut).toBe(true);
  });
});
