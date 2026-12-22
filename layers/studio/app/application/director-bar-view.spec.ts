import { describe, expect, it } from 'vitest';

import type { DirectorStatePayload } from '../models/bridge/contract.generated';
import { bridgeHello, directorState, sessionState } from '../models/bridge/examples.generated';
import type { SceneElement } from '../models/scene-element.domain';
import type { StudioCamera, VirtualStudio } from '../models/studio.domain';
import type { BridgeConnectionState } from './bridge-connection';
import {
  bridgePausesDirector,
  directorAvailability,
  directorBarView,
  evaluatedSceneIds,
  INITIAL_DIRECTOR_STATE,
  occludedCameraIds,
  pickKeepsAuto,
  previewWithMode,
  previewWithPause,
  previewWithPick,
  sceneShot,
} from './director-bar-view';

const camera = (id: string, sourceId: string, shot: StudioCamera['shot'], personIds: string[]): StudioCamera => ({
  id,
  name: `Name ${id}`,
  sourceId,
  position: { x: 1, z: 1 },
  height: 1.4,
  rotationDeg: 0,
  fovDeg: 60,
  shot,
  priority: 3,
  target: { mode: 'auto', personIds },
});

const studio: VirtualStudio = {
  room: { width: 6, depth: 4 },
  cameras: [
    camera('cam-1', 'src-1', 'close', ['anna']),
    camera('cam-2', 'src-2', 'close', ['marek']),
    camera('cam-3', 'src-3', 'wide', ['anna', 'marek']),
  ],
  people: [
    { id: 'anna', name: 'Anna', position: { x: 1, z: 1 }, rotationDeg: 0 },
    { id: 'marek', name: 'Marek', position: { x: 2, z: 1 }, rotationDeg: 0 },
  ],
  microphones: [{ id: 'mic-1', name: 'Mic', channelId: 'ch-1', personId: 'anna', position: { x: 1, z: 1 } }],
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

const project = (enabled = true) =>
  ({
    scenes: [
      scene('s-anna', ['src-1'], enabled),
      scene('s-both', ['src-1', 'src-2'], enabled),
      scene('s-wide', ['src-3'], enabled),
      scene('s-break', [], enabled),
      scene('s-mixed', ['src-1', 'src-3'], enabled),
    ],
    studio,
    settings: {},
  }) as never;

const connected = (features: string[], session: object | null = sessionState.payload): BridgeConnectionState =>
  ({
    status: 'connected',
    hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features } },
    session,
    rtmp: null,
    devices: [],
    stats: [],
    sourceErrors: {},
    monitor: null,
    recording: null,
    benchmark: null,
    media: null,
    modules: null,
    hotkeys: null,
    windows: null,
  }) as unknown as BridgeConnectionState;

const NOW = Date.parse('2026-12-19T18:00:15.6Z');
const state = (overrides: Partial<DirectorStatePayload> = {}): DirectorStatePayload => ({
  mode: 'auto',
  failed: false,
  decision: null,
  signals: [],
  scores: [],
  ...overrides,
});
const view = (stateValue: DirectorStatePayload | null, overrides: object = {}) =>
  directorBarView({
    availability: 'ready',
    state: stateValue,
    project: project(),
    programSceneId: 's-anna',
    onAir: false,
    nowMs: NOW,
    ...overrides,
  });
const decision = (code: string, extra: object = {}, at = '2026-12-19T18:00:03.2Z') => ({
  sceneId: 's-anna',
  at,
  reason: { code, ...extra },
});

describe('directorAvailability', () => {
  it('is offline without a connection and incompatible for a wrong contract', () => {
    expect(directorAvailability({ status: 'stopped' }, 'p')).toBe('offline');
    expect(directorAvailability({ status: 'offline', attempt: 1 }, 'p')).toBe('offline');
    expect(directorAvailability({ status: 'incompatible' } as unknown as BridgeConnectionState, 'p')).toBe(
      'incompatible',
    );
  });

  it('needs the director flag, a loaded session and the same project', () => {
    expect(directorAvailability(connected([]), 'p')).toBe('no-director');
    expect(directorAvailability(connected(['director'], null), 'p')).toBe('not-loaded');
    expect(directorAvailability(connected(['director'], { ...sessionState.payload, state: 'idle' }), 'p')).toBe(
      'not-loaded',
    );
    expect(
      directorAvailability(connected(['director'], { ...sessionState.payload, state: 'ready', projectId: 'x' }), 'p'),
    ).toBe('other-project');
    expect(
      directorAvailability(connected(['director'], { ...sessionState.payload, state: 'running', projectId: 'p' }), 'p'),
    ).toBe('ready');
  });
});

