import { describe, expect, it } from 'vitest';

import type { CommanderFacts, CommanderInput } from '../models/commander-live.domain';
import type { CommanderAction, CommanderActionKind } from '../models/commander-profile.domain';
import { action, commanderFacts, commanderProject } from '../test-utils/commander-fixtures';
import { ACTIONS, commandOf, sceneOfCamera, shownOf, targetMissing } from './commander-actions';

const PRESS: CommanderInput = { type: 'press' };
const run = (given: CommanderAction, facts: Partial<CommanderFacts> = {}, input: CommanderInput = PRESS) =>
  commandOf(given, null, input, commanderFacts(facts));
const shown = (given: CommanderAction, facts: Partial<CommanderFacts> = {}) =>
  shownOf(given, null, commanderFacts(facts));

describe('commander actions', () => {
  it('puts a scene on Program only when Bridge can take it', () => {
    const left = action('scene-to-program', { targetId: 'left' });
    expect(run(left)).toEqual({ type: 'program', sceneId: 'left' });
    expect(run(left, { canSetProgram: false })).toBeNull();
    expect(shown(left, { canSetProgram: false }).state).toBe('disabled');
  });

  it('marks the scene on Program and does not send it again', () => {
    const wide = action('scene-to-program', { targetId: 'wide' });
    expect(shown(wide)).toMatchObject({ state: 'active', onProgram: true });
    expect(run(wide)).toBeNull();
  });

  it('walks the preview and stops at the ends', () => {
    expect(run(action('scene-next'))).toEqual({ type: 'preview', sceneId: 'film-scene' });
    expect(run(action('scene-previous'))).toEqual({ type: 'preview', sceneId: 'wide' });
    expect(shown(action('scene-next'), { previewSceneId: 'film-scene' }).state).toBe('disabled');
    expect(run(action('preview-to-program'))).toEqual({ type: 'program', sceneId: 'left' });
  });

  it('takes the scene where the camera is most alone', () => {
    const project = commanderProject();
    expect(sceneOfCamera(project, 'cam-1')).toBe('left');
    expect(sceneOfCamera(project, 'cam-2')).toBe('wide');
    expect(sceneOfCamera(project, 'cam-3')).toBeNull();
    expect(shown(action('camera-to-program', { targetId: 'cam-2' })).onProgram).toBe(true);
  });

  it('turns the output on and off by what Bridge allows', () => {
    const toggle = action('stream-toggle');
    const live = { state: 'live', canStart: false, canStop: true, canResume: false, since: 1 } as const;
    const stopping = { state: 'stopping', canStart: false, canStop: false, canResume: false, since: null } as const;
    expect(run(toggle)).toEqual({ type: 'stream', command: 'start' });
    expect(run(toggle, { stream: live })).toEqual({ type: 'stream', command: 'stop' });
    expect(shown(toggle, { stream: live }).state).toBe('active');
    expect(run(toggle, { stream: stopping })).toBeNull();
    expect(shown(toggle, { stream: stopping }).state).toBe('waiting');
    expect(run(action('stream-start'), { stream: live })).toBeNull();
  });

  it('pauses and resumes the director', () => {
    const director = { ...commanderFacts().director, mode: 'auto' as const };
    const pause = action('director-pause-toggle');
    expect(run(pause)).toBeNull();
    expect(run(pause, { director })).toEqual({ type: 'director-pause' });
    expect(run(pause, { director: { ...director, paused: true } })).toEqual({ type: 'director-mode', mode: 'auto' });
    expect(run(action('director-switch-now'), { director: { ...director, nextSceneId: 'left' } })).toEqual({
      type: 'program',
      sceneId: 'left',
    });
  });

  it('moves a channel with a fader and with an encoder', () => {
    const volume = action('channel-volume', { targetId: 'mic' });
    const strip = { kind: 'channel', id: 'mic' };
    expect(run(volume, {}, { type: 'position', position: 0.5 })).toEqual({
      type: 'strip',
      strip,
      change: { faderDb: -12 },
      moving: true,
    });
    expect(run(volume, {}, { type: 'steps', steps: -2 })).toMatchObject({ change: { faderDb: -1 } });
    expect(run(volume, {}, { type: 'position', position: 0.75 })).toBeNull();
    expect(run(volume)).toBeNull();
    expect(shown(action('channel-volume', { targetId: 'music' }))).toMatchObject({
      value: 0.5,
      muted: true,
      text: '-12.0 dB',
    });
  });

  it('opens the microphone only while the key is held', () => {
    const talk = action('push-to-talk', { targetId: 'music' });
    expect(run(talk)).toMatchObject({ change: { muted: false }, moving: true });
    expect(run(talk, {}, { type: 'release' })).toMatchObject({ change: { muted: true } });
  });

  it('toggles sounds, films and layers', () => {
    expect(run(action('sound-toggle', { targetId: 'jingle' }))).toMatchObject({ type: 'sound', play: true });
    expect(run(action('sound-toggle', { targetId: 'jingle' }), { playingSoundIds: new Set(['jingle']) })).toMatchObject(
      { play: false },
    );
    expect(run(action('video-toggle', { targetId: 'film' }), { playingFilmIds: new Set(['film']) })).toMatchObject({
      action: 'pause',
    });
    expect(run(action('layer-toggle', { targetId: 'left-cam-1' }))).toEqual({
      type: 'layer',
      sceneId: 'left',
      layerId: 'left-cam-1',
      visible: false,
    });
  });

  it('is impossible and says nothing without a project', () => {
    for (const kind of Object.keys(ACTIONS) as CommanderActionKind[]) {
      expect(shown(action(kind), { project: null }).state).toBe('disabled');
      expect(run(action(kind), { project: null })).toBeNull();
    }
  });

  it('finds the target that is gone', () => {
    const project = commanderProject();
    expect(targetMissing(action('scene-to-program', { targetId: 'left' }), project)).toBe(false);
    expect(targetMissing(action('scene-to-program', { targetId: 'gone' }), project)).toBe(true);
    expect(targetMissing(action('channel-mute', { targetId: 'gone' }), project)).toBe(true);
    expect(targetMissing(action('channel-mute', { targetId: 'gone' }), null)).toBe(false);
    expect(targetMissing(action('stream-toggle'), project)).toBe(false);
  });
});
