import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useStudioSessionStore } from '../store/studio-session.store';
import { type DemoProjectHolder, useDemoProject } from './useDemoProject';

const PAIRS: [DemoProjectHolder, DemoProjectHolder][] = [
  ['tour', 'commander'],
  ['commander', 'tour'],
];

describe('useDemoProject', () => {
  const fetchFile = vi.fn();
  let demo: ReturnType<typeof useDemoProject>;
  let session: ReturnType<typeof useStudioSessionStore>;
  const open = (holder?: DemoProjectHolder) => demo.openDemoProject({ kind: 'demo', hasFader: true, holder });

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setActivePinia(createPinia());
    fetchFile.mockReset().mockImplementation(async () => new Response(new Blob(['film'])));
    vi.stubGlobal('fetch', fetchFile);
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }));
    session = useStudioSessionStore();
    session.initialize();
    session.createProject({ name: 'Mine' });
    demo = useDemoProject();
  });
  afterEach(() => {
    demo.closeDemoProject('tour');
    demo.closeDemoProject('commander');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(PAIRS)('stays with %s when %s wants it too', async (first, second) => {
    const opened = await open(first);
    expect(await open(second)).toBeNull();
    demo.closeDemoProject(second);
    expect([demo.demoHolder.value, session.lent, session.project?.id]).toEqual([first, true, opened?.project.id]);
    demo.closeDemoProject(first);
    expect([demo.demoHolder.value, session.lent, session.project?.name]).toEqual([null, false, 'Mine']);
    expect(await open(second)).not.toBeNull();
  });

  it.each(PAIRS)('lets %s finish opening when %s is refused meanwhile', async (first, second) => {
    const opening = open(first);
    expect(await open(second)).toBeNull();
    demo.closeDemoProject(second);
    expect(await opening).not.toBeNull();
    expect([demo.demoHolder.value, session.lent]).toEqual([first, true]);
  });

  it('is the Commander without a name, and the same holder may replace its own', async () => {
    const first = await open();
    expect(demo.demoHolder.value).toBe('commander');
    const second = await open('commander');
    expect(second?.project.id).not.toBe(first?.project.id);
    expect(session.project?.id).toBe(second?.project.id);
    demo.closeDemoProject();
    expect(session.lent).toBe(false);
  });

  it('is free again when it did not open, or was closed while opening', async () => {
    fetchFile.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await open('tour')).toBeNull();
    expect(demo.demoHolder.value).toBeNull();
    session.documentWork = 1;
    expect(await open('tour')).toBeNull();
    expect(demo.demoHolder.value).toBeNull();
    session.documentWork = 0;
    const opening = open('tour');
    demo.closeDemoProject('tour');
    expect(await opening).toBeNull();
    expect([demo.demoHolder.value, session.lent]).toEqual([null, false]);
  });
});
