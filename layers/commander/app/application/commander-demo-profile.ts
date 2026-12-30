import { fitText, LIMITS } from '@moonbase/commander-protocol';

import type { DemoProject } from '../../../studio/app/application/demo-project';
import type { CommanderControl, CommanderModule } from '../models/commander-device.domain';
import type { CommanderAction, CommanderGesture, CommanderProfile } from '../models/commander-profile.domain';
import { newAction, suggestedStrips, withMapping } from './commander-profile-edits';

/** The keys of the factory profile for the outputs, both on hold. */
const RECORDING_KEY = 4;
const STREAM_KEY = 5;

/** The device teaches and plays only on these. */
const working = (modules: readonly CommanderModule[]): CommanderModule[] =>
  modules.filter(({ type, state }) => type === 'core' || state === 'ready' || state === 'limited');

/** Has the set a fader to teach the mix on. */
export const hasFader = (modules: readonly CommanderModule[]): boolean =>
  working(modules).some(({ faders }) => faders > 0);

/**
 * The profile lent to the device with the project of the demo session or of the tutorial. The scenes are on the deck, or
 * on the core without one. Only the tutorial has the keys of the stream and of the recording, which are a rehearsal in it.
 */
export function demoProfile(
  { project, parts }: Pick<DemoProject, 'project' | 'parts'>,
  attached: readonly CommanderModule[],
  kind: 'demo' | 'tour',
  /** The name of a parameter of an effect, for the caption under its knob. */
  parameterName: (parameter: string) => string,
): CommanderProfile {
  const modules = working(attached);
  let profile: CommanderProfile = {
    id: 0,
    name: project.name,
    revision: 0,
    color: 0,
    keyPages: 1,
    mappings: [],
    faces: [],
    layout: 'factory',
    widgets: [],
  };
  const put = (
    module: CommanderModule | undefined,
    control: Omit<CommanderControl, 'moduleUid'>,
    gesture: CommanderGesture,
    action: CommanderAction,
    label = '',
  ) => {
    const count = { key: module?.keys, encoder: module?.encoders, fader: module?.faders }[control.kind] ?? 0;
    if (module && control.index < count) {
      profile = withMapping(
        profile,
        { control: { moduleUid: module.uid, ...control }, page: 0, gesture },
        { action, label },
      );
    }
  };
  const first = (type: CommanderModule['type']) => modules.find((module) => module.type === type);
  const core = first('core');
  const keys = first('deck') ?? core;

  parts.scenes.forEach(({ id, name }, index) =>
    put(keys, { kind: 'key', index }, 'press', newAction('scene-to-program', id), name),
  );
  if (kind === 'tour') {
    put(core, { kind: 'key', index: RECORDING_KEY }, 'hold', newAction('recording-toggle'));
    put(core, { kind: 'key', index: STREAM_KEY }, 'hold', newAction('stream-toggle'));
    // The strip the device points at: the master, or the channel furthest to the left.
    const [strip] = modules
      .filter(({ type }) => type === 'strip-master' || type === 'strip-channel')
      .sort((a, b) => Number(b.type === 'strip-master') - Number(a.type === 'strip-master') || a.position - b.position);
    const track = parts.channels[0];
    if (track) {
      put(strip, { kind: 'fader', index: 0 }, 'move', newAction('channel-volume', track.id), track.name);
    }
    return profile;
  }

  const sound = project.audioMixer.overlay.sounds.find(({ id }) => id === parts.soundId);
  if (sound) {
    put(keys, { kind: 'key', index: parts.scenes.length }, 'press', newAction('sound-toggle', sound.id), sound.name);
  }
  if (parts.effectId) {
    const effects = first('encoder-deck');
    const effectId = parts.effectId;
    ['gainDb', 'frequencyHz', 'q'].forEach((parameter, index) =>
      put(
        effects,
        { kind: 'encoder', index },
        'turn',
        { ...newAction('effect-parameter', effectId), parameter },
        fitText(parameterName(parameter), LIMITS.label),
      ),
    );
    const effect = project.audioMixer.channels.flatMap((channel) => channel.effects).find(({ id }) => id === effectId);
    put(effects, { kind: 'key', index: 0 }, 'press', newAction('effect-toggle', effectId), effect?.name);
  }
  profile = suggestedStrips(profile, modules, project);
  const names = new Map(parts.channels.map(({ id, name }) => [id, name]));
  return {
    ...profile,
    mappings: profile.mappings.map((mapping) =>
      mapping.action.kind === 'channel-volume'
        ? { ...mapping, label: names.get(mapping.action.targetId) ?? mapping.label }
        : mapping,
    ),
  };
}
