import { describe, expect, it } from 'vitest';

import type { DirectorStatePayload } from '../models/bridge/contract.generated';
import { bridgeHello, sessionState } from '../models/bridge/examples.generated';
import type { SceneElement } from '../models/scene-element.domain';
import type { StudioCamera, VirtualStudio } from '../models/studio.domain';
import { directorPluginsState, podcastPlugin } from '../test-utils/director-demo';
import type { BridgeConnectionState } from './bridge-connection';
import {
  bridgePausesDirector,
  cameraSignals,
  directorAvailability,
  directorBarView,
  evaluatedSceneIds,
  INITIAL_DIRECTOR_STATE,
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
    settings: { director: { plugin: 'moonbase.podcast', values: {} } },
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
    plugins: null,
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
    plugins: directorPluginsState(),
    project: project(),
    locale: 'en',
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

  it('needs director plugins, a loaded session and the same project', () => {
    const feature = ['director', 'director_plugins'];
    expect(directorAvailability(connected(['director']), 'p')).toBe('old-bridge');
    expect(directorAvailability(connected(feature, null), 'p')).toBe('not-loaded');
    expect(directorAvailability(connected(feature, { ...sessionState.payload, state: 'idle' }), 'p')).toBe(
      'not-loaded',
    );
    expect(
      directorAvailability(connected(feature, { ...sessionState.payload, state: 'ready', projectId: 'x' }), 'p'),
    ).toBe('other-project');
    expect(
      directorAvailability(connected(feature, { ...sessionState.payload, state: 'running', projectId: 'p' }), 'p'),
    ).toBe('ready');
  });
});

describe('directorBarView status', () => {
  const withPlugin = (plugin: string | null) => ({
    ...(project() as object),
    settings: { director: { plugin, values: {} } },
  });
  const withState = (pluginState: 'available' | 'starting' | 'failed' | 'unsupported') =>
    directorPluginsState({ plugins: [{ ...podcastPlugin, state: pluginState }] });

  it('reads a missing state as the initial one', () => {
    const result = view(null);
    expect(result.status).toBe('manual');
    expect(result.canSetMode).toEqual({ auto: true, manual: false });
    expect(result.reason).toEqual({ key: 'undecided' });
  });

  it('says that the project has no director', () => {
    const result = view(state({ mode: 'manual' }), { project: withPlugin(null) });
    expect(result.status).toBe('no-plugin');
    expect(result.canSetMode).toEqual({ auto: false, manual: false });
  });

  it('says that the director of the project is not installed', () => {
    const result = view(state(), { project: withPlugin('a.gone') });
    expect(result.status).toBe('plugin-missing');
    expect(result.pluginId).toBe('a.gone');
  });

  it('reports a failure and shows nothing else', () => {
    const failed = view(state({ mode: 'manual', failed: true }));
    expect(failed.status).toBe('failed');
    expect(failed.canSetMode).toEqual({ auto: false, manual: false });
    expect(failed.people).toEqual([]);
    expect(failed.scores).toEqual([]);
    expect(view(state(), { plugins: withState('failed') }).status).toBe('failed');
  });

  it('waits for a plugin that does not run yet, and names one that never will', () => {
    expect(view(state(), { plugins: withState('starting') }).status).toBe('plugin-starting');
    expect(view(state(), { plugins: withState('available') }).status).toBe('plugin-starting');
    expect(view(state(), { plugins: null }).status).toBe('plugin-starting');
    expect(view(state(), { plugins: withState('unsupported') }).status).toBe('plugin-unsupported');
  });

  it('has no scenes to score when none is enabled, and lets auto be left', () => {
    const result = view(state({ mode: 'auto' }), { project: project(false) });
    expect(result.status).toBe('no-scenes');
    expect(result.canSetMode).toEqual({ auto: false, manual: true });
  });

  it('shows nothing of the director with an older Bridge', () => {
    const result = view(state(), { availability: 'old-bridge' });
    expect(result.status).toBe('old-bridge');
    expect(result.program).toBeNull();
    expect(result.reason).toBeNull();
    expect(result.next).toBeNull();
    expect(result.scores).toEqual([]);
  });
});

