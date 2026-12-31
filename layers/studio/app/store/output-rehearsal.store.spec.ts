import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { ref } from 'vue';

import type { Tour } from '../../../tour/app/models/tour.domain';
import { useTourStore } from '../../../tour/app/store/tour.store';
import { createEmptyProject } from '../models/project.domain';
import { useOutputRehearsalStore } from './output-rehearsal.store';
import { useStudioSessionStore } from './studio-session.store';

const tour = (id: string, rehearsal?: boolean): Tour => ({
  id,
  nameKey: id,
  project: 'current',
  steps: [{ id: 'one', titleKey: 'one', bodyKey: 'one' }],
  ...(rehearsal ? { rehearsal } : {}),
});

describe('output rehearsal store', () => {
  const onAir = ref(false);
  const device = ref({ touring: false, rehearsal: false });
  let tours: ReturnType<typeof useTourStore>;
  let store: ReturnType<typeof useOutputRehearsalStore>;

  const startAll = () => {
    store.run({ output: 'stream', command: 'start' });
    store.run({ output: 'recording', command: 'start' });
  };

  beforeEach(() => {
    setActivePinia(createPinia());
    onAir.value = false;
    device.value = { touring: false, rehearsal: false };
    tours = useTourStore();
    tours.registerTour(tour('output', true));
    tours.registerTour(tour('basics'));
    tours.registerBroadcast(() => ({ streaming: onAir.value, recording: false }));
    tours.registerDevice(() => device.value);
    store = useOutputRehearsalStore();
  });

  it('runs nothing without a tour that teaches the output', () => {
    startAll();
    expect([store.active, store.held, store.streaming, store.recording]).toEqual([false, false, false, false]);
    tours.start('basics');
    startAll();
    expect([store.active, store.held, store.streaming, store.recording]).toEqual([false, true, false, false]);
  });

  it('holds the output while a lent project is open, but never the stop of a real one', () => {
    const session = useStudioSessionStore();
    session.initialize();
    session.createProject({ name: 'Mine' });
    session.lendProject(createEmptyProject({ id: 'demo', name: 'Demo', type: 'general' }));
    expect([store.held, store.active]).toEqual([true, false]);
    onAir.value = true;
    expect(store.held).toBe(false);
    onAir.value = false;
    session.returnProject();
    expect(store.held).toBe(false);
  });

  it('remembers that the stream was stopped', () => {
    tours.start('output');
    startAll();
    expect([store.streaming, store.recording, store.streamEnded]).toEqual([true, true, false]);
    store.run({ output: 'stream', command: 'stop' });
    expect([store.streaming, store.recording, store.streamEnded]).toEqual([false, true, true]);
  });

  it.each<[string, () => void]>([
    ['the user skips the tour', () => tours.leave()],
    ['the tour is finished', () => tours.next()],
    ['a real stream starts', () => (onAir.value = true)],
    ['the device shows its own step', () => tours.show({ stepId: 'x', index: 1, total: 2, label: 'x' })],
  ])('ends when %s', (_, end) => {
    tours.start('output');
    startAll();
    end();
    expect([store.active, store.streaming, store.recording, store.streamEnded]).toEqual([false, false, false, false]);
  });

  it('ends with the step of the device, also when the device goes away', () => {
    device.value = { touring: true, rehearsal: true };
    startAll();
    expect(store.streaming).toBe(true);
    device.value = { touring: false, rehearsal: false };
    expect([store.active, store.held, store.streaming, store.recording]).toEqual([false, false, false, false]);
  });

  it('holds nothing back while a real stream runs', () => {
    device.value = { touring: true, rehearsal: true };
    onAir.value = true;
    expect([store.active, store.held]).toEqual([false, false]);
  });
});