describe('directorBarView', () => {
  it('reads a missing state as the initial one', () => {
    const result = view(null);
    expect(result.status).toBe('manual');
    expect(result.canSetMode).toEqual({ auto: true, manual: false });
    expect(result.reason).toEqual({ key: 'none' });
  });

  it('reports a failure and shows nothing else', () => {
    const result = view(state({ mode: 'manual', failed: true }));
    expect(result.status).toBe('failed');
    expect(result.canSetMode).toEqual({ auto: false, manual: false });
    expect(result.people).toEqual([]);
    expect(result.scores).toEqual([]);
  });

  it('has no scenes to score when none is enabled, and lets auto be left', () => {
    const result = view(state({ mode: 'auto' }), { project: project(false) });
    expect(result.status).toBe('no-scenes');
    expect(result.canSetMode).toEqual({ auto: false, manual: true });
  });

  it('shows nothing of the director without one', () => {
    const result = view(state(), { availability: 'no-director' });
    expect(result.status).toBe('no-director');
    expect(result.program).toBeNull();
    expect(result.reason).toBeNull();
    expect(result.people).toEqual([]);
    expect(result.scores).toEqual([]);
  });

  it('names the reason of the decision', () => {
    const reasonOf = (code: string, extra: object = {}) => view(state({ decision: decision(code, extra) })).reason;
    expect(reasonOf('speaker', { personId: 'anna', cameraId: 'cam-1' })).toEqual({
      key: 'speaker',
      person: 'Anna',
      camera: 'Name cam-1',
    });
    expect(reasonOf('speaker')).toEqual({ key: 'speakerMany' });
    expect(reasonOf('speaker', { personId: 'ghost' })).toEqual({ key: 'speakerMany' });
    expect(reasonOf('silence_wide')).toEqual({ key: 'silenceWide' });
    expect(reasonOf('score')).toEqual({ key: 'score' });
    expect(reasonOf('operator')).toEqual({ key: 'operatorPick' });
    expect(reasonOf('xyz')).toEqual({ key: 'unknown' });
    expect(reasonOf('camera_occluded', { cameraId: 'cam-2' })).toEqual({ key: 'cameraOccluded', camera: 'Name cam-2' });
    expect(reasonOf('camera_occluded', { cameraId: 'ghost' })).toEqual({ key: 'unknown' });
    expect(reasonOf('face_missing', { cameraId: 'cam-2' })).toEqual({ key: 'faceMissing', camera: 'Name cam-2' });
    expect(reasonOf('face_missing', { cameraId: 'ghost' })).toEqual({ key: 'unknown' });
  });

  it('describes the scene on Program', () => {
    const result = view(state({ decision: decision('score', {}, '2026-12-19T18:00:03.2Z') }));
    expect(result.program).toMatchObject({ sceneId: 's-anna', name: 'Scene s-anna', shot: 'close', seconds: 12 });
  });

  it('never counts negative seconds, and skips the time of another scene', () => {
    const future = view(state({ decision: decision('score', {}, '2026-12-19T18:01:00Z') }));
    expect(future.program?.seconds).toBe(0);
    const other = view(state({ decision: decision('score') }), { programSceneId: 's-wide' });
    expect(other.program?.seconds).toBeNull();
    const foreign = view(state(), { programSceneId: 'elsewhere' });
    expect(foreign.program?.name).toBeNull();
  });

  it('turns signals into rows of people', () => {
    const anna = 'person-anna';
    const renamed = directorState.payload.signals.map((signal) => ({
      ...signal,
      subject: { ...signal.subject, id: signal.subject.id === anna ? 'anna' : 'marek' },
    }));
    const result = view({ ...state(), signals: renamed as DirectorStatePayload['signals'] });
    expect(result.people[0]).toMatchObject({ personId: 'anna', state: 'speaking', lit: 6 });
    expect(result.people[1]).toMatchObject({ personId: 'marek', state: 'no-microphone' });
  });

  it('knows a microphone without a signal, and skips signals about cameras', () => {
    expect(view(state()).people[0]).toMatchObject({ state: 'no-signal', lit: 0 });
    const camerasOnly = view(
      state({
        signals: [
          {
            kind: 'speaking',
            subject: { type: 'camera', id: 'anna' },
            value: 1,
            confidence: 1,
            at: 't',
            ttlMs: 500,
            source: 'x',
          },
        ],
      }),
    );
    expect(camerasOnly.people[0]).toMatchObject({ state: 'no-signal' });
  });

  const cameraSignal = (id: string, value: number) => ({
    kind: 'occluded',
    subject: { type: 'camera' as const, id },
    value,
    confidence: 1,
    at: 't',
    ttlMs: 1500,
    source: 'occlusion',
  });

  it('lists cameras with an occluded signal, in plan order', () => {
    const result = view(state({ signals: [cameraSignal('cam-2', 0), cameraSignal('cam-1', 1)] }));
    expect(result.cameras).toEqual([
      { cameraId: 'cam-1', name: 'Name cam-1', state: 'occluded', face: null },
      { cameraId: 'cam-2', name: 'Name cam-2', state: 'clear', face: null },
    ]);
    expect(view(state()).cameras).toEqual([]);
  });

  const faceSignal = (id: string, value: number) => ({
    ...cameraSignal(id, value),
    kind: 'face_visible',
    source: 'face',
  });

  it('lists cameras with a face signal', () => {
    const result = view(state({ signals: [faceSignal('cam-2', 0), faceSignal('cam-1', 1)] }));
    expect(result.cameras).toEqual([
      { cameraId: 'cam-1', name: 'Name cam-1', state: null, face: 'visible' },
      { cameraId: 'cam-2', name: 'Name cam-2', state: null, face: 'missing' },
    ]);
  });

  it('a camera with both signals shows both', () => {
    const result = view(state({ signals: [cameraSignal('cam-1', 0), faceSignal('cam-1', 0)] }));
    expect(result.cameras).toEqual([{ cameraId: 'cam-1', name: 'Name cam-1', state: 'clear', face: 'missing' }]);
  });

  it('shows no cameras when the director is unavailable or failed', () => {
    const signals = [cameraSignal('cam-1', 1)];
    expect(view(state({ signals }), { availability: 'offline' }).cameras).toEqual([]);
    expect(view(state({ signals, failed: true })).cameras).toEqual([]);
  });

  it('knows the covered cameras', () => {
    const covered = occludedCameraIds(
      state({ signals: [cameraSignal('cam-1', 1), cameraSignal('cam-2', 0.4), cameraSignal('cam-3', 0.5)] }),
    );
    expect([...covered].sort()).toEqual(['cam-1', 'cam-3']);
    expect(occludedCameraIds(null).size).toBe(0);
  });

  it('keeps the scores in order, drops foreign scenes and marks Program', () => {
    const entry = (sceneId: string, score: number) => ({ sceneId, score, contributions: [] });
    const result = view(
      state({ scores: [entry('s-wide', 0.86), entry('gone', 0.5), entry('s-anna', 1.2), entry('s-both', -0.1)] }),
    );
    expect(result.scores.map((row) => row.sceneId)).toEqual(['s-wide', 's-anna', 's-both']);
    expect(result.scores.map((row) => row.lit)).toEqual([9, 10, 0]);
    expect(result.scores.map((row) => row.onProgram)).toEqual([false, true, false]);
  });

  it('reads the limits from the document, with defaults', () => {
    expect(view(state()).limits).toEqual({ minShotMs: 3000, switchMargin: 0.15 });
  });
});

