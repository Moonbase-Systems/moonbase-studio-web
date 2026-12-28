import type { Tour } from '../models/tour.domain';

/** Editor basics: the only tour Studio proposes. The studio layer registers its conditions and requirements. */
export const BASICS_TOUR: Tour = {
  id: 'basics',
  project: 'current',
  steps: [
    { id: 'intro', titleKey: 'tour.basics.intro.title', bodyKey: 'tour.basics.intro.body' },
    {
      id: 'scenes',
      anchor: 'scenes-panel',
      placement: 'right',
      titleKey: 'tour.basics.scenes.title',
      bodyKey: 'tour.basics.scenes.body',
    },
    {
      id: 'add-scene',
      anchor: 'scene-add',
      placement: 'right',
      waitFor: 'scene-added',
      titleKey: 'tour.basics.add-scene.title',
      bodyKey: 'tour.basics.add-scene.body',
    },
    {
      id: 'add-element',
      anchor: 'scene-add-element',
      placement: 'right',
      waitFor: 'element-added',
      titleKey: 'tour.basics.add-element.title',
      bodyKey: 'tour.basics.add-element.body',
    },
    {
      id: 'preview',
      anchor: 'preview',
      titleKey: 'tour.basics.preview.title',
      bodyKey: 'tour.basics.preview.body',
    },
    {
      id: 'elements',
      anchor: 'element-row',
      placement: 'right',
      titleKey: 'tour.basics.elements.title',
      bodyKey: 'tour.basics.elements.body',
    },
    {
      id: 'properties',
      anchor: 'properties-panel',
      placement: 'left',
      titleKey: 'tour.basics.properties.title',
      bodyKey: 'tour.basics.properties.body',
    },
    {
      id: 'to-program',
      anchor: 'scene-to-program',
      placement: 'right',
      waitFor: 'scene-on-program',
      requires: ['bridge', 'bridge-project'],
      titleKey: 'tour.basics.to-program.title',
      bodyKey: 'tour.basics.to-program.body',
    },
    {
      id: 'project',
      anchor: 'project-menu',
      placement: 'bottom',
      titleKey: 'tour.basics.project.title',
      bodyKey: 'tour.basics.project.body',
    },
    {
      id: 'views',
      anchor: 'view-switch',
      placement: 'bottom',
      titleKey: 'tour.basics.views.title',
      bodyKey: 'tour.basics.views.body',
    },
    {
      id: 'help',
      anchor: 'help-menu',
      placement: 'bottom',
      titleKey: 'tour.basics.help.title',
      bodyKey: 'tour.basics.help.body',
    },
  ],
};
