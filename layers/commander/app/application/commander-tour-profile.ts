import { fitText, LIMITS } from '@moonbase/commander-protocol';

import type { DemoProjectParts } from '../../../studio/app/application/demo-project';
import type { Project } from '../../../studio/app/models/project.domain';
import type { CommanderModule } from '../models/commander-device.domain';
import type {
  CommanderActionKind,
  CommanderGesture,
  CommanderMapping,
  CommanderProfile,
  CommanderResult,
} from '../models/commander-profile.domain';
import { demoProfile } from './commander-demo-profile';
import { newAction, newProfile, withMapping } from './commander-profile-edits';

/** The profile the tour of Studio made on a device, and what to go back to. Outlives the tab. */
export type CommanderTourTrace = { device: string; id: number; name: string; previous: number };

/** Where the trace is kept, one for each device. */
export type CommanderTourTraces = {
  read(device: string): CommanderTourTrace | null;
  write(trace: CommanderTourTrace): void;
  remove(device: string): void;
};

export type CommanderTourProfileState =
  | { kind: 'none' }
  | { kind: 'making' }
  | { kind: 'ready'; id: number }
  | { kind: 'refused'; reason: 'no-space' | 'closed' | 'failed' };

/** What the profile points at, read from the open demo project. */
const partsOf = ({ scenes, audioMixer }: Project): DemoProjectParts => ({
  scenes: scenes.map(({ id, name }) => ({ id, name })),
  channels: audioMixer.channels.map(({ id, name }) => ({ id, name })),
  effectId: audioMixer.channels[0]?.effects[0]?.id ?? null,
  soundId: audioMixer.overlay.sounds[0]?.id ?? null,
});

/**
 * The profile of the demo session, with two differences. The first scene is on no key: Studio offers it first, so the
 * person puts it on a free one. The first knob of the encoder deck moves a level, which can be seen in the mixer.
 */
export function tourProfile(
  project: Project,
  modules: readonly CommanderModule[],
  as: { id: number; name: string },
  parameterName: (parameter: string) => string,
): CommanderProfile {
  const parts = partsOf(project);
  const demo = demoProfile({ project, parts }, modules, 'demo', parameterName);
  const first = parts.scenes[0]?.id;
  const profile: CommanderProfile = {
    ...demo,
    ...as,
    mappings: demo.mappings.filter(({ action }) => action.kind !== 'scene-to-program' || action.targetId !== first),
  };
  const knob = profile.mappings.find(({ action, gesture }) => gesture === 'turn' && action.kind === 'effect-parameter');
  const track = parts.channels[1] ?? parts.channels[0];
  return knob && track
    ? withMapping(profile, knob, { action: newAction('channel-volume', track.id), label: track.name })
    : profile;
}

const DONE_WITH: Readonly<Record<string, { gesture: CommanderGesture; action: CommanderActionKind }>> = {
  'commander-scene-switched': { gesture: 'press', action: 'scene-to-program' },
  'commander-level-changed': { gesture: 'move', action: 'channel-volume' },
  'commander-parameter-changed': { gesture: 'turn', action: 'channel-volume' },
};

/** The mapping that does what a step waits for. The one the person made comes first, as the last of the profile. */
export const mappingOfTourStep = (
  profile: CommanderProfile | null,
  waitFor: string | undefined,
): CommanderMapping | null => {
  const wanted = DONE_WITH[waitFor ?? ''];
  return (
    profile?.mappings.findLast(({ gesture, action }) => gesture === wanted?.gesture && action.kind === wanted.action) ??
    null
  );
};

