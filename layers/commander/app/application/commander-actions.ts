import { deckSceneForKey, deckSceneOrder } from '../../../studio/app/application/director-deck-view';
import type { AudioChannel } from '../../../studio/app/models/audio.domain';
import type { AudioEffect } from '../../../studio/app/models/audio-effect.domain';
import type { Project } from '../../../studio/app/models/project.domain';
import { sceneDrawnSourceIds } from '../../../studio/app/models/studio.domain';
import type {
  CommanderCommand,
  CommanderFacts,
  CommanderInput,
  CommanderOutput,
  CommanderShown,
  CommanderStrip,
  CommanderStripChange,
} from '../models/commander-live.domain';
import type { CommanderAction, CommanderActionKind, CommanderRange } from '../models/commander-profile.domain';
import { dbText, moveValue, panText, parameterScale, percentText, scaleOf, type ValueScale } from './commander-values';

export type ActionGroup = 'scenes' | 'director' | 'output' | 'audio' | 'media' | 'commander';

/** What an action points at. `number`: a place in a list instead of an identifier. */
export type ActionTarget =
  | 'none'
  | 'scene'
  | 'camera'
  | 'channel'
  | 'effect'
  | 'parameter'
  | 'sound'
  | 'film'
  | 'layer'
  | 'number';

export type ActionInfo = {
  group: ActionGroup;
  target: ActionTarget;
  /** `button`: a key, or the press of an encoder. `value`: a fader or an encoder. `both`: a button sets a fixed value. */
  input: 'button' | 'value' | 'both';
  /** Done by the device, also without Studio. */
  local?: true;
  /** The device gives it a name that follows its settings, so a label is sent only when a person has written it. */
  namedByDevice?: true;
  /** No firmware does it. Not offered, but a profile that has it still loads. */
  hidden?: true;
};

/** The catalogue: every action, in the order Studio shows them. */
export const ACTIONS: Record<CommanderActionKind, ActionInfo> = {
  'scene-to-program': { group: 'scenes', target: 'scene', input: 'button' },
  'scene-to-preview': { group: 'scenes', target: 'scene', input: 'button' },
  'camera-to-program': { group: 'scenes', target: 'camera', input: 'button' },
  'preview-to-program': { group: 'scenes', target: 'none', input: 'button' },
  'scene-next': { group: 'scenes', target: 'none', input: 'button' },
  'scene-previous': { group: 'scenes', target: 'none', input: 'button' },
  'director-mode-toggle': { group: 'director', target: 'none', input: 'button' },
  'director-pause-toggle': { group: 'director', target: 'none', input: 'button' },
  'director-switch-now': { group: 'director', target: 'none', input: 'button' },
  'director-scene': { group: 'director', target: 'number', input: 'button' },
  'orbit-scene': { group: 'director', target: 'number', input: 'button' },
  'stream-toggle': { group: 'output', target: 'none', input: 'button' },
  'stream-start': { group: 'output', target: 'none', input: 'button' },
  'stream-stop': { group: 'output', target: 'none', input: 'button' },
  'stream-resume': { group: 'output', target: 'none', input: 'button' },
  'recording-toggle': { group: 'output', target: 'none', input: 'button' },
  'recording-start': { group: 'output', target: 'none', input: 'button' },
  'recording-stop': { group: 'output', target: 'none', input: 'button' },
  'channel-volume': { group: 'audio', target: 'channel', input: 'value' },
  'master-volume': { group: 'audio', target: 'none', input: 'value' },
  'overlay-volume': { group: 'audio', target: 'none', input: 'value' },
  'channel-pan': { group: 'audio', target: 'channel', input: 'value' },
  'channel-trim': { group: 'audio', target: 'channel', input: 'value' },
  'effect-parameter': { group: 'audio', target: 'parameter', input: 'value' },
  'channel-mute': { group: 'audio', target: 'channel', input: 'button' },
  'master-mute': { group: 'audio', target: 'none', input: 'button' },
  'overlay-mute': { group: 'audio', target: 'none', input: 'button' },
  'channel-solo': { group: 'audio', target: 'channel', input: 'button' },
  'channel-monitor': { group: 'audio', target: 'channel', input: 'button' },
  'push-to-talk': { group: 'audio', target: 'channel', input: 'button' },
  'push-to-mute': { group: 'audio', target: 'channel', input: 'button' },
  'effect-toggle': { group: 'audio', target: 'effect', input: 'button' },
  'sound-toggle': { group: 'media', target: 'sound', input: 'button' },
  'video-toggle': { group: 'media', target: 'film', input: 'button' },
  'video-restart': { group: 'media', target: 'film', input: 'button' },
  'layer-toggle': { group: 'media', target: 'layer', input: 'button' },
  profile: { group: 'commander', target: 'number', input: 'button', local: true },
  'profile-next': { group: 'commander', target: 'none', input: 'button', local: true },
  'key-page': { group: 'commander', target: 'number', input: 'button', local: true },
  'key-page-next': { group: 'commander', target: 'none', input: 'button', local: true },
  'encoder-bank-next': { group: 'commander', target: 'none', input: 'button', local: true, hidden: true },
  'session-layout': { group: 'commander', target: 'number', input: 'button', local: true },
  'screen-view': { group: 'commander', target: 'number', input: 'button', local: true },
  brightness: { group: 'commander', target: 'none', input: 'both', local: true, namedByDevice: true },
  'brightness-auto-toggle': {
    group: 'commander',
    target: 'none',
    input: 'button',
    local: true,
    namedByDevice: true,
  },
};

