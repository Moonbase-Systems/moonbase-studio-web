import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTourStore } from '../../../tour/app/store/tour.store';
import { useDialogCover } from './useDialogCover';

describe('useDialogCover', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    setActivePinia(createPinia());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('dims the page, except during a tour of Studio', () => {
    const tours = useTourStore();
    const cover = useDialogCover();
    tours.registerTour({
      id: 'trial',
      nameKey: 'name',
      project: 'current',
      steps: [{ id: 'intro', titleKey: 'title', bodyKey: 'body' }],
    });
    expect(cover.value).toBe('bg-surface/70');

    expect(tours.start('trial')).toEqual({ ok: true });
    expect(cover.value).toBeNull();

    tours.leave();
    expect(cover.value).toBe('bg-surface/70');
  });

  it('adds nothing during a tour another device leads', () => {
    const tours = useTourStore();
    const cover = useDialogCover();

    expect(tours.show({ stepId: 'live-scene', index: 1, total: 9, label: 'Controller · step 1 of 9' })).toEqual({
      ok: true,
    });
    expect(cover.value).toBeNull();

    tours.stop();
    expect(cover.value).toBe('bg-surface/70');
  });
});
