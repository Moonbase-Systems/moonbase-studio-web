import { describe, expect, it } from 'vitest';

import type { DirectorDecision } from '../models/bridge/contract.generated';
import type { SceneElement } from '../models/scene-element.domain';
import type { StudioCamera, VirtualStudio } from '../models/studio.domain';
import { type MonitorNext, monitorNextOf, nextPreviewSource, programMonitorView } from './studio-monitors-view';

const NOW = Date.parse('2026-12-21T12:00:30.000Z');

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
  cameras: [camera('cam-1', 'src-1', 'close')],
  people: [],
  microphones: [],
};

const scene = (id: string, name: string, sourceIds: string[]) => ({
  id,
  name,
  settings: { director: { enabled: true } },
  elements: sourceIds.map(
    (sourceId) =>
      ({ id: `el-${id}-${sourceId}`, sourceId, visibility: true, type: 'camera' }) as unknown as SceneElement,
  ),
});

const project = {
  scenes: [scene('s-anna', 'Anna', ['src-1']), scene('s-break', 'Break', [])],
  studio,
} as never;

const decision = (sceneId: string, agoMs: number, at?: string): DirectorDecision => ({
  sceneId,
  at: at ?? new Date(NOW - agoMs).toISOString(),
  reason: { code: 'speaker' },
});

const base = {
  connected: true,
  sessionUsable: true,
  canPreviewProgram: true,
  onAir: false,
  programSceneId: 's-anna' as string | null,
  decision: null as DirectorDecision | null,
  project,
  nowMs: NOW,
};

describe('programMonitorView', () => {
  it('has no picture without Bridge but still names the scene (demo page)', () => {
    const view = programMonitorView({ ...base, connected: false, sessionUsable: false, canPreviewProgram: false });
    expect(view).toMatchObject({ picture: false, state: 'no-picture', note: 'offline' });
    expect(view.scene?.name).toBe('Anna');
  });

  it('says why there is no picture', () => {
    expect(programMonitorView({ ...base, sessionUsable: false, canPreviewProgram: false }).note).toBe('not-loaded');
    const old = programMonitorView({ ...base, canPreviewProgram: false });
    expect(old.note).toBe('no-preview');
    expect(old.picture).toBe(false);
  });

  it('is off air with a picture and no stream', () => {
    expect(programMonitorView(base)).toMatchObject({ picture: true, state: 'off-air', note: null });
  });

  it('is on air even without a picture', () => {
    expect(programMonitorView({ ...base, onAir: true, canPreviewProgram: false })).toMatchObject({
      picture: false,
      state: 'on-air',
      note: 'no-preview',
    });
  });

  it('reads the shot and the seconds of a director scene', () => {
    const view = programMonitorView({ ...base, decision: decision('s-anna', 9000) });
    expect(view.scene).toEqual({ name: 'Anna', shot: 'close', outsideDirector: false, seconds: 9 });
  });

  it('marks a scene without cameras as outside the director', () => {
    const view = programMonitorView({ ...base, programSceneId: 's-break' });
    expect(view.scene).toMatchObject({ shot: null, outsideDirector: true });
  });

  it('has seconds only from the decision of this scene', () => {
    expect(programMonitorView({ ...base, decision: decision('s-break', 9000) }).scene?.seconds).toBeNull();
    expect(programMonitorView(base).scene?.seconds).toBeNull();
    expect(programMonitorView({ ...base, decision: decision('s-anna', 0, 'nonsense') }).scene?.seconds).toBeNull();
    expect(programMonitorView({ ...base, decision: decision('s-anna', -5000) }).scene?.seconds).toBe(0);
  });

  it('keeps a scene the document does not have without a name', () => {
    expect(programMonitorView({ ...base, programSceneId: 'ghost' }).scene?.name).toBeNull();
  });

  it('has no scene without a Program scene', () => {
    expect(programMonitorView({ ...base, programSceneId: null }).scene).toBeNull();
  });
});

describe('nextPreviewSource', () => {
  const next: MonitorNext = { sceneId: 's-anna', name: 'Anna', shot: 'close', wait: { kind: 'resume' } };

  const input = {
    connected: true,
    sessionUsable: true,
    canPreviewScene: true,
    playing: true,
    next: next as MonitorNext | null,
    programSceneId: 's-break' as string | null,
    streamUrl: 'http://127.0.0.1/preview.mjpeg?fps=10&width=640',
  };
  const placeholder = (reason: string) => ({ kind: 'placeholder', reason });

  it('is offline without Bridge, whatever else holds', () => {
    expect(nextPreviewSource({ ...input, connected: false })).toEqual(placeholder('offline'));
    expect(nextPreviewSource({ ...input, connected: false, next: null })).toEqual(placeholder('offline'));
  });

  it('has no scene without a next one', () => {
    expect(nextPreviewSource({ ...input, next: null, canPreviewScene: false })).toEqual(placeholder('no-scene'));
  });

  it('asks for a newer Bridge without the scene preview', () => {
    expect(nextPreviewSource({ ...input, canPreviewScene: false, playing: false })).toEqual(
      placeholder('needs-newer-bridge'),
    );
  });

  it.each([
    ['the session is not usable', { sessionUsable: false }],
    ['the monitor is not seen', { playing: false }],
    ['the next scene is on Program', { programSceneId: 's-anna' }],
  ])('is idle when %s', (_, change) => {
    expect(nextPreviewSource({ ...input, ...change })).toEqual(placeholder('idle'));
  });

  it('is the stream otherwise, also without a Program scene', () => {
    const stream = { kind: 'stream', url: input.streamUrl };
    expect(nextPreviewSource(input)).toEqual(stream);
    expect(nextPreviewSource({ ...input, programSceneId: null })).toEqual(stream);
  });
});

describe('monitorNextOf', () => {
  const deckOf = (
    note: Parameters<typeof monitorNextOf>[0]['note'],
    extra: { countdownMs?: number | null; gap?: number | null; name?: string } = {},
  ) => ({
    next: { sceneId: 's-anna', name: extra.name ?? 'Anna', shot: 'close' as const },
    note,
    countdownMs: extra.countdownMs ?? null,
    gap: extra.gap ?? null,
  });

  it('is null without a next scene', () => {
    expect(monitorNextOf({ next: null, note: 'none', countdownMs: null, gap: null }, project)).toBeNull();
  });

  it('counts down the shot lock of a scene past the threshold', () => {
    expect(monitorNextOf(deckOf('ready', { countdownMs: 2400 }), project)?.wait).toEqual({ kind: 'in', ms: 2400 });
  });

  it('switches at once when no lock runs', () => {
    expect(monitorNextOf(deckOf('ready'), project)?.wait).toEqual({ kind: 'in', ms: 0 });
  });

  it('shows the missing score of a scene below the threshold', () => {
    expect(monitorNextOf(deckOf('short', { gap: 0.12 }), project)?.wait).toEqual({ kind: 'short', missing: 0.12 });
  });

  it.each(['pausedOutside', 'pausedReady', 'pausedShort'] as const)('waits for resume when %s', (note) => {
    expect(monitorNextOf(deckOf(note, { gap: 0.3 }), project)?.wait).toEqual({ kind: 'resume' });
  });

  it('takes the name from the document when the desk has none', () => {
    expect(monitorNextOf(deckOf('ready', { name: '' }), project)).toMatchObject({ name: 'Anna', shot: 'close' });
  });
});