describe('sceneShot and evaluatedSceneIds', () => {
  it('gives the shot only when all cameras agree', () => {
    const doc = project();
    expect(sceneShot(doc, 's-both')).toBe('close');
    expect(sceneShot(doc, 's-wide')).toBe('wide');
    expect(sceneShot(doc, 's-break')).toBeNull();
    expect(sceneShot(doc, 's-mixed')).toBeNull();
  });

  it('lists enabled scenes that draw a studio camera', () => {
    expect(evaluatedSceneIds(project())).toEqual(['s-anna', 's-both', 's-wide', 's-mixed']);
    expect(evaluatedSceneIds(project(false))).toEqual([]);
  });
});

describe('previewWithMode', () => {
  it('takes over with the operator as the reason', () => {
    const result = previewWithMode(state({ decision: decision('speaker', { personId: 'anna' }) }), 'manual');
    expect(result.mode).toBe('manual');
    expect(result.decision?.reason.code).toBe('operator');
    expect(previewWithMode(INITIAL_DIRECTOR_STATE, 'auto').mode).toBe('auto');
  });
});

describe('a pick in auto', () => {
  const auto = (extra: Partial<DirectorStatePayload>) =>
    state({ mode: 'auto', decision: decision('operator'), ...extra });

  it('says the operator chose the scene and the director may change it', () => {
    const result = view(auto({ paused: false }));
    expect(result.reason).toEqual({ key: 'operatorPick' });
    expect(result.paused).toBe(false);
    expect(result.canResume).toBe(false);
  });

  it('pauses and offers a way back, while manual takeover stays possible', () => {
    const result = view(auto({ paused: true, decision: { ...decision('operator'), sceneId: 's-break' } }), {
      programSceneId: 's-break',
    });
    expect(result.status).toBe('auto');
    expect(result.reason).toEqual({ key: 'paused' });
    expect(result.paused).toBe(true);
    expect(result.canResume).toBe(true);
    expect(result.canSetMode).toEqual({ auto: false, manual: true });
  });

  it('says the shot stays when auto is paused with a director scene on Program', () => {
    const result = view(auto({ paused: true }));
    expect(result.reason).toEqual({ key: 'pausedHold' });
    expect(result.canResume).toBe(true);
  });

  it('keeps the old reason in manual mode and ignores paused there', () => {
    const result = view(state({ mode: 'manual', paused: true, decision: decision('operator') }));
    expect(result.reason).toEqual({ key: 'operator' });
    expect(result.paused).toBe(false);
  });

  it('is not paused in the preview after a mode change', () => {
    expect(previewWithMode(auto({ paused: true }), 'auto').paused).toBe(false);
  });
});