type Evaluated = {
  shown: Partial<CommanderShown>;
  /** What the input does now, `null` when it does nothing. Absent: the action is not possible. */
  run?: (input: CommanderInput) => CommanderCommand | null;
};

const IMPOSSIBLE: Evaluated = { shown: { state: 'disabled' } };

const onPress =
  (command: CommanderCommand | null) =>
  (input: CommanderInput): CommanderCommand | null =>
    input.type === 'press' ? command : null;

const button = (command: CommanderCommand | null, active = false, shown: Partial<CommanderShown> = {}): Evaluated => ({
  shown: { state: active ? 'active' : 'idle', ...shown },
  run: onPress(command),
});

const toProgram = (facts: CommanderFacts, sceneId: string | null | undefined): Evaluated => {
  if (!sceneId || !facts.project?.scenes.some(({ id }) => id === sceneId)) {
    return IMPOSSIBLE;
  }
  const onProgram = facts.programSceneId === sceneId;
  if (!facts.canSetProgram) {
    return { shown: { state: 'disabled', onProgram } };
  }
  return button(onProgram ? null : { type: 'program', sceneId }, onProgram, { onProgram });
};

const beside = (facts: CommanderFacts, step: 1 | -1): Evaluated => {
  const scenes = facts.project?.scenes ?? [];
  const at = scenes.findIndex(({ id }) => id === facts.previewSceneId);
  const next = scenes[at + step];
  return at !== -1 && next ? button({ type: 'preview', sceneId: next.id }) : IMPOSSIBLE;
};

/**
 * The scene a camera key puts on Program: one that shows the camera, with the fewest other cameras.
 * The first one in the document wins a tie.
 */
export const sceneOfCamera = (project: Project, sourceId: string): string | null => {
  const cameras = new Set(project.sources.filter(({ type }) => type === 'camera').map(({ id }) => id as string));
  let best: { id: string; others: number } | null = null;
  for (const scene of project.scenes) {
    const drawn: ReadonlySet<string> = sceneDrawnSourceIds(scene);
    if (drawn.has(sourceId)) {
      const others = [...drawn].filter((id) => id !== sourceId && cameras.has(id)).length;
      if (!best || others < best.others) {
        best = { id: scene.id, others };
      }
    }
  }
  return best?.id ?? null;
};

const outputShown = ({ state }: CommanderOutput): CommanderShown['state'] =>
  state === 'live' ? 'active' : state === 'error' ? 'warning' : state === 'idle' ? 'idle' : 'waiting';

const output = (
  type: 'stream' | 'recording',
  facts: CommanderOutput,
  which: 'start' | 'stop' | 'toggle',
): Evaluated => {
  const running = facts.state !== 'idle';
  const command = which === 'toggle' ? (facts.canStop ? 'stop' : 'start') : which;
  const possible = command === 'stop' ? facts.canStop : facts.canStart;
  const state = outputShown(facts);
  if (!possible) {
    // A running output shows itself also on the key that cannot change it now.
    return { shown: { state: running ? state : 'disabled' } };
  }
  return { shown: { state }, run: onPress({ type, command }) };
};

/** A value that a fader or an encoder moves. */
const value = (
  scale: ValueScale,
  now: number,
  text: (value: number) => string,
  command: (value: number) => CommanderCommand,
  muted = false,
): Evaluated => ({
  shown: { state: 'idle', value: scale.toPosition(now), centered: scale.centered, muted, text: text(now) },
  run: (input) => {
    if (input.type !== 'steps' && input.type !== 'position') {
      return null;
    }
    const next = moveValue(scale, now, input);
    return next === now ? null : command(next);
  },
});

