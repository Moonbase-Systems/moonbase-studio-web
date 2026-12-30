import type { ExternalTourEnd, ExternalTourStep, TourShowResult, TourStep } from '../../../tour/app/models/tour.domain';
import type { CommanderTour, CommanderTourTopic } from '../models/commander-device.domain';

const stepId = (topic: CommanderTourTopic) => `commander/${topic}`;

/** The steps of the device that happen in Studio, with the place where. The others only say where the tutorial runs. */
export const COMMANDER_TOUR_STEPS: readonly TourStep[] = [
  {
    id: stepId('live-scene'),
    anchor: 'scenes-panel',
    prepare: 'editor',
    placement: 'right',
    titleKey: 'commander.tour.scene.title',
    bodyKey: 'commander.tour.scene.body',
  },
  {
    id: stepId('live-mix'),
    anchor: 'mixer',
    prepare: 'editor',
    placement: 'top',
    titleKey: 'commander.tour.mix.title',
    bodyKey: 'commander.tour.mix.body',
  },
  {
    id: stepId('live-output'),
    anchor: 'transport',
    placement: 'bottom',
    titleKey: 'commander.tour.output.title',
    bodyKey: 'commander.tour.output.body',
  },
];

/** Shows in Studio the step the tutorial of the device is on, and tells the device when Studio ends it. */
export const createCommanderTour = (deps: {
  show(step: ExternalTourStep): TourShowResult;
  stop(): void;
  label(): string;
  /** Ends the tutorial on the device. */
  stopOnDevice(): void;
}) => {
  /** Studio ended this tutorial. Its steps that are still on the way do not come back on screen. */
  let ended = false;

  const end = () => {
    ended = true;
    deps.stopOnDevice();
  };

  return {
    /** `null`: no tutorial runs, or no device is connected. */
    follow: (tour: CommanderTour | null) => {
      if (!tour) {
        ended = false;
        deps.stop();
        return;
      }
      if (ended) {
        return;
      }
      const { topic, step, steps } = tour;
      if (!deps.show({ stepId: stepId(topic), index: step, total: steps, label: deps.label() }).ok) {
        end();
      }
    },
    /** Studio took the step off the screen: the person skipped it, or something went on air. */
    ended: (_reason: ExternalTourEnd) => end(),
  };
};
