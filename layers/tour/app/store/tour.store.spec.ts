import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

import { TOUR_PROGRESS_STORAGE_KEY } from '../application/tour-progress';
import type { Tour, TourStep } from '../models/tour.domain';
import { DONE_PAUSE_MS, useTourStore } from './tour.store';
import { useTourProgressStore } from './tour-progress.store';

const step = (id: string, more: Partial<TourStep> = {}): TourStep => ({
  id,
  titleKey: `${id}.title`,
  bodyKey: `${id}.body`,
  ...more,
});

const TRIAL: Tour = {
  id: 'trial',
  nameKey: 'name',
  project: 'current',
  steps: [step('intro'), step('add', { waitFor: 'added' }), step('program', { requires: ['online'] }), step('end')],
};

const LIVE_SCENE = { stepId: 'live-scene', index: 8, total: 9, label: 'Controller · step 8 of 9' };

const OUTPUTS = [
  { streaming: true, recording: false },
  { streaming: false, recording: true },
];

describe('useTourStore', () => {
  const stored = new Map<string, string>();
  const added = ref(false);
  const online = ref(true);
  const onAir = ref({ streaming: false, recording: false });

  const open = () => {
    setActivePinia(createPinia());
    const tours = useTourStore();
    tours.registerTour(TRIAL);
    tours.registerOffer(TRIAL.id);
    tours.registerCondition('added', () => added.value);
    tours.registerRequirement('online', { isMet: () => online.value, reasonKey: 'why.online' });
    tours.registerBroadcast(() => onAir.value);
    return tours;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    stored.clear();
    added.value = false;
    online.value = true;
    onAir.value = { streaming: false, recording: false };
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('runs a tour to its end', () => {
    const tours = open();
    expect(tours.mode).toBe('none');
    expect(tours.start('trial')).toEqual({ ok: true });
    expect(tours.mode).toBe('internal');
    expect(tours.step?.id).toBe('intro');
    expect(tours.position).toEqual({ n: 1, total: 4 });
    expect(tours.card).toEqual({ phase: 'info', canNext: true, canBack: false, last: false });

    added.value = true;
    tours.next();
    expect(tours.card).toMatchObject({ phase: 'done', canNext: true, canBack: true });
    tours.next();
    tours.next();
    expect(tours.card).toMatchObject({ last: true });
    tours.next();
    expect(tours.mode).toBe('none');
    expect(useTourProgressStore().statusOf('trial')).toBe('completed');
  });

  it('waits for the action, says it is done, and goes on by itself', async () => {
    const tours = open();
    tours.start('trial');
    tours.next();
    expect(tours.card).toMatchObject({ phase: 'waiting', canNext: false });
    tours.next();
    expect(tours.step?.id).toBe('add');

    added.value = true;
    await nextTick();
    expect(tours.card?.phase).toBe('just-done');
    vi.advanceTimersByTime(DONE_PAUSE_MS - 1);
    expect(tours.step?.id).toBe('add');
    vi.advanceTimersByTime(1);
    expect(tours.step?.id).toBe('program');
  });

  it('does not go on by itself after the user moved', async () => {
    const tours = open();
    tours.start('trial');
    tours.next();
    added.value = true;
    await nextTick();
    tours.back();
    vi.advanceTimersByTime(DONE_PAUSE_MS * 2);
    expect(tours.step?.id).toBe('intro');
  });

  it('passes over a step without Bridge and says why it is greyed', () => {
    online.value = false;
    added.value = true;
    const tours = open();
    tours.start('trial');
    tours.next();
    tours.next();
    expect(tours.step?.id).toBe('end');
    expect(tours.position).toEqual({ n: 4, total: 4 });
    expect(tours.stepsOf('trial')[2]).toMatchObject({ available: false, reasonKey: 'why.online' });
    tours.back();
    expect(tours.step?.id).toBe('add');
  });

  it('greys a step whose requirement nobody registered, without a reason', () => {
    const tours = open();
    tours.registerTour({ ...TRIAL, id: 'other', steps: [step('deck', { requires: ['unknown'] })] });
    expect(tours.stepsOf('other')[0]).toMatchObject({ available: false, reasonKey: null });
    expect(tours.start('other')).toEqual({ ok: false, reason: 'no-step' });
  });

  it('keeps the place of a tour that was left', async () => {
    added.value = true;
    const tours = open();
    tours.start('trial');
    tours.next();
    tours.next();
    expect(tours.step?.id).toBe('program');
    tours.leave();
    expect(tours.mode).toBe('none');
    expect(useTourProgressStore().statusOf('trial')).toBe('in-progress');
    await nextTick();

    const later = open();
    expect(later.stepsOf('trial').find((row) => row.current)?.position).toBe(3);
    expect(later.resume('trial')).toEqual({ ok: true });
    expect(later.step?.id).toBe('program');
    expect(later.start('trial')).toEqual({ ok: true });
    expect(later.step?.id).toBe('intro');
  });

  it('refuses an unknown tour, and one on the demo project when nobody registered how to open it', () => {
    const tours = open();
    tours.registerTour({ ...TRIAL, id: 'on-demo', project: 'demo' });
    expect(tours.start('nothing')).toEqual({ ok: false, reason: 'unknown-tour' });
    expect(tours.start('on-demo')).toEqual({ ok: false, reason: 'no-demo-project' });
  });

  it('changes the text of a step with the requirement it names', () => {
    online.value = false;
    const tours = open();
    const bodyWhen = { requires: 'online', bodyKey: 'intro.other' };
    tours.registerTour({ ...TRIAL, id: 'texts', steps: [step('intro', { bodyWhen }), step('end')] });
    expect(tours.bodyKey).toBeNull();
    tours.start('texts');
    expect(tours.bodyKey).toBe('intro.body');
    online.value = true;
    expect(tours.bodyKey).toBe('intro.other');
    tours.next();
    expect(tours.bodyKey).toBe('end.body');
  });

  it('gives the card the widget of the step while it is registered and shown', () => {
    const tours = open();
    const component = { render: () => null };
    const shown = ref(false);
    tours.registerTour({ ...TRIAL, id: 'widgets', steps: [step('intro', { widget: 'hand' }), step('end')] });
    tours.start('widgets');
    expect(tours.widget).toBeNull();
    const remove = tours.registerWidget('hand', { component, isShown: () => shown.value });
    expect(tours.widget).toBeNull();
    shown.value = true;
    expect(tours.widget).toBe(component);
    tours.next();
    expect(tours.widget).toBeNull();
    tours.back();
    expect(tours.widget).toBe(component);
    remove();
    expect(tours.widget).toBeNull();
  });

  it('comes back to the step that made what the left one shows', () => {
    added.value = true;
    const tours = open();
    tours.registerTour({
      ...TRIAL,
      id: 'back',
      steps: [step('intro'), step('make'), step('see', { resumeAt: 'make' })],
    });
    tours.start('back');
    tours.next();
    tours.next();
    expect(tours.step?.id).toBe('see');
    tours.leave();
    expect(tours.stepsOf('back').find((row) => row.current)?.step.id).toBe('make');
    tours.resume('back');
    expect(tours.step?.id).toBe('make');
  });

  describe('a tour on the demo project', () => {
    /** The projects of Studio: whose is open, and the openings that wait for their files. */
    const setUp = () => {
      const tours = open();
      const shown = ref<'mine' | 'demo' | 'other'>('mine');
      let files: ((loaded: boolean) => void)[] = [];
      const calls: string[] = [];
      const unregister = tours.registerDemoProject({
        open: async () => {
          const loaded = await new Promise<boolean>((resolve) => files.push(resolve));
          calls.push(loaded ? 'open' : 'failed');
          shown.value = loaded ? 'demo' : shown.value;
          return loaded;
        },
        close: () => {
          files.forEach((callOff) => callOff(false));
          files = [];
          if (shown.value === 'demo') {
            calls.push('close');
            shown.value = 'mine';
          }
        },
        isOpen: () => shown.value === 'demo',
        isTaken: () => shown.value === 'other',
      });
      tours.registerTour({ ...TRIAL, id: 'on-demo', project: 'demo', steps: [step('intro'), step('end')] });
      const load = async (loaded = true) => {
        files.shift()?.(loaded);
        await vi.advanceTimersByTimeAsync(0);
      };
      const run = async () => {
        expect(tours.start('on-demo')).toEqual({ ok: true });
        await load();
        expect([tours.step?.id, shown.value]).toEqual(['intro', 'demo']);
      };
      return { tours, shown, calls, unregister, load, run };
    };

    it('opens the project before the first step', async () => {
      const { tours, shown, load } = setUp();
      tours.start('on-demo');
      expect([tours.mode, shown.value]).toEqual(['none', 'mine']);
      await load();
      expect([tours.mode, tours.step?.id, shown.value]).toEqual(['internal', 'intro', 'demo']);
    });

    it('does not start when the project did not open, and can be started again', async () => {
      const { tours, shown, calls, load, run } = setUp();
      tours.start('on-demo');
      await load(false);
      expect([tours.mode, shown.value, calls]).toEqual(['none', 'mine', ['failed']]);
      expect(tours.demoFailed).toBe('on-demo');
      tours.closeDemoFailure();
      expect(tours.demoFailed).toBeNull();
      expect(useTourProgressStore().statusOf('on-demo')).toBe('not-started');
      await run();
    });

    it.each<[string, 'completed' | 'in-progress', (of: ReturnType<typeof setUp>) => void]>([
      ['it is finished', 'completed', ({ tours }) => [tours.next(), tours.next()]],
      ['the user skips it', 'in-progress', ({ tours }) => tours.leave()],
      ['a real stream starts', 'in-progress', () => (onAir.value = { streaming: true, recording: false })],
      ['a real recording starts', 'in-progress', () => (onAir.value = { streaming: false, recording: true })],
      ['a step of the device comes', 'in-progress', ({ tours }) => tours.show(LIVE_SCENE)],
      ['another tour starts', 'in-progress', ({ tours }) => tours.start('trial')],
    ])('closes the project once when %s', async (_, status, end) => {
      const of = setUp();
      await of.run();
      end(of);
      await nextTick();
      expect([of.shown.value, of.calls]).toEqual(['mine', ['open', 'close']]);
      expect(of.tours.tour?.id).not.toBe('on-demo');
      expect(useTourProgressStore().statusOf('on-demo')).toBe(status);
    });

    it('does not come back after the step of the device', async () => {
      const { tours, run } = setUp();
      await run();
      tours.show(LIVE_SCENE);
      expect(tours.mode).toBe('external');
      tours.stop();
      expect(tours.mode).toBe('none');
    });

    it('ends when its project goes away, and closes no other', async () => {
      const { tours, shown, calls, run } = setUp();
      await run();
      shown.value = 'other';
      await nextTick();
      expect([tours.mode, shown.value, calls]).toEqual(['none', 'other', ['open']]);
    });

    it('ends when the page that opened it is gone', async () => {
      const { tours, unregister, run } = setUp();
      await run();
      unregister();
      await nextTick();
      expect(tours.mode).toBe('none');
    });

    it('does not start over the project of something else', () => {
      const { tours, shown, calls } = setUp();
      expect(tours.demoTaken).toBe(false);
      shown.value = 'other';
      expect(tours.demoTaken).toBe(true);
      expect(tours.start('on-demo')).toEqual({ ok: false, reason: 'demo-project-taken' });
      expect([shown.value, calls]).toEqual(['other', []]);
      expect(tours.start('trial')).toEqual({ ok: true });
    });

    it.each<[string, (of: ReturnType<typeof setUp>) => void]>([
      ['a real stream started', () => (onAir.value = { streaming: true, recording: false })],
      ['a step of the device came', ({ tours }) => tours.show(LIVE_SCENE)],
      ['another tour started', ({ tours }) => tours.start('trial')],
    ])('does not start when %s while its project was opening', async (_, interrupt) => {
      const of = setUp();
      of.tours.start('on-demo');
      interrupt(of);
      await nextTick();
      await of.load();
      expect([of.shown.value, of.calls]).toEqual(['mine', ['failed']]);
      expect(of.tours.tour?.id).not.toBe('on-demo');
      expect(of.tours.demoFailed).toBeNull();
    });

    it('starts once when it was asked for twice', async () => {
      const { tours, shown, load } = setUp();
      tours.start('on-demo');
      tours.start('on-demo');
      await load();
      expect(tours.demoFailed).toBeNull();
      expect([tours.step?.id, shown.value]).toEqual(['intro', 'demo']);
    });
  });

  describe('a tour of another device', () => {
    it('puts the tour of Studio aside and gives it back', () => {
      const tours = open();
      tours.start('trial');
      tours.next();
      tours.show(LIVE_SCENE);
      expect(tours.mode).toBe('external');
      expect(tours.card).toBeNull();
      expect(tours.position).toEqual({ n: 8, total: 9 });
      expect(useTourProgressStore().of('trial').stepId).toBe('add');
      expect(tours.start('trial')).toEqual({ ok: false, reason: 'external' });
      tours.next();

      tours.stop();
      expect(tours.mode).toBe('internal');
      expect(tours.step?.id).toBe('add');
      expect(tours.card?.phase).toBe('waiting');
    });

    it('does not let the tour of Studio go on underneath', async () => {
      const tours = open();
      tours.start('trial');
      tours.next();
      added.value = true;
      await nextTick();
      tours.show(LIVE_SCENE);
      vi.advanceTimersByTime(DONE_PAUSE_MS * 2);
      tours.stop();
      expect(tours.step?.id).toBe('add');
      expect(tours.card?.phase).toBe('done');
    });

    it('changes nothing when the same step is shown again', () => {
      const tours = open();
      tours.show(LIVE_SCENE);
      const shown = tours.external;
      tours.show({ ...LIVE_SCENE });
      expect(tours.external).toBe(shown);
      tours.show({ ...LIVE_SCENE, stepId: 'live-mix', index: 9 });
      expect(tours.position).toEqual({ n: 9, total: 9 });
    });

    it('shows a step nobody registered with its label only, and a registered one with its anchor', () => {
      const tours = open();
      tours.show(LIVE_SCENE);
      expect(tours.step).toBeNull();
      expect(tours.external?.label).toBe(LIVE_SCENE.label);
      tours.registerExternalStep(step('live-scene', { anchor: 'list' }));
      expect(tours.step?.anchor).toBe('list');
      tours.stop();
      expect(tours.mode).toBe('none');
      tours.stop();
      expect(tours.mode).toBe('none');
    });

    it('is skipped by the user, and its layer hears it when the tour of Studio is back', () => {
      const tours = open();
      const heard = vi.fn(() => ({ mode: tours.mode, stepId: tours.step?.id }));
      tours.registerExternalEnd(heard);
      tours.start('trial');
      tours.next();
      tours.show(LIVE_SCENE);
      tours.leave();
      expect(tours.external).toBeNull();
      expect(tours.card?.phase).toBe('waiting');
      expect(heard.mock.calls).toEqual([['skipped']]);
      expect(heard).toHaveReturnedWith({ mode: 'internal', stepId: 'add' });

      tours.stop();
      expect(tours.mode).toBe('internal');
      tours.leave();
      expect(tours.mode).toBe('none');
      expect(heard).toHaveBeenCalledTimes(1);
    });

    it('is skipped without a tour of Studio, and does not answer its proposal', () => {
      const tours = open();
      const heard = vi.fn(() => tours.mode);
      const remove = tours.registerExternalEnd(heard);
      tours.show(LIVE_SCENE);
      tours.leave();
      expect(heard).toHaveReturnedWith('none');
      expect(tours.proposal).toBe('tour');

      expect(tours.show(LIVE_SCENE)).toEqual({ ok: true });
      expect(tours.mode).toBe('external');
      remove();
      tours.leave();
      expect(tours.mode).toBe('none');
      expect(heard).toHaveBeenCalledTimes(1);
    });
  });

  describe('the output during a tour', () => {
    const OUTPUT: Tour = { ...TRIAL, id: 'output-trial', rehearsal: true };
    const QUIET = { touring: false, rehearsal: false };
    const TOURING = { touring: true, rehearsal: false };
    const TEACHING = { touring: true, rehearsal: true };
    const device = ref(QUIET);

    const openWithDevice = () => {
      device.value = QUIET;
      const tours = open();
      tours.registerTour(OUTPUT);
      const remove = tours.registerDevice(() => device.value);
      const output = () => ({ held: tours.outputHeld, rehearsal: tours.rehearsal });
      return { tours, output, remove };
    };
    const FREE = { held: false, rehearsal: false };
    const HELD = { held: true, rehearsal: false };
    const REHEARSAL = { held: true, rehearsal: true };

    it('is free without a tour, also when no device is registered', () => {
      const { output, remove } = openWithDevice();
      expect(output()).toEqual(FREE);
      device.value = TEACHING;
      expect(output()).toEqual(REHEARSAL);
      remove();
      expect(output()).toEqual(FREE);
    });

    it('is held in a tour of Studio, and a rehearsal only in one that teaches it', () => {
      const { tours, output } = openWithDevice();
      tours.start('trial');
      expect(output()).toEqual(HELD);
      tours.leave();
      expect(output()).toEqual(FREE);
      tours.start('output-trial');
      expect(output()).toEqual(REHEARSAL);
      tours.finish();
      expect(output()).toEqual(FREE);
    });

    it('follows the device while it is in its tour, with or without a step in Studio', () => {
      const { tours, output } = openWithDevice();
      device.value = TOURING;
      expect(output()).toEqual(HELD);
      tours.show(LIVE_SCENE);
      expect(output()).toEqual(HELD);
      device.value = TEACHING;
      expect(output()).toEqual(REHEARSAL);

      tours.leave();
      expect(tours.mode).toBe('none');
      expect(output()).toEqual(REHEARSAL);
      device.value = TOURING;
      expect(output()).toEqual(HELD);
      device.value = QUIET;
      expect(output()).toEqual(FREE);
    });

    it('takes no rehearsal from a device that is not in its tour', () => {
      const { tours, output } = openWithDevice();
      device.value = { touring: false, rehearsal: true };
      expect(output()).toEqual(FREE);
      tours.start('trial');
      expect(output()).toEqual(HELD);
    });

    it('is held by an external step alone, and asks the device, not the tour put aside', () => {
      const { tours, output } = openWithDevice();
      tours.start('output-trial');
      tours.show(LIVE_SCENE);
      expect(output()).toEqual(HELD);
      device.value = TEACHING;
      expect(output()).toEqual(REHEARSAL);
      device.value = QUIET;
      tours.stop();
      expect(tours.mode).toBe('internal');
      expect(output()).toEqual(REHEARSAL);
    });

    it.each(OUTPUTS)('is never held while something real runs, whatever the device says: %o', async (now) => {
      const { tours, output } = openWithDevice();
      device.value = TEACHING;
      tours.start('output-trial');
      tours.show(LIVE_SCENE);
      onAir.value = now;
      // At once, before the store has ended the tours.
      expect(tours.mode).toBe('external');
      expect(output()).toEqual(FREE);
      await nextTick();
      expect(tours.mode).toBe('none');
      expect(output()).toEqual(FREE);

      onAir.value = { streaming: false, recording: false };
      expect(output()).toEqual(REHEARSAL);
      device.value = QUIET;
      expect(output()).toEqual(FREE);
    });
  });

  describe('on air', () => {
    it.each(OUTPUTS)('starts no tour: %o', (now) => {
      onAir.value = now;
      const tours = open();
      expect(tours.blocked).toBe(true);
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(true);
      expect(tours.start('trial')).toEqual({ ok: false, reason: 'on-air' });
      expect(tours.resume('trial')).toEqual({ ok: false, reason: 'on-air' });
    });

    it.each(OUTPUTS)('ends a tour of Studio and keeps its place: %o', async (now) => {
      const tours = open();
      tours.start('trial');
      tours.next();
      onAir.value = now;
      await nextTick();
      expect(tours.mode).toBe('none');
      expect(useTourProgressStore().of('trial').stepId).toBe('add');
    });

    it.each(OUTPUTS)('shows no step of another device and says why: %o', async (now) => {
      const tours = open();
      const heard = vi.fn();
      tours.registerExternalEnd(heard);
      onAir.value = now;
      expect(tours.show(LIVE_SCENE)).toEqual({ ok: false, reason: 'on-air' });
      await nextTick();
      expect(tours.mode).toBe('none');
      expect(heard).not.toHaveBeenCalled();

      onAir.value = { streaming: false, recording: false };
      expect(tours.show(LIVE_SCENE)).toEqual({ ok: true });
      expect(tours.show({ ...LIVE_SCENE })).toEqual({ ok: true });
      expect(tours.mode).toBe('external');
    });

    it.each(OUTPUTS)('ends the tour of another device, and its layer hears it once: %o', async (now) => {
      const tours = open();
      const modes: string[] = [];
      const heard = vi.fn(() => modes.push(tours.mode));
      tours.registerExternalEnd(heard);
      tours.show(LIVE_SCENE);
      onAir.value = now;
      await nextTick();
      expect(tours.mode).toBe('none');
      expect(heard.mock.calls).toEqual([['on-air']]);
      expect(modes).toEqual(['none']);

      onAir.value = { streaming: true, recording: true };
      await nextTick();
      tours.stop();
      expect(heard).toHaveBeenCalledTimes(1);
    });

    it('does not tell the layer of the device about its own stop, or about a tour of Studio', async () => {
      const tours = open();
      const heard = vi.fn();
      tours.registerExternalEnd(heard);
      tours.show(LIVE_SCENE);
      tours.stop();
      tours.start('trial');
      onAir.value = { streaming: true, recording: false };
      await nextTick();
      expect(tours.mode).toBe('none');
      expect(heard).not.toHaveBeenCalled();
    });

    it.each(OUTPUTS)('does not give back a tour put aside under the external step: %o', async (now) => {
      const tours = open();
      tours.start('trial');
      tours.next();
      tours.show(LIVE_SCENE);
      onAir.value = now;
      await nextTick();
      expect(tours.mode).toBe('none');
      onAir.value = { streaming: false, recording: false };
      await nextTick();
      tours.stop();
      expect(tours.mode).toBe('none');
      expect(useTourProgressStore().of('trial').stepId).toBe('add');
    });
  });

  describe('progress in this browser', () => {
    it('is written and read back', async () => {
      const tours = open();
      tours.start('trial');
      tours.next();
      useTourProgressStore().setHintsOff(true);
      await nextTick();
      expect(JSON.parse(stored.get(TOUR_PROGRESS_STORAGE_KEY) ?? '')).toEqual({
        tours: { trial: { stepId: 'add', completed: false } },
        hintsOff: true,
        offerSkipped: false,
      });
      open();
      expect(useTourProgressStore().of('trial').stepId).toBe('add');
      expect(useTourProgressStore().hintsOff).toBe(true);
    });

    it('lasts for the page when the browser refuses to store', async () => {
      vi.stubGlobal('localStorage', {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
      });
      const tours = open();
      tours.start('trial');
      await nextTick();
      expect(useTourProgressStore().statusOf('trial')).toBe('in-progress');
    });
  });

  describe('preparation of the view', () => {
    const LONG: Tour = {
      ...TRIAL,
      id: 'long',
      steps: [
        step('intro'),
        step('list', { prepare: 'open-list', waitFor: 'added' }),
        step('panel', { prepare: 'open-panel' }),
      ],
    };

    const openLong = () => {
      const tours = open();
      const calls: string[] = [];
      tours.registerTour(LONG);
      tours.registerPreparation('open-list', () => {
        calls.push('list');
        return undefined;
      });
      tours.registerPreparation('open-panel', () => {
        calls.push('panel');
        return undefined;
      });
      return { tours, calls };
    };

    it('runs each time a step opens, in both directions', () => {
      const { tours, calls } = openLong();
      tours.start('long');
      expect(calls).toEqual([]);
      added.value = true;
      tours.next();
      tours.next();
      tours.back();
      expect(calls).toEqual(['list', 'panel', 'list']);
    });

    it('runs once for a step, not again when its action is done', async () => {
      const { tours, calls } = openLong();
      tours.start('long');
      tours.next();
      added.value = true;
      await nextTick();
      expect(tours.card?.phase).toBe('just-done');
      expect(calls).toEqual(['list']);
      vi.advanceTimersByTime(DONE_PAUSE_MS);
      expect(calls).toEqual(['list', 'panel']);
    });

    it('runs when a tour is resumed, and when it comes back after another device', () => {
      const { tours, calls } = openLong();
      tours.start('long');
      tours.next();
      tours.leave();
      tours.resume('long');
      expect(calls).toEqual(['list', 'list']);
      tours.show(LIVE_SCENE);
      tours.stop();
      expect(calls).toEqual(['list', 'list', 'list']);
    });

    it('runs for a step of another device, once for the same step', () => {
      const { tours, calls } = openLong();
      tours.registerExternalStep(step('live-scene', { prepare: 'open-panel' }));
      tours.show(LIVE_SCENE);
      tours.show({ ...LIVE_SCENE });
      expect(calls).toEqual(['panel']);
    });

    it('takes back what a step of another device opened when the user skips it', () => {
      const tours = open();
      const calls: string[] = [];
      tours.registerPreparation('open-panel', () => {
        calls.push('open');
        return () => calls.push('close');
      });
      tours.registerExternalStep(step('live-scene', { prepare: 'open-panel' }));
      tours.show(LIVE_SCENE);
      tours.leave();
      expect(calls).toEqual(['open', 'close']);
    });

    it('does not hold a step whose preparation nobody registered', () => {
      const tours = open();
      tours.registerTour(LONG);
      expect(tours.start('long')).toEqual({ ok: true });
      tours.next();
      expect(tours.step?.id).toBe('list');
    });

    it('takes back what it left open, whichever way the step closes', () => {
      const tours = open();
      const calls: string[] = [];
      tours.registerTour(LONG);
      tours.registerPreparation('open-list', () => {
        calls.push('open');
        return () => calls.push('close');
      });
      const ways = [() => tours.back(), () => tours.leave(), () => tours.show(LIVE_SCENE)];
      for (const way of ways) {
        tours.start('long');
        tours.next();
        calls.length = 0;
        way();
        expect(calls).toEqual(['close']);
      }
      calls.length = 0;
      tours.stop();
      expect(calls).toEqual(['open']);
    });

    it('takes back when a stream ends the tour', async () => {
      const tours = open();
      const close = vi.fn();
      tours.registerTour(LONG);
      tours.registerPreparation('open-list', () => close);
      tours.start('long');
      tours.next();
      onAir.value = { streaming: true, recording: false };
      await nextTick();
      expect(close).toHaveBeenCalledTimes(1);
    });

    it('opens a step as done when the preparation showed the action was done', () => {
      const tours = open();
      tours.registerTour(LONG);
      tours.registerPreparation('open-list', () => {
        added.value = true;
        return undefined;
      });
      tours.start('long');
      tours.next();
      expect(tours.card?.phase).toBe('done');
    });
  });

  describe('a step the project may not need', () => {
    const ASKS: Tour = {
      ...TRIAL,
      id: 'asks',
      steps: [step('first', { waitFor: 'added', omitIfDone: true }), step('list'), step('end')],
    };

    it('does not count when its action is done, and keeps its number in the run that asked', async () => {
      const tours = open();
      tours.registerTour(ASKS);
      tours.start('asks');
      expect(tours.position).toEqual({ n: 1, total: 3 });
      added.value = true;
      await nextTick();
      tours.next();
      expect(tours.position).toEqual({ n: 2, total: 3 });
      expect(tours.stepsOf('asks')).toHaveLength(3);
      tours.show(LIVE_SCENE);
      tours.stop();
      expect(tours.position).toEqual({ n: 2, total: 3 });
      tours.leave();
      expect(tours.stepsOf('asks')).toHaveLength(2);
      tours.resume('asks');
      expect(tours.position).toEqual({ n: 1, total: 2 });
    });
  });

  it('proposes nothing until a layer names a tour it registered', () => {
    setActivePinia(createPinia());
    const tours = useTourStore();
    expect(tours.proposal).toBeNull();
    tours.registerOffer('trial');
    expect(tours.offeredTourId).toBeNull();
    expect(tours.proposalPending).toBe(false);
    const remove = tours.registerTour(TRIAL);
    expect(tours.offeredTourId).toBe('trial');
    expect(tours.proposal).toBe('tour');
    remove();
    expect(tours.proposal).toBeNull();
  });

  describe('the proposal', () => {
    it('stands until the user skips it, also on the next visit', async () => {
      const tours = open();
      expect(tours.proposal).toBe('tour');
      useTourProgressStore().skipOffer();
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(false);
      await nextTick();
      expect(open().proposal).toBeNull();
    });

    it('keeps its place while its tour runs, and gives it up when the tour is finished', () => {
      added.value = true;
      const tours = open();
      tours.start('trial');
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(true);
      while (tours.mode === 'internal') {
        tours.next();
      }
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(false);
    });

    it('is skipped together with its tour, which can still be resumed', () => {
      const tours = open();
      tours.start('trial');
      tours.leave();
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(false);
      expect(tours.resume('trial')).toEqual({ ok: true });
    });

    it('stays after another tour was skipped, and after a stream ended its own', async () => {
      const tours = open();
      tours.registerTour({ ...TRIAL, id: 'other' });
      tours.start('other');
      tours.leave();
      expect(tours.proposal).toBe('tour');
      tours.start('trial');
      onAir.value = { streaming: true, recording: false };
      await nextTick();
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(true);
      onAir.value = { streaming: false, recording: false };
      expect(tours.proposal).toBe('tour');
    });

    it('gives its place to the information about the hints, and Undo brings it back', () => {
      const tours = open();
      const progress = useTourProgressStore();
      progress.turnHintsOff();
      expect(progress.hintsOff).toBe(true);
      expect(tours.proposal).toBe('hints-off');
      expect(tours.proposalPending).toBe(true);
      progress.undoHintsOff();
      expect(progress.hintsOff).toBe(false);
      expect(tours.proposal).toBe('tour');
    });

    it('is over after OK, and the information does not come on the next visit', async () => {
      const tours = open();
      const progress = useTourProgressStore();
      progress.turnHintsOff();
      await nextTick();
      progress.closeHintsOffNotice();
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(false);
      const later = open();
      expect(useTourProgressStore().hintsOff).toBe(true);
      expect(later.proposalPending).toBe(false);
    });

    it('is not followed by the information when the switch in the menu turns the hints off', () => {
      const tours = open();
      useTourProgressStore().setHintsOff(true);
      expect(tours.proposal).toBeNull();
      expect(tours.proposalPending).toBe(false);
    });

    it('closes the information when the switch or a tour from the menu answers instead', () => {
      const tours = open();
      const progress = useTourProgressStore();
      progress.turnHintsOff();
      progress.setHintsOff(false);
      expect(tours.proposal).toBe('tour');
      progress.turnHintsOff();
      tours.start('trial');
      tours.leave();
      expect(tours.proposal).toBeNull();
    });
  });
});