describe('directorBarView', () => {
  it('does not wait for a scene while one is on Program without a decision', () => {
    expect(view(state({ decision: null }), { programSceneId: 's-both' }).reason).toEqual({ key: 'undecided' });
    expect(view(state({ decision: null }), { programSceneId: null }).reason).toEqual({ key: 'none' });
  });

  it('has no signal rows for a plugin that declares none and sends none', () => {
    const silent = directorPluginsState({ plugins: [{ ...podcastPlugin, signals: undefined }] });
    const result = view(state({ signals: [] }), { plugins: silent });
    expect(result.people).toEqual([]);
    expect(result.cameras).toEqual([]);
  });

  it('words a reason with the manifest and keeps an unknown code', () => {
    const reasonOf = (code: string, extra: object = {}) => view(state({ decision: decision(code, extra) })).reason;
    expect(reasonOf('speaker', { personId: 'anna', cameraId: 'cam-1' })).toEqual({
      key: 'plugin',
      code: 'speaker',
      text: podcastPlugin.reasons!.speaker,
      person: 'Anna',
      camera: 'Name cam-1',
    });
    expect(reasonOf('xyz', { personId: 'ghost' })).toEqual({
      key: 'plugin',
      code: 'xyz',
      text: null,
      person: null,
      camera: null,
    });
    expect(reasonOf('operator')).toEqual({ key: 'operatorPick' });
  });

  it('describes the scene on Program and never counts negative seconds', () => {
    const result = view(state({ decision: decision('score') }));
    expect(result.program).toMatchObject({ sceneId: 's-anna', name: 'Scene s-anna', shot: 'close', seconds: 12 });
    expect(view(state({ decision: decision('score', {}, '2026-12-19T18:01:00Z') })).program?.seconds).toBe(0);
    expect(view(state({ decision: decision('score') }), { programSceneId: 's-wide' }).program?.seconds).toBeNull();
    expect(view(state(), { programSceneId: 'elsewhere' }).program?.name).toBeNull();
  });

  const signal = (type: 'person' | 'camera', id: string, kind: string, value: number) => ({
    kind,
    subject: { type, id },
    value,
    confidence: 1,
    at: 't',
    ttlMs: 5000,
    source: 'moonbase.podcast',
  });

  it('groups signals by person and words them with the manifest', () => {
    const result = view(
      state({
        signals: [
          signal('person', 'anna', 'speaking', 1),
          signal('person', 'anna', 'audio_level', 0.62),
          signal('person', 'anna', 'new_kind', 0.2),
        ],
      }),
    );
    expect(result.people[0]).toEqual({
      personId: 'anna',
      name: 'Anna',
      note: null,
      signals: [
        { kind: 'speaking', label: 'Speaking', value: 1, on: true, worded: true },
        { kind: 'audio_level', label: 'Voice level', value: 0.62, on: true, worded: false },
        { kind: 'new_kind', label: 'new_kind', value: 0.2, on: false, worded: false },
      ],
    });
    expect(result.people[1]).toMatchObject({ personId: 'marek', note: 'noMicrophone', signals: [] });
    expect(view(state()).people[0]).toMatchObject({ note: 'noSignal' });
  });

  it('lists the cameras with a signal in plan order', () => {
    const shown = state({
      signals: [signal('camera', 'cam-2', 'occluded', 0), signal('camera', 'cam-1', 'occluded', 1)],
    });
    expect(view(shown).cameras.map((row) => [row.cameraId, row.signals[0]!.label])).toEqual([
      ['cam-1', 'Covered'],
      ['cam-2', 'Picture OK'],
    ]);
    expect(view(state()).cameras).toEqual([]);
    expect(view(shown, { availability: 'offline' }).cameras).toEqual([]);
    expect(cameraSignals(shown, podcastPlugin, 'cam-1', 'pl').map((entry) => entry.label)).toEqual(['Zasłonięta']);
    expect(cameraSignals(null, podcastPlugin, 'cam-1', 'pl')).toEqual([]);
  });

  it('keeps the scores in order, names the tools, drops foreign scenes and marks Program', () => {
    const entry = (sceneId: string, score: number) => ({
      sceneId,
      score,
      contributions: [
        { rule: 'face', value: 0.1 },
        { rule: 'other', value: 0.2 },
      ],
    });
    const result = view(state({ scores: [entry('s-wide', 0.86), entry('gone', 0.5), entry('s-anna', 1)] }));
    expect(result.scores.map((row) => row.sceneId)).toEqual(['s-wide', 's-anna']);
    expect(result.scores.map((row) => row.onProgram)).toEqual([false, true]);
    expect(result.scores[0]!.contributions.map((part) => part.name)).toEqual(['Face in the picture', 'other']);
  });

  const next = (sceneId: string, at: string | null = '2026-12-19T18:00:18Z') => ({
    id: 'n-1',
    sceneId,
    at,
    reason: { code: 'speaker', personId: 'marek' },
  });

  it('shows the announced scene with its time and reason', () => {
    const result = view(state({ next: next('s-wide') }));
    expect(result.next).toMatchObject({
      id: 'n-1',
      sceneId: 's-wide',
      name: 'Scene s-wide',
      shot: 'wide',
      atMs: Date.parse('2026-12-19T18:00:18Z'),
      reason: { key: 'plugin', code: 'speaker', person: 'Marek' },
    });
    expect(view(state({ next: next('s-wide', null) })).next?.atMs).toBeNull();
  });

  it('drops an announcement of the Program scene, of a scene that is gone, and of a failed director', () => {
    expect(view(state({ next: next('s-anna') })).next).toBeNull();
    expect(view(state({ next: next('gone') })).next).toBeNull();
    expect(view(state({ next: next('s-wide'), failed: true })).next).toBeNull();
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
