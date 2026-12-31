import { LIMITS } from '@moonbase/commander-protocol';
import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildDemoProject } from '../../../studio/app/application/demo-project';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';
import { newAction, newProfile, withMapping } from './commander-profile-edits';
import { profileFits } from './commander-profile-messages';
import {
  type CommanderTourProfileState,
  type CommanderTourTrace,
  createCommanderTourProfile,
  doesTourStep,
  mappingOfTourStep,
  tourProfile,
} from './commander-tour-profile';

const owner = { claim: () => Promise.resolve(true), release: () => {} };
const NAME = 'Trasa Studio';

describe('profile of the tour of Studio', () => {
  let device: VirtualCommander;
  let commander: ReturnType<typeof useCommanderStore>;
  let profiles: ReturnType<typeof useCommanderProfileStore>;
  let kept: Map<string, CommanderTourTrace>;
  let state: CommanderTourProfileState;
  let closed: boolean;

  const connect = async () => {
    await commander.connect(createVirtualTransport(device), owner);
    await vi.waitFor(() => expect(profiles.status.kind).toBe('ready'));
  };
  /** A new one is a new tab: it knows only the trace. */
  const tab = () =>
    createCommanderTourProfile({
      device: () => {
        const now = commander.device;
        return now && now.activeProfileId !== null ? { ...now, activeProfileId: now.activeProfileId } : null;
      },
      closed: () => closed,
      build: (as) => ({ ...newProfile([], '')!, ...as }),
      name: () => NAME,
      create: profiles.create,
      activate: commander.activateProfile,
      remove: commander.deleteProfile,
      setAside: profiles.setAside,
      dropAside: profiles.dropAside,
      traces: {
        read: (uid) => kept.get(uid) ?? null,
        write: (trace) => void kept.set(trace.device, trace),
        remove: (uid) => void kept.delete(uid),
      },
      onState: (next) => (state = next),
    });
  const names = () => [...device.profiles.values()].map(({ name }) => name);

  beforeEach(async () => {
    setActivePinia(createPinia());
    device = new VirtualCommander();
    commander = useCommanderStore();
    profiles = useCommanderProfileStore();
    kept = new Map();
    state = { kind: 'none' };
    closed = false;
    await connect();
  });

  it('is active during the tour and gone after it', async () => {
    const tour = tab();
    await tour.begin();
    expect(state.kind).toBe('ready');
    await vi.waitFor(() => expect(profiles.draft?.name).toBe(NAME));
    expect(names()).toEqual(['Fabryczny', NAME]);

    await tour.end();
    expect(names()).toEqual(['Fabryczny']);
    await vi.waitFor(() => expect(profiles.draft?.name).toBe('Fabryczny'));
    expect(kept.size).toBe(0);
  });

  it('brings back the unsaved changes of the person with their undo', async () => {
    profiles.edit((before) => ({ ...before, name: 'Mine' }));
    const tour = tab();
    await tour.begin();
    await vi.waitFor(() => expect(profiles.draft?.name).toBe(NAME));
    await tour.end();
    await vi.waitFor(() => expect(profiles.draft?.name).toBe('Mine'));
    expect(names()).toEqual(['Fabryczny']);
    expect(profiles.dirty).toBe(true);
    await vi.waitFor(() => expect(profiles.status.kind).toBe('ready'));
    profiles.undo();
    expect(profiles.draft?.name).toBe('Fabryczny');
    expect(profiles.dirty).toBe(false);
  });

  it('cleans up in another tab after a cable that came out', async () => {
    const tour = tab();
    await tour.begin();
    tour.lost();
    await commander.disconnect();
    await tour.end();
    expect(names()).toContain(NAME);

    await connect();
    await tab().end();
    expect(names()).toEqual(['Fabryczny']);
    expect(kept.size).toBe(0);
  });

  it('goes on with the same profile when the cable is back during the tour', async () => {
    const tour = tab();
    await tour.begin();
    tour.lost();
    await commander.disconnect();
    await connect();
    await tour.begin();
    expect(state.kind).toBe('ready');
    expect(names()).toEqual(['Fabryczny', NAME]);
  });

  it('leaves a profile of the person alone that took the same place', async () => {
    kept.set(commander.device!.uid, { device: commander.device!.uid, id: 1, name: NAME, previous: 2 });
    await tab().end();
    expect(names()).toEqual(['Fabryczny']);
    expect(kept.size).toBe(0);
  });

  it('makes nothing when the device has no room or takes no changes', async () => {
    closed = true;
    await tab().begin();
    expect(state).toEqual({ kind: 'refused', reason: 'closed' });

    closed = false;
    while (device.profiles.size < LIMITS.profiles) {
      await profiles.create(newProfile([...device.profiles.values()], 'Full')!);
    }
    await vi.waitFor(() => expect(commander.device?.profiles).toHaveLength(LIMITS.profiles));
    await tab().begin();
    expect(state).toEqual({ kind: 'refused', reason: 'no-space' });
    expect(names()).not.toContain(NAME);
    expect(kept.size).toBe(0);
  });

  it('an end during the making still takes it away', async () => {
    const tour = tab();
    void tour.begin();
    await tour.end();
    expect(names()).toEqual(['Fabryczny']);
    expect(state.kind).toBe('none');
  });

  it('leaves the first scene for the person, and shows a level on the first knob', () => {
    const { project } = buildDemoProject({
      kind: 'demo',
      hasFader: false,
      texts: {
        name: 'Demo',
        scenes: { talk: 'Talk', presentation: 'Presentation', guest: 'Guest', pause: 'Break' },
        tracks: { microphone: 'Microphone', music: 'Music', guest: 'Guest' },
        jingle: 'Jingle',
        effect: 'Tone',
        slide: { title: 'Title', points: 'Points' },
        backSoon: 'Back soon',
      },
      ctx: { generateId: () => crypto.randomUUID(), now: () => new Date().toISOString() },
    });
    const made = tourProfile(project, commander.device!.modules, { id: 2, name: NAME }, (name) => name);
    const deck = commander.device!.modules.find(({ type }) => type === 'encoder-deck')!;
    expect(made).toMatchObject({ id: 2, name: NAME });
    expect(profileFits(made)).toBe(true);
    const all = new Set<string>(project.audioMixer.channels.map(({ id }) => id));
    const keys = made.mappings.filter(({ action }) => action.kind === 'scene-to-program');
    expect(keys.map(({ action }) => action.targetId)).toEqual(project.scenes.slice(1).map(({ id }) => id));

    const scene = newAction('scene-to-program', project.scenes[0]!.id);
    const own = withMapping(
      made,
      { control: { ...keys[0]!.control, index: 7 }, page: 0, gesture: 'press' },
      { action: scene },
    );
    expect(mappingOfTourStep(own, 'commander-scene-switched', all)?.action).toEqual(scene);
    expect(mappingOfTourStep(made, 'commander-level-changed', all)?.control.kind).toBe('fader');
    expect(mappingOfTourStep(made, 'commander-parameter-changed', all)).toMatchObject({
      control: { kind: 'encoder' },
      action: { kind: 'channel-volume', targetId: project.audioMixer.channels.at(-1)!.id },
    });
    expect(mappingOfTourStep(made, undefined, all)).toBeNull();
    // The presentation has no guest, so the mixer does not show that track.
    const [, music, guest] = project.audioMixer.channels;
    const shown = new Set<string>([...all].filter((id) => id !== guest!.id));
    expect(mappingOfTourStep(made, 'commander-parameter-changed', shown)?.action.targetId).toBe(music!.id);
    const turned = made.mappings.filter(({ gesture, control }) => gesture === 'turn' && control.moduleUid === deck.uid);
    expect(turned.map(({ action }) => action)).toEqual(
      project.audioMixer.channels.map(({ id }) => expect.objectContaining({ kind: 'channel-volume', targetId: id })),
    );
    const faders = made.mappings.filter(({ gesture }) => gesture === 'move');
    expect(faders.every((mapping) => doesTourStep(mapping, 'commander-level-changed', all))).toBe(true);
  });
});
