import type { Project } from '../models/project.domain';
import {
  type DirectorBarView,
  type DirectorContribution,
  type DirectorNextView,
  evaluatedSceneIds,
} from './director-bar-view';

/** Track position of the highest score: short of Program, which only the scene on it reaches. */
export const DECK_TOP = 0.86;
/** Lowest track position, so a rocket never sits under the scene names. */
export const DECK_FLOOR = 0.12;
/** Scenes 1…9 (and Shift+1…9 on the orbit) have a key. */
export const DECK_KEYS = 9;

export type DeckSceneOrder = { lanes: string[]; orbit: string[] };

/** Rockets: the director's scenes in document order. Orbit: every other scene, in document order. */
export const deckSceneOrder = (project: Pick<Project, 'scenes' | 'studio'>): DeckSceneOrder => {
  const lanes = evaluatedSceneIds(project);
  const inLanes = new Set(lanes);
  return { lanes, orbit: project.scenes.map((scene) => scene.id).filter((id) => !inLanes.has(id)) };
};

/** The scene behind key `n` (1…9), Shift for the orbit. The one entry point for part K8. */
export const deckSceneForKey = (order: DeckSceneOrder, key: { orbit: boolean; n: number }): string | null => {
  if (!Number.isInteger(key.n) || key.n < 1 || key.n > DECK_KEYS) {
    return null;
  }
  return (key.orbit ? order.orbit : order.lanes)[key.n - 1] ?? null;
};

export type DeckPickEffect = 'keepsAuto' | 'resumes' | 'pauses' | 'plain' | 'onProgram';
export type DeckLane = {
  sceneId: string;
  name: string;
  key: number | null;
  score: number | null;
  /** 0…1 of the track; 1 is Program. */
  position: number;
  /** `next`: the plugin announced this scene. */
  state: 'program' | 'next' | 'idle';
  effect: DeckPickEffect;
  contributions: DirectorContribution[];
};
export type DeckSatellite = {
  sceneId: string;
  name: string;
  key: number | null;
  onProgram: boolean;
  effect: DeckPickEffect;
};
/** What the desk says under "Next". */
export type DeckNoteKey = 'announced' | 'none' | 'manual' | 'paused';

export type DirectorDeckView = {
  /** The track, the orbit and the readouts have something to show: the director runs (`auto` or `manual`). */
  shown: boolean;
  lanes: DeckLane[];
  satellites: DeckSatellite[];
  next: DirectorNextView | null;
  note: DeckNoteKey | null;
  /** "Until the change", `null` without an announced time or while the director does not cut. */
  countdownMs: number | null;
  canCut: boolean;
  /** There is an announcement to cancel. */
  canCancel: boolean;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The desk of no project, or of a director that shows nothing. */
export const EMPTY_DECK_VIEW: DirectorDeckView = {
  shown: false,
  lanes: [],
  satellites: [],
  next: null,
  note: null,
  countdownMs: null,
  canCut: false,
  canCancel: false,
};

export const directorDeckView = (input: {
  bar: DirectorBarView;
  project: Pick<Project, 'scenes' | 'studio'>;
  nowMs: number;
  keepsAuto: boolean;
  canPick: boolean;
}): DirectorDeckView => {
  const { bar, project, nowMs, keepsAuto, canPick } = input;
  if (bar.status !== 'auto' && bar.status !== 'manual') {
    return EMPTY_DECK_VIEW;
  }

  const order = deckSceneOrder(project);
  const names = new Map(project.scenes.map((scene) => [scene.id, scene.name]));
  const scores = new Map(bar.scores.map((row) => [row.sceneId, row]));
  const programId = bar.program?.sceneId ?? null;
  const next = bar.next;

  const laneEffect = (sceneId: string): DeckPickEffect => {
    if (sceneId === programId) {
      return 'onProgram';
    }
    if (bar.status === 'auto' && keepsAuto) {
      return bar.paused ? 'resumes' : 'keepsAuto';
    }
    return 'plain';
  };
  const satelliteEffect = (sceneId: string): DeckPickEffect => {
    if (sceneId === programId) {
      return 'onProgram';
    }
    return bar.status === 'auto' && keepsAuto ? 'pauses' : 'plain';
  };

  const lanes: DeckLane[] = order.lanes.map((sceneId, index) => {
    const row = scores.get(sceneId);
    const score = row?.score ?? null;
    let position = score === null ? DECK_FLOOR : clamp(score * DECK_TOP, DECK_FLOOR, DECK_TOP);
    let state: DeckLane['state'] = next?.sceneId === sceneId ? 'next' : 'idle';
    if (sceneId === programId) {
      position = 1;
      state = 'program';
    }
    return {
      sceneId,
      name: names.get(sceneId) ?? '',
      key: index < DECK_KEYS ? index + 1 : null,
      score,
      position,
      state,
      effect: laneEffect(sceneId),
      contributions: row?.contributions ?? [],
    };
  });

  const satellites: DeckSatellite[] = order.orbit.map((sceneId, index) => ({
    sceneId,
    name: names.get(sceneId) ?? '',
    key: index < DECK_KEYS ? index + 1 : null,
    onProgram: sceneId === programId,
    effect: satelliteEffect(sceneId),
  }));

  let note: DeckNoteKey = next ? 'announced' : 'none';
  if (bar.status === 'manual') {
    note = 'manual';
  } else if (bar.paused) {
    note = 'paused';
  }
  const countdownMs = note === 'announced' && next?.atMs != null ? Math.max(0, next.atMs - nowMs) : null;

  return {
    shown: true,
    lanes,
    satellites,
    next,
    note,
    countdownMs,
    canCut: next !== null && canPick,
    canCancel: next !== null,
  };
};
