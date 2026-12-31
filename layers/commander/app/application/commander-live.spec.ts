import { ControlKind, KeyUiState, type MessageBody, OutputState } from '@moonbase/commander-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CommanderControl, CommanderModule } from '../models/commander-device.domain';
import type { CommanderCommand, CommanderFacts } from '../models/commander-live.domain';
import type { CommanderAction, CommanderGesture, CommanderProfile } from '../models/commander-profile.domain';
import { action, commanderFacts } from '../test-utils/commander-fixtures';
import { createCommanderLive, TURN_END_MS } from './commander-live';

const CORE = '00000000000000c0';
const DECK = '00000000000000de';
const key = (moduleUid: string, index: number): CommanderControl => ({ moduleUid, kind: 'key', index });
const fader: CommanderControl = { moduleUid: CORE, kind: 'fader', index: 0 };
const encoder: CommanderControl = { moduleUid: CORE, kind: 'encoder', index: 0 };

const map = (control: CommanderControl, gesture: CommanderGesture, given: CommanderAction, page = 0) => ({
  control,
  page,
  gesture,
  action: given,
  label: '',
  color: 0,
  holdMs: 0,
  range: null,
});

const profile: CommanderProfile = {
  id: 1,
  name: 'Test',
  revision: 1,
  color: 0,
  keyPages: 2,
  mappings: [
    map(key(CORE, 0), 'press', action('scene-to-program', { targetId: 'left' })),
    map(key(CORE, 0), 'hold', action('stream-toggle')),
    map(key(CORE, 1), 'press', action('push-to-talk', { targetId: 'music' })),
    map(key(CORE, 2), 'press', action('profile-next')),
    map(key(DECK, 0), 'press', action('scene-to-preview', { targetId: 'wide' }), 0),
    map(key(DECK, 0), 'press', action('scene-to-preview', { targetId: 'left' }), 1),
    map(fader, 'move', action('channel-volume', { targetId: 'mic' })),
    map(encoder, 'turn', action('channel-pan', { targetId: 'mic' })),
  ],
  faces: [],
  layout: 'factory',
  widgets: [],
};

const modules = [
  { uid: CORE, type: 'core' },
  { uid: DECK, type: 'deck' },
] as CommanderModule[];

