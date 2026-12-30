import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import type { CommanderTour } from '../models/commander-device.domain';
import { COMMANDER_TOUR_STEPS, createCommanderTour } from './commander-tour';

const scene: CommanderTour = { topic: 'live-scene', step: 5, steps: 8 };

describe('tutorial of the Commander', () => {
  let tours: ReturnType<typeof useTourStore>;
  let tour: ReturnType<typeof createCommanderTour>;
  const stopOnDevice = vi.fn();
  const streaming = ref(false);

  beforeEach(() => {
    setActivePinia(createPinia());
    stopOnDevice.mockClear();
    streaming.value = false;
    tours = useTourStore();
    tour = createCommanderTour({ show: tours.show, stop: tours.stop, label: () => 'Tutorial', stopOnDevice });
    COMMANDER_TOUR_STEPS.forEach(tours.registerExternalStep);
    tours.registerExternalEnd(tour.ended);
    tours.registerBroadcast(() => ({ streaming: streaming.value, recording: false }));
  });

  it('shows the step of the device with its place, and goes with the tutorial', () => {
    tour.follow(scene);
    expect(tours.step?.anchor).toBe('scenes-panel');
    expect(tours.position).toEqual({ n: 5, total: 8 });
    tour.follow({ topic: 'device', step: 6, steps: 8 });
    expect([tours.mode, tours.step]).toEqual(['external', null]);
    tour.follow(null);
    expect(tours.mode).toBe('none');
    expect(stopOnDevice).not.toHaveBeenCalled();
  });

  it('ends the tutorial on the device when it is skipped here, and shows the next one again', () => {
    tour.follow(scene);
    tours.leave();
    expect(stopOnDevice).toHaveBeenCalledTimes(1);
    tour.follow({ ...scene, step: 6 });
    expect(tours.mode).toBe('none');
    tour.follow(null);
    tour.follow(scene);
    expect(tours.mode).toBe('external');
    expect(stopOnDevice).toHaveBeenCalledTimes(1);
  });

  it('ends the tutorial on the device when something is on air', () => {
    streaming.value = true;
    tour.follow(scene);
    expect(tours.mode).toBe('none');
    expect(stopOnDevice).toHaveBeenCalledTimes(1);
  });
});