/** Gives the tour of Studio a real profile on the device, so "Save" can be taught, and takes it away afterwards. */
export const createCommanderTourProfile = (deps: {
  device(): { uid: string; activeProfileId: number; profiles: readonly { id: number; name: string }[] } | null;
  /** The device takes no changes now: its shop mode or its lock. */
  closed(): boolean;
  build(as: { id: number; name: string }): CommanderProfile | null;
  name(): string;
  /** Writes the profile and makes it the active one. */
  create(profile: CommanderProfile): Promise<CommanderResult>;
  activate(id: number): Promise<CommanderResult>;
  remove(id: number): Promise<CommanderResult>;
  setAside(): void;
  dropAside(): void;
  traces: CommanderTourTraces;
  onState(state: CommanderTourProfileState): void;
}) => {
  /** The tour runs and a device is connected. */
  let wanted = false;
  let made: CommanderProfile | null = null;
  let work: Promise<void> = Promise.resolve();
  /** One thing at a time: an end during the making waits for it. */
  const then = (step: () => Promise<void>): Promise<void> => (work = work.then(step, step));

  /** The profile of the tour that is still on this device. A profile with another name is one of the person. */
  const left = (): CommanderTourTrace | null => {
    const device = deps.device();
    const trace = device && deps.traces.read(device.uid);
    if (!device || !trace) {
      return null;
    }
    // The list of the device may still be on its way after the write.
    if (made?.id !== trace.id && !device.profiles.some(({ id, name }) => id === trace.id && name === trace.name)) {
      deps.traces.remove(device.uid);
      return null;
    }
    return trace;
  };

  const clean = async () => {
    const trace = left();
    const device = deps.device();
    if (!trace || !device || deps.closed()) {
      return;
    }
    if (device.activeProfileId === trace.id) {
      const others = device.profiles.filter(({ id }) => id !== trace.id);
      const back = others.find(({ id }) => id === trace.previous) ?? others[0];
      if (!back || !(await deps.activate(back.id)).ok) {
        return;
      }
    }
    const removed = await deps.remove(trace.id);
    if (removed.ok || removed.reason === 'not-found') {
      deps.traces.remove(trace.device);
    }
  };

  const make = async () => {
    const device = deps.device();
    if (!wanted || !device) {
      return;
    }
    if (deps.closed()) {
      deps.onState({ kind: 'refused', reason: 'closed' });
      return;
    }
    const trace = left();
    if (trace && made?.id === trace.id && device.activeProfileId === trace.id) {
      // The cable was out for a moment, and the tour still runs.
      deps.onState({ kind: 'ready', id: made.id });
      return;
    }
    await clean();
    const now = deps.device();
    if (!now) {
      return;
    }
    const empty = newProfile(now.profiles, fitText(deps.name(), LIMITS.profileName));
    const profile = empty && deps.build({ id: empty.id, name: empty.name });
    if (!empty || !profile) {
      deps.onState({ kind: 'refused', reason: empty ? 'failed' : 'no-space' });
      return;
    }
    // Before the write: a cable that goes out during it leaves the profile there too.
    deps.traces.write({ device: now.uid, id: profile.id, name: profile.name, previous: now.activeProfileId });
    deps.setAside();
    const result = await deps.create(profile);
    if (!result.ok) {
      const removed = await deps.remove(profile.id);
      if (removed.ok || removed.reason === 'not-found') {
        deps.traces.remove(now.uid);
      }
      deps.dropAside();
      deps.onState({ kind: 'refused', reason: result.reason === 'no-space' ? 'no-space' : 'failed' });
      return;
    }
    made = profile;
    if (wanted) {
      deps.onState({ kind: 'ready', id: profile.id });
    }
  };

  return {
    /** The tour runs and a device is connected. Also after a cable that was out. */
    begin: () => {
      wanted = true;
      deps.onState({ kind: 'making' });
      return then(make);
    },
    /** The cable is out, and the tour waits for it. */
    lost: () => {
      wanted = false;
      deps.onState({ kind: 'none' });
    },
    /** The tour ended, or a device was connected without a tour. */
    end: () => {
      wanted = false;
      deps.onState({ kind: 'none' });
      return then(async () => {
        await clean();
        made = null;
      });
    },
  };
};