describe('commander live', () => {
  let facts: CommanderFacts;
  let commands: CommanderCommand[];
  let told: MessageBody[];
  let steps: string[];
  let live: ReturnType<typeof createCommanderLive>;

  beforeEach(() => {
    vi.useFakeTimers();
    facts = commanderFacts();
    [commands, told, steps] = [[], [], []];
    live = createCommanderLive({
      studio: {
        facts: () => facts,
        run: (command) => commands.push(command),
        beginGesture: () => steps.push('begin'),
        endGesture: () => steps.push('end'),
      },
      tell: (body) => told.push(body),
      now: () => 10_000,
    });
    live.setProfile(profile);
    live.setDevice({ modules, keyPages: { [DECK]: { page: 0, visible: true } } });
  });

  afterEach(() => vi.useRealTimers());

  const controls = () =>
    told
      .flatMap((body) => (body.case === 'stateUpdate' ? (body.value.controls ?? []) : []))
      .map((state) => ({
        kind: state.control?.kind,
        index: state.control?.index,
        page: state.page,
        value: state.value,
      }));

  it('sends the whole state first, one state for each control, and only the visible page', () => {
    expect(controls()).toHaveLength(5);
    expect(controls().filter(({ kind }) => kind === ControlKind.KEY)).toHaveLength(3);
    expect(told.at(-1)).toMatchObject({
      case: 'sessionState',
      value: { activeScene: 'Wide', nextScene: 'Left', channels: [{ label: 'music', muted: true }, { label: 'mic' }] },
    });
  });

  it('sends only what changed', () => {
    told.length = 0;
    live.refresh();
    expect(told).toEqual([]);

    facts = commanderFacts({ programSceneId: 'left' });
    live.refresh();
    // The key of the new Program scene, and the deck key of the scene that has just left it.
    expect(controls()).toMatchObject([
      { index: 0, value: { value: { state: KeyUiState.ACTIVE, onProgram: true } } },
      { index: 0, value: { value: { state: KeyUiState.IDLE, onProgram: false } } },
    ]);
  });

  it('tells the state of the other page when the deck turns it', () => {
    told.length = 0;
    live.setDevice({ modules, keyPages: { [DECK]: { page: 1, visible: true } } });
    expect(controls()).toMatchObject([{ index: 0, page: 1, value: { value: { state: KeyUiState.ACTIVE } } }]);
  });

  it('counts the time of the stream', () => {
    facts = commanderFacts({
      stream: { state: 'live', canStart: false, canStop: true, canResume: false, since: 4000 },
    });
    live.refresh();
    expect(told.at(-1)).toMatchObject({ value: { stream: { state: OutputState.LIVE, elapsedS: 6 } } });
  });

  it('keeps a rehearsal from the session of the device, and shows it on the key', () => {
    live.setProfile({ ...profile, id: 2, mappings: [map(key(CORE, 0), 'press', action('stream-toggle'))] });
    facts = commanderFacts({
      rehearsal: true,
      stream: { state: 'live', canStart: false, canStop: true, canResume: false, since: 4000 },
    });
    told.length = 0;
    live.refresh();
    const update = told.find((body) => body.case === 'stateUpdate');
    expect(update?.value).toMatchObject({ controls: [{ value: { value: { state: KeyUiState.ACTIVE } } }] });
    expect(told.filter((body) => body.case === 'sessionState')).not.toContainEqual(
      expect.objectContaining({ value: expect.objectContaining({ stream: { state: OutputState.LIVE, elapsedS: 6 } }) }),
    );
    expect(told.findLast((body) => body.case === 'sessionState')?.value).toMatchObject({
      stream: { state: OutputState.IDLE },
      rehearsal: { stream: { state: OutputState.LIVE, elapsedS: 6 }, recording: { state: OutputState.IDLE } },
    });
    live.handle({ type: 'key', control: key(CORE, 0), page: 0, phase: 'down' });
    expect(commands).toEqual([{ type: 'stream', command: 'stop' }]);
  });

  it('tells why the next scene comes, within the limit of the device', () => {
    const { director } = commanderFacts();
    facts = commanderFacts({ director: { ...director, reason: 'ó'.repeat(30) } });
    live.refresh();
    const session = told.findLast((body) => body.case === 'sessionState');
    expect(session?.value).toMatchObject({ director: { reason: 'ó'.repeat(24) } });
  });

  it('does the press and the hold of one key', () => {
    live.handle({ type: 'key', control: key(CORE, 0), page: 0, phase: 'down' });
    live.handle({ type: 'key', control: key(CORE, 0), page: 0, phase: 'held' });
    live.handle({ type: 'key', control: key(CORE, 0), page: 0, phase: 'up' });
    expect(commands).toEqual([
      { type: 'program', sceneId: 'left' },
      { type: 'stream', command: 'start' },
    ]);
  });

  it('leaves the actions of the device to the device', () => {
    live.handle({ type: 'key', control: key(CORE, 2), page: 0, phase: 'down' });
    expect(commands).toEqual([]);
  });

  it('makes one step of undo of one move of the fader, and does not fight the hand', () => {
    told.length = 0;
    for (const position of [0.7, 0.6, 0.5]) {
      live.handle({ type: 'fader', control: fader, position, touched: true });
    }
    expect(steps).toEqual(['begin']);
    expect(controls().filter(({ kind }) => kind === ControlKind.FADER)).toEqual([]);

    live.handle({ type: 'fader', control: fader, position: 0.5, touched: false });
    expect(steps).toEqual(['begin', 'end']);
    expect(commands.at(-1)).toMatchObject({ change: { faderDb: -12 }, moving: true });
    expect(controls().filter(({ kind }) => kind === ControlKind.FADER)).toHaveLength(1);
  });

  it('ends the turn of an encoder after a pause', () => {
    live.handle({ type: 'encoder', control: encoder, delta: 1, pressed: false });
    vi.advanceTimersByTime(TURN_END_MS - 1);
    live.handle({ type: 'encoder', control: encoder, delta: 1, pressed: false });
    vi.advanceTimersByTime(TURN_END_MS - 1);
    expect(steps).toEqual(['begin']);
    vi.advanceTimersByTime(1);
    expect(steps).toEqual(['begin', 'end']);
    expect(commands).toHaveLength(2);
  });

  it('closes the microphone when the cable comes out with the key down', () => {
    live.handle({ type: 'key', control: key(CORE, 1), page: 0, phase: 'down' });
    expect(commands.at(-1)).toMatchObject({ change: { muted: false } });
    live.setDevice(null);
    expect(commands.at(-1)).toMatchObject({ change: { muted: true } });
    expect(steps).toEqual(['begin', 'end']);
  });

  it('sends levels in the slots of the session', () => {
    live.sendLevels((id) => (id === 'mic' ? 1 : 0));
    expect(told.at(-1)).toMatchObject({
      value: {
        levels: [
          { slot: 0, left: 0 },
          { slot: 1, left: 127 },
        ],
      },
    });
  });
});
