import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { effectScope } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { BASICS_TOUR } from '../tours/basics.tour';
import { useTourProposal } from './useTourProposal';

describe('useTourProposal', () => {
  let scope: ReturnType<typeof effectScope>;
  beforeEach(() => {
    setActivePinia(createPinia());
    scope = effectScope();
  });
  afterEach(() => scope.stop());

  it('is away while a demo has its project open, and back with the project of the user', () => {
    const session = useStudioSessionStore();
    useTourStore().registerTour(BASICS_TOUR);
    const proposal = scope.run(() => useTourProposal())!;
    expect(proposal.value).toBeNull();
    session.initialize();
    session.createProject({ name: 'Mine' });
    expect(proposal.value).toBe('tour');
    expect(session.lendProject({ ...session.project!, id: 'lent' })).toBe(true);
    expect(proposal.value).toBeNull();
    session.returnProject();
    expect(proposal.value).toBe('tour');
  });
});