describe('pickKeepsAuto', () => {
  const withContract = (minor: number) =>
    ({
      ...connected(['director']),
      hello: { ...bridgeHello.payload, contract: { major: 1, minor } },
    }) as unknown as BridgeConnectionState;

  it('is true from contract 1.17 on', () => {
    expect(pickKeepsAuto(withContract(15))).toBe(false);
    expect(pickKeepsAuto(withContract(16))).toBe(false);
    expect(pickKeepsAuto(withContract(17))).toBe(true);
    expect(pickKeepsAuto({ status: 'stopped' })).toBe(false);
  });
});

describe('bridgePausesDirector', () => {
  const withContract = (minor: number) =>
    ({
      ...connected(['director']),
      hello: { ...bridgeHello.payload, contract: { major: 1, minor } },
    }) as unknown as BridgeConnectionState;

  it('is true from contract 1.18 on', () => {
    expect(bridgePausesDirector(withContract(17))).toBe(false);
    expect(bridgePausesDirector(withContract(18))).toBe(true);
    expect(bridgePausesDirector(withContract(19))).toBe(true);
    expect(bridgePausesDirector({ status: 'stopped' })).toBe(false);
  });
});

describe('previewWithPick', () => {
  const at = '2026-12-19T18:05:00.000Z';

  it('keeps auto on for a director scene and takes the pause away', () => {
    const result = previewWithPick(state({ paused: true, decision: decision('speaker') }), 's-both', true, at);
    expect(result).toMatchObject({ mode: 'auto', paused: false });
    expect(result.decision).toEqual({ sceneId: 's-both', at, reason: { code: 'operator' } });
  });

  it('pauses auto for a scene the director does not evaluate', () => {
    expect(previewWithPick(state(), 's-break', false, at).paused).toBe(true);
  });

  it('never pauses in manual mode', () => {
    const result = previewWithPick(state({ mode: 'manual' }), 's-break', false, at);
    expect(result).toMatchObject({ mode: 'manual', paused: false });
  });
});

describe('previewWithPause', () => {
  it('pauses auto and keeps the shot and its start', () => {
    const before = state({ decision: decision('speaker') });
    const result = previewWithPause(before);
    expect(result.paused).toBe(true);
    expect(result.decision).toMatchObject({ sceneId: 's-anna', at: before.decision!.at, reason: { code: 'operator' } });
  });

  it('changes nothing in manual mode or after a failure', () => {
    const manual = state({ mode: 'manual' });
    expect(previewWithPause(manual)).toBe(manual);
    const failed = state({ failed: true });
    expect(previewWithPause(failed)).toBe(failed);
  });
});
