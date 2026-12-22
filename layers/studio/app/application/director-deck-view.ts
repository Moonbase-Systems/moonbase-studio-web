import type { DirectorDecision } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import type { CameraShot } from '../models/studio.domain';
import { type DirectorBarView, evaluatedSceneIds, sceneShot } from './director-bar-view';

/** Track position of the "switch threshold" line: a rocket past it meets the threshold. */
export const DECK_THRESHOLD = 0.86;
/** Lowest track position, so a rocket never sits under the scene names. */
export const DECK_FLOOR = 0.12;
/** Scenes 1…9 (and Shift+1…9 on the orbit) have a key. */
export const DECK_KEYS = 9;
/** Bridge compares scores with the same tolerance (`decide.rs`). */
const EPSILON = 1e-9;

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
  state: 'program' | 'ready' | 'idle';
  effect: DeckPickEffect;
  contributions: { rule: string; value: number }[];
};
export type DeckSatellite = {
  sceneId: string;
  name: string;
  key: number | null;
  onProgram: boolean;
  effect: DeckPickEffect;
};
export type DeckNoteKey =
  | 'ready'
  | 'short'
  | 'manual'
  | 'none'
  | 'noAnalyses'
  | 'pausedOutside'
  | 'pausedReady'
  | 'pausedShort';
export type DeckLock = { elapsedMs: number; remainingMs: number; lit: number };

export type DirectorDeckView = {
  /** The track, the orbit and the readouts have something to show: the director runs (`auto` or `manual`). */
  shown: boolean;
  lanes: DeckLane[];
  satellites: DeckSatellite[];
  next: { sceneId: string; name: string; shot: CameraShot | null } | null;
  note: DeckNoteKey | null;
  /** Score the next scene lacks, `> 0`, only with `short` and `pausedShort`. */
  gap: number | null;
  /** "Until the change": `0` when Bridge switches at once, `null` when no change is coming. */
  countdownMs: number | null;
  lock: DeckLock | null;
  canCut: boolean;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The desk of no project, or of a director that shows nothing. */
export const EMPTY_DECK_VIEW: DirectorDeckView = {
  shown: false,
  lanes: [],
  satellites: [],
  next: null,
  note: null,
  gap: null,
  countdownMs: null,
  lock: null,
  canCut: false,
};

export const directorDeckView = (input: {
  bar: DirectorBarView;
  project: Pick<Project, 'scenes' | 'studio'>;
  decision: DirectorDecision | null;
  nowMs: number;
  keepsAuto: boolean;
  canPick: boolean;
}): DirectorDeckView => {
  const { bar, project, decision, nowMs, keepsAuto, canPick } = input;
  if (bar.status !== 'auto' && bar.status !== 'manual') {
    return EMPTY_DECK_VIEW;
  }

  const order = deckSceneOrder(project);
  const names = new Map(project.scenes.map((scene) => [scene.id, scene.name]));
  const scores = new Map(bar.scores.map((row) => [row.sceneId, row]));
  const programId = bar.program?.sceneId ?? null;
  const margin = bar.limits.switchMargin;
  const running = bar.status === 'auto' && !bar.paused;

  const programScore =
    programId !== null && order.lanes.includes(programId) ? (scores.get(programId)?.score ?? null) : null;

  // Candidates: rockets with a score, off Program. The best one wins, a tie goes to the earlier scene (decide.rs).
  let best: { sceneId: string; score: number } | null = null;
  for (const sceneId of order.lanes) {
    const row = scores.get(sceneId);
    if (sceneId !== programId && row && (best === null || row.score > best.score)) {
      best = { sceneId, score: row.score };
    }
  }
  const gapOf = (score: number) => (programScore === null ? null : programScore + margin - score);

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
    let position = DECK_FLOOR;
    let state: DeckLane['state'] = 'idle';
    if (sceneId === programId) {
      position = 1;
      state = 'program';
    } else if (score !== null) {
      const gap = gapOf(score);
      if (gap === null) {
        position = clamp(score * DECK_THRESHOLD, DECK_FLOOR, DECK_THRESHOLD);
        state = running && best?.sceneId === sceneId ? 'ready' : 'idle';
      } else {
        position = clamp(DECK_THRESHOLD - Math.max(0, gap) * DECK_THRESHOLD, DECK_FLOOR, DECK_THRESHOLD);
        state = running && gap <= EPSILON ? 'ready' : 'idle';
      }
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

  // The shot lock: only a rocket on Program that Bridge itself put there.
  let lock: DeckLock | null = null;
  if (running && programId !== null && order.lanes.includes(programId) && decision?.sceneId === programId) {
    const started = Date.parse(decision.at);
    if (!Number.isNaN(started)) {
      const elapsedMs = Math.max(0, nowMs - started);
      const minShotMs = bar.limits.minShotMs;
      lock =
        minShotMs <= 0
          ? { elapsedMs, remainingMs: 0, lit: 10 }
          : {
              elapsedMs,
              remainingMs: Math.max(0, minShotMs - elapsedMs),
              lit: Math.round(Math.min(1, elapsedMs / minShotMs) * 10),
            };
    }
  }

  let next: DirectorDeckView['next'] = null;
  let note: DeckNoteKey;
  let gap: number | null = null;
  let countdownMs: number | null = null;
  const nextOf = (sceneId: string): NonNullable<DirectorDeckView['next']> => ({
    sceneId,
    name: names.get(sceneId) ?? '',
    shot: sceneShot(project, sceneId),
  });

  if (bar.status === 'manual') {
    note = 'manual';
  } else if (best === null) {
    note = 'none';
  } else if (bar.scores.length > 0 && bar.scores.every((row) => row.contributions.length === 0)) {
    note = 'noAnalyses';
  } else {
    next = nextOf(best.sceneId);
    const bestGap = gapOf(best.score);
    const ready = bestGap === null || bestGap <= EPSILON;
    if (bar.paused) {
      note = bestGap === null ? 'pausedOutside' : ready ? 'pausedReady' : 'pausedShort';
      gap = note === 'pausedShort' ? bestGap : null;
    } else if (bestGap === null) {
      note = 'ready';
      countdownMs = 0;
    } else if (ready) {
      note = 'ready';
      countdownMs = lock?.remainingMs ?? null;
    } else {
      note = 'short';
      gap = bestGap;
    }
  }

  return {
    shown: true,
    lanes,
    satellites,
    next,
    note,
    gap,
    countdownMs,
    lock,
    canCut: next !== null && canPick,
  };
};