const strip = (on: CommanderStrip, change: CommanderStripChange, moving = false): CommanderCommand => ({
  type: 'strip',
  strip: on,
  change,
  moving,
});

const channelAction = (
  kind: CommanderActionKind,
  channel: AudioChannel,
  range: CommanderRange | null,
): Evaluated | null => {
  const on: CommanderStrip = { kind: 'channel', id: channel.id };
  const { muted } = channel;
  switch (kind) {
    case 'channel-volume':
      return value(scaleOf('fader', range), channel.faderDb, dbText, (faderDb) => strip(on, { faderDb }, true), muted);
    case 'channel-trim':
      return value(scaleOf('trim', range), channel.trimDb, dbText, (trimDb) => strip(on, { trimDb }, true), muted);
    case 'channel-pan':
      return value(scaleOf('pan', range), channel.pan, panText, (pan) => strip(on, { pan }, true), muted);
    case 'channel-mute':
      return button(strip(on, { muted: !muted }), muted, { muted });
    case 'channel-solo':
      return button({ type: 'solo', channelId: channel.id, solo: !channel.solo }, channel.solo);
    case 'channel-monitor': {
      const heard = channel.monitoring !== 'off';
      return button({ type: 'monitor', channelId: channel.id, on: !heard }, heard);
    }
    case 'push-to-talk':
    case 'push-to-mute': {
      const mutedWhileHeld = kind === 'push-to-mute';
      return {
        shown: { state: muted === mutedWhileHeld ? 'active' : 'idle', muted },
        run: ({ type }) =>
          type === 'press'
            ? strip(on, { muted: mutedWhileHeld }, true)
            : type === 'release'
              ? strip(on, { muted: !mutedWhileHeld }, true)
              : null,
      };
    }
    default:
      return null;
  }
};

export const findEffect = (project: Project, effectId: string): AudioEffect | null => {
  const { channels, master, overlay } = project.audioMixer;
  return (
    [...channels.flatMap(({ effects }) => effects), ...master.effects, ...overlay.effects].find(
      ({ id }) => id === effectId,
    ) ?? null
  );
};

