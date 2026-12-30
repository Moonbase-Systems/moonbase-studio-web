import { fitText, LIMITS } from '@moonbase/commander-protocol';

import type { DemoProjectParts } from '../../../studio/app/application/demo-project';
import type { Project } from '../../../studio/app/models/project.domain';
import type { CommanderModule } from '../models/commander-device.domain';
import type { CommanderMapping, CommanderProfile, CommanderResult } from '../models/commander-profile.domain';
import { demoProfile } from './commander-demo-profile';
import { newProfile } from './commander-profile-edits';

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
  /** `made`: the profile as the tour wrote it, before the person changed anything. */
  | { kind: 'ready'; made: CommanderProfile }
  | { kind: 'refused'; reason: 'no-space' | 'closed' | 'failed' };

/** What the profile points at, read from the open demo project. */
const partsOf = ({ scenes, audioMixer }: Project): DemoProjectParts => ({
  scenes: scenes.map(({ id, name }) => ({ id, name })),
  channels: audioMixer.channels.map(({ id, name }) => ({ id, name })),
  effectId: audioMixer.channels[0]?.effects[0]?.id ?? null,
  soundId: audioMixer.overlay.sounds[0]?.id ?? null,
});

/** The profile of the demo session, with the key of the last scene left free: the person assigns that one. */
export function tourProfile(
  project: Project,
  modules: readonly CommanderModule[],
  as: { id: number; name: string },
  parameterName: (parameter: string) => string,
): CommanderProfile {
  const parts = partsOf(project);
  const profile = demoProfile({ project, parts }, modules, 'demo', parameterName);
  const free = parts.scenes.at(-1)?.id;
  return {
    ...profile,
    ...as,
    mappings: profile.mappings.filter(({ action }) => action.kind !== 'scene-to-program' || action.targetId !== free),
  };
}

const sameMapping = (one: CommanderMapping, other: CommanderMapping): boolean =>
  JSON.stringify(one) === JSON.stringify(other);

/** Whether the person has put an action on a control since the tour made the profile. */
export const hasNewAction = (made: CommanderProfile, now: CommanderProfile | null): boolean =>
  now?.id === made.id && now.mappings.some((mapping) => !made.mappings.some((before) => sameMapping(before, mapping)));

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
      deps.onState({ kind: 'ready', made });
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
      deps.onState({ kind: 'ready', made: profile });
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
