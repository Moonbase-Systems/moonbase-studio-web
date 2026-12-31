import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';

import { DONE_PAUSE_MS, useTourStore } from '../../../tour/app/store/tour.store';
import { useTourProgressStore } from '../../../tour/app/store/tour-progress.store';
import type { BridgeConnectionState } from '../application/bridge-connection';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useOutputRehearsalStore } from '../store/output-rehearsal.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useDemoProject } from './useDemoProject';
import { useStudioTours } from './useStudioTours';

describe('the tour "Output" in Studio', () => {
  let scope = effectScope();
  const recording = { state: ref('idle') };
  const fetchFile = vi.fn();

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setActivePinia(createPinia());
    recording.state.value = 'idle';
    fetchFile.mockReset().mockImplementation(async () => new Response(new Blob(['film'])));
    vi.stubGlobal('fetch', fetchFile);
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }));
    scope = effectScope();
  });
  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The user has a project with an unsaved scene, and starts the tour. */
  const setUp = () => {
    const session = useStudioSessionStore();
    const tours = useTourStore();
    session.initialize();
    session.createProject({ name: 'Mine' });
    session.createScene('Unsaved');
    const mine = session.project;
    scope.run(() => useStudioTours(recording as Parameters<typeof useStudioTours>[0]));
    const expectMineBack = () => {
      expect(session.project).toBe(mine);
      expect([session.lent, session.isDirty, session.canUndo]).toEqual([false, true, true]);
    };
    return { session, tours, rehearsal: useOutputRehearsalStore(), expectMineBack };
  };
  const start = async (of: ReturnType<typeof setUp>) => {
    expect(of.tours.start('output')).toEqual({ ok: true });
    await vi.waitFor(() => expect(of.tours.step?.id).toBe('intro'));
    expect([of.session.lent, of.session.project?.name]).toEqual([true, 'studio.demoProject.name.demo']);
  };
  const goTo = (tours: ReturnType<typeof useTourStore>, id: string) => {
    for (let left = 10; tours.step?.id !== id && left > 0; left -= 1) {
      tours.next();
    }
    expect(tours.step?.id).toBe(id);
  };

  it('leads through the rehearsal of the stream, which never counts as on air', async () => {
    const of = setUp();
    const { tours, rehearsal } = of;
    await start(of);
    vi.useFakeTimers();
    goTo(tours, 'start');
    expect(tours.card).toMatchObject({ phase: 'waiting', canNext: false });
    rehearsal.run({ output: 'stream', command: 'start' });
    rehearsal.run({ output: 'recording', command: 'start' });
    await nextTick();
    expect([rehearsal.streaming, rehearsal.recording, tours.blocked]).toEqual([true, true, false]);
    expect(tours.card?.phase).toBe('just-done');
    vi.advanceTimersByTime(DONE_PAUSE_MS);
    expect(tours.step?.id).toBe('status');
    tours.next();
    expect(tours.card?.phase).toBe('waiting');
    rehearsal.run({ output: 'stream', command: 'stop' });
    await nextTick();
    vi.advanceTimersByTime(DONE_PAUSE_MS);
    expect(tours.step?.id).toBe('recording');
    tours.next();
    tours.next();
    expect(tours.mode).toBe('none');
    expect(useTourProgressStore().statusOf('output')).toBe('completed');
    of.expectMineBack();
  });

  it('passes over the step about Program without Bridge, and says why in the list', async () => {
    const of = setUp();
    const { tours } = of;
    await start(of);
    goTo(tours, 'auto-setup');
    tours.next();
    expect(tours.step?.id).toBe('start');
    expect(tours.position).toEqual({ n: 6, total: 10 });
    expect(tours.stepsOf('output').filter(({ available }) => !available)).toMatchObject([
      { step: { id: 'program' }, reasonKey: 'tour.requires.bridge' },
    ]);
    tours.back();
    expect(tours.step?.id).toBe('auto-setup');
  });

  it('gives another reason once Bridge has refused the project', async () => {
    const of = setUp();
    await start(of);
    const sync = useBridgeProjectSyncStore();
    useBridgeConnectionStore().state = { status: 'connected' } as BridgeConnectionState;
    const reason = () => of.tours.stepsOf('output').find(({ step }) => step.id === 'program')?.reasonKey;
    expect(reason()).toBe('tour.requires.bridgeProject');
    sync.set({ ...sync.state, refused: { kind: 'unsupported_format', formatVersion: 6, supported: [4, 5] } });
    expect(reason()).toBe('tour.requires.bridgeTooOld');
    sync.set({ ...sync.state, refused: { kind: 'too_large', bytes: 1 } });
    expect(reason()).toBe('tour.requires.bridgeRefused');
    sync.set({ ...sync.state, refused: null });
    expect(reason()).toBe('tour.requires.bridgeProject');
  });

  it.each<[string, (of: ReturnType<typeof setUp>) => void]>([
    ['the user skips it', ({ tours }) => tours.leave()],
    ['a real recording starts', () => (recording.state.value = 'recording')],
    ['a step of the device comes', ({ tours }) => tours.show({ stepId: 'x', index: 1, total: 2, label: 'x' })],
    ['the workspace is closed', () => scope.stop()],
  ])('gives the project of the user back when %s', async (_, end) => {
    const of = setUp();
    await start(of);
    of.session.createScene('Not mine');
    end(of);
    await nextTick();
    expect(of.tours.tour).toBeNull();
    of.expectMineBack();
  });

  it('leaves the project of the user alone when a file of the demo project does not load', async () => {
    fetchFile.mockResolvedValue(new Response(null, { status: 404 }));
    const of = setUp();
    of.tours.start('output');
    await vi.waitFor(() =>
      expect(console.warn).toHaveBeenCalledWith('[studio] demo project not opened', expect.anything()),
    );
    await nextTick();
    expect(of.tours.mode).toBe('none');
    of.expectMineBack();
  });

  it('neither starts over the project of the Commander nor closes it', async () => {
    const of = setUp();
    const { openDemoProject, closeDemoProject } = useDemoProject();
    const opening = openDemoProject({ kind: 'tour', hasFader: true });
    expect(of.tours.demoTaken).toBe(true);
    expect(of.tours.start('output')).toEqual({ ok: false, reason: 'demo-project-taken' });
    const theirs = await opening;
    expect(of.tours.start('output')).toEqual({ ok: false, reason: 'demo-project-taken' });
    scope.stop();
    expect([of.session.lent, of.session.project?.id]).toEqual([true, theirs?.project.id]);
    closeDemoProject();
    of.expectMineBack();
  });

  it('keeps its project when the Commander asks for one, and gives the user theirs back at the end', async () => {
    const of = setUp();
    const { openDemoProject, closeDemoProject } = useDemoProject();
    await start(of);
    const { project } = of.session;
    expect(await openDemoProject({ kind: 'demo', hasFader: true })).toBeNull();
    // What the Commander does after a refusal.
    closeDemoProject();
    await nextTick();
    expect([of.tours.step?.id, of.session.project]).toEqual(['intro', project]);
    of.tours.leave();
    of.expectMineBack();
    expect(await openDemoProject({ kind: 'demo', hasFader: true })).not.toBeNull();
    closeDemoProject();
  });

  it('names the key of the Commander only while one steers the stream', async () => {
    const of = setUp();
    const { tours } = of;
    const has = ref(false);
    tours.registerRequirement('commander-stream-key', { isMet: () => has.value, reasonKey: 'why' });
    await start(of);
    goTo(tours, 'start');
    expect(tours.bodyKey).toBe('tour.output.start.body');
    has.value = true;
    expect(tours.bodyKey).toBe('tour.output.start.bodyWithKey');
  });
});