const evaluate = (action: CommanderAction, range: CommanderRange | null, facts: CommanderFacts): Evaluated => {
  const { project, director } = facts;
  const { kind, targetId, number } = action;
  if (!project || ACTIONS[kind].local) {
    return IMPOSSIBLE;
  }
  const { audioMixer: mixer } = project;

  switch (kind) {
    case 'scene-to-program':
      return toProgram(facts, targetId);
    case 'preview-to-program':
      return toProgram(facts, facts.previewSceneId);
    case 'camera-to-program':
      return toProgram(facts, sceneOfCamera(project, targetId));
    case 'director-scene':
    case 'orbit-scene':
      return toProgram(facts, deckSceneForKey(deckSceneOrder(project), { orbit: kind === 'orbit-scene', n: number }));
    case 'scene-to-preview': {
      const shown = facts.previewSceneId === targetId;
      return project.scenes.some(({ id }) => id === targetId)
        ? button(shown ? null : { type: 'preview', sceneId: targetId }, shown, {
            onProgram: facts.programSceneId === targetId,
          })
        : IMPOSSIBLE;
    }
    case 'scene-next':
      return beside(facts, 1);
    case 'scene-previous':
      return beside(facts, -1);

    case 'director-mode-toggle': {
      const auto = director.mode === 'auto';
      return director.available ? button({ type: 'director-mode', mode: auto ? 'manual' : 'auto' }, auto) : IMPOSSIBLE;
    }
    case 'director-pause-toggle':
      if (!director.available || director.mode !== 'auto' || !(director.paused || director.canPause)) {
        return IMPOSSIBLE;
      }
      // Bridge resumes on a repeated request for auto.
      return button(
        director.paused ? { type: 'director-mode', mode: 'auto' } : { type: 'director-pause' },
        director.paused,
      );
    case 'director-switch-now':
      return director.available && director.nextSceneId ? toProgram(facts, director.nextSceneId) : IMPOSSIBLE;

    case 'stream-start':
      return output('stream', facts.stream, 'start');
    case 'stream-stop':
      return output('stream', facts.stream, 'stop');
    case 'stream-toggle':
      return output('stream', facts.stream, 'toggle');
    case 'stream-resume':
      return facts.stream.canResume
        ? { shown: { state: 'warning' }, run: onPress({ type: 'stream', command: 'resume' }) }
        : IMPOSSIBLE;
    case 'recording-start':
      return output('recording', facts.recording, 'start');
    case 'recording-stop':
      return output('recording', facts.recording, 'stop');
    case 'recording-toggle':
      return output('recording', facts.recording, 'toggle');

    case 'master-volume':
      return value(
        scaleOf('master', range),
        mixer.master.volume,
        percentText,
        (volume) => strip({ kind: 'master' }, { volume }, true),
        mixer.master.muted,
      );
    case 'master-mute': {
      const { muted } = mixer.master;
      return button(strip({ kind: 'master' }, { muted: !muted }), muted, { muted });
    }
    case 'overlay-volume':
      return value(
        scaleOf('fader', range),
        mixer.overlay.faderDb,
        dbText,
        (faderDb) => strip({ kind: 'overlay' }, { faderDb }, true),
        mixer.overlay.muted,
      );
    case 'overlay-mute': {
      const { muted } = mixer.overlay;
      return button(strip({ kind: 'overlay' }, { muted: !muted }), muted, { muted });
    }
    case 'effect-toggle': {
      const effect = findEffect(project, targetId);
      return effect
        ? button({ type: 'effect-enabled', effectId: effect.id, enabled: !effect.enabled }, effect.enabled)
        : IMPOSSIBLE;
    }
    case 'effect-parameter': {
      const effect = findEffect(project, targetId);
      const now = effect && (effect.parameters as Record<string, unknown>)[action.parameter];
      const scale = effect && parameterScale(effect.type, action.parameter, range);
      return effect && scale && typeof now === 'number'
        ? value(
            scale,
            now,
            (next) => String(next),
            (next) => ({
              type: 'effect-parameter',
              effectId: effect.id,
              parameter: action.parameter,
              value: next,
              moving: true,
            }),
            !effect.enabled,
          )
        : IMPOSSIBLE;
    }

    case 'sound-toggle': {
      const playing = facts.playingSoundIds.has(targetId);
      return mixer.overlay.sounds.some(({ id }) => id === targetId)
        ? button({ type: 'sound', soundId: targetId, play: !playing }, playing)
        : IMPOSSIBLE;
    }
    case 'video-toggle':
    case 'video-restart': {
      if (!project.sources.some(({ id }) => id === targetId)) {
        return IMPOSSIBLE;
      }
      const playing = facts.playingFilmIds.has(targetId);
      return button(
        {
          type: 'film',
          sourceId: targetId,
          action: kind === 'video-restart' ? 'restart' : playing ? 'pause' : 'play',
        },
        kind === 'video-toggle' && playing,
      );
    }
    case 'layer-toggle': {
      const scene = project.scenes.find(({ elements }) => elements.some(({ id }) => id === targetId));
      const layer = scene?.elements.find(({ id }) => id === targetId);
      return scene && layer
        ? button({ type: 'layer', sceneId: scene.id, layerId: layer.id, visible: !layer.visibility }, layer.visibility)
        : IMPOSSIBLE;
    }
    default: {
      const channel = mixer.channels.find(({ id }) => id === targetId);
      return (channel && channelAction(kind, channel, range)) ?? IMPOSSIBLE;
    }
  }
};

const BLANK: CommanderShown = {
  state: 'idle',
  onProgram: false,
  value: null,
  centered: false,
  muted: false,
  text: '',
};

/** What a control with this action shows. It never guesses: only what Studio and Bridge confirmed. */
export const shownOf = (
  action: CommanderAction,
  range: CommanderRange | null,
  facts: CommanderFacts,
): CommanderShown => ({ ...BLANK, ...evaluate(action, range, facts).shown });

/** What Studio has to do for this input, or `null`. */
export const commandOf = (
  action: CommanderAction,
  range: CommanderRange | null,
  input: CommanderInput,
  facts: CommanderFacts,
): CommanderCommand | null => evaluate(action, range, facts).run?.(input) ?? null;

/** The target of the action is gone from the project. A project that is not open says nothing. */
export const targetMissing = (action: CommanderAction, project: Project | null): boolean => {
  if (!project) {
    return false;
  }
  const { targetId } = action;
  const has = (list: readonly { id: string }[]) => list.some(({ id }) => id === targetId);
  switch (ACTIONS[action.kind].target) {
    case 'scene':
      return !has(project.scenes);
    case 'camera':
    case 'film':
      return !has(project.sources);
    case 'channel':
      return !has(project.audioMixer.channels);
    case 'effect':
    case 'parameter':
      return findEffect(project, targetId) === null;
    case 'sound':
      return !has(project.audioMixer.overlay.sounds);
    case 'layer':
      return !project.scenes.some(({ elements }) => has(elements));
    default:
      return false;
  }
};
