import type { Tour, TourStep } from '../../../tour/app/models/tour.domain';
import { COMMANDER_TOUR_STEPS } from '../application/commander-tour';

/** The place of the step as in the tutorial of the device. The texts are of this tour: it also runs on the virtual set. */
const sharedStep = (id: string): TourStep => {
  const shared = COMMANDER_TOUR_STEPS.find((step) => step.id === id);
  if (!shared) {
    throw new Error(`The tutorial of the Commander has no step "${id}"`);
  }
  return shared;
};

/**
 * Working with the Commander, on the demo project and on a profile of its own (`useCommanderStudioTour`).
 * A tour left after the second step comes back to it: the set has to be connected again, and the profile is gone.
 */
export const COMMANDER_TOUR: Tour = {
  id: 'commander',
  nameKey: 'tour.names.commander',
  project: 'demo',
  steps: [
    {
      id: 'view',
      anchor: 'view-switch',
      placement: 'bottom',
      waitFor: 'controller-open',
      titleKey: 'tour.commander.view.title',
      bodyKey: 'tour.commander.view.body',
    },
    {
      id: 'connect',
      anchor: 'commander-connect',
      placement: 'right',
      prepare: 'controller',
      waitFor: 'commander-connected',
      titleKey: 'tour.commander.connect.title',
      bodyKey: 'tour.commander.connect.body',
    },
    {
      id: 'set',
      anchor: 'commander-replica',
      placement: 'bottom',
      prepare: 'controller',
      resumeAt: 'connect',
      titleKey: 'tour.commander.set.title',
      bodyKey: 'tour.commander.set.body',
    },
    {
      id: 'control',
      anchor: 'commander-control',
      placement: 'bottom',
      prepare: 'controller',
      waitFor: 'commander-control-selected',
      requires: ['commander-tour-profile'],
      resumeAt: 'connect',
      titleKey: 'tour.commander.control.title',
      bodyKey: 'tour.commander.control.body',
    },
    {
      id: 'action',
      anchor: 'commander-actions',
      placement: 'right',
      prepare: 'controller',
      waitFor: 'commander-action-assigned',
      requires: ['commander-tour-profile'],
      resumeAt: 'connect',
      titleKey: 'tour.commander.action.title',
      bodyKey: 'tour.commander.action.body',
    },
    {
      id: 'details',
      anchor: 'commander-side-panel',
      placement: 'left',
      prepare: 'controller',
      requires: ['commander-tour-profile'],
      resumeAt: 'connect',
      titleKey: 'tour.commander.details.title',
      bodyKey: 'tour.commander.details.body',
    },
    {
      id: 'save',
      anchor: 'commander-toolbar',
      placement: 'bottom',
      prepare: 'controller',
      waitFor: 'commander-profile-saved',
      requires: ['commander-tour-profile'],
      resumeAt: 'connect',
      titleKey: 'tour.commander.save.title',
      bodyKey: 'tour.commander.save.body',
    },
    {
      ...sharedStep('commander/live-scene'),
      id: 'scene',
      widget: 'commander-hand',
      waitFor: 'commander-scene-switched',
      requires: ['commander-tour-profile'],
      resumeAt: 'connect',
      titleKey: 'tour.commander.scene.title',
      bodyKey: 'tour.commander.scene.body',
    },
    {
      ...sharedStep('commander/live-mix'),
      id: 'mix',
      widget: 'commander-hand',
      waitFor: 'commander-level-changed',
      requires: ['commander-tour-profile', 'commander-faders'],
      resumeAt: 'connect',
      titleKey: 'tour.commander.mix.title',
      bodyKey: 'tour.commander.mix.body',
    },
    {
      id: 'encoders',
      anchor: 'mixer',
      placement: 'top',
      prepare: 'editor',
      widget: 'commander-hand',
      waitFor: 'commander-parameter-changed',
      requires: ['commander-tour-profile', 'commander-encoders'],
      resumeAt: 'connect',
      titleKey: 'tour.commander.encoders.title',
      bodyKey: 'tour.commander.encoders.body',
    },
    {
      id: 'profiles',
      anchor: 'commander-toolbar',
      placement: 'bottom',
      prepare: 'controller',
      resumeAt: 'connect',
      titleKey: 'tour.commander.profiles.title',
      bodyKey: 'tour.commander.profiles.body',
    },
    {
      id: 'finish',
      anchor: 'help-menu',
      placement: 'bottom',
      resumeAt: 'connect',
      titleKey: 'tour.commander.finish.title',
      bodyKey: 'tour.commander.finish.body',
    },
  ],
};
