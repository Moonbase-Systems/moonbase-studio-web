import {
  hasTransform,
  isLivePicture,
  type StudioTourView,
  tourChannel,
  tourElement,
} from '../application/studio-tours';
import type { SceneElement } from '../models/scene-element.domain';
import { useStudioSessionStore } from '../store/studio-session.store';
import { type InspectorPart, revealInspectorPart } from './useInspectorReveal';
import { useTourPreparation } from './useTourPreparation';

/** What the steps about Properties show. Selecting is part of the view: the document stays as it is. */
export function useInspectorTourPreparations(view: () => StudioTourView): void {
  const store = useStudioSessionStore();

  function showElement(fits: (element: SceneElement) => boolean, part: InspectorPart): void {
    const found = tourElement(view(), fits);
    if (!found) {
      return;
    }
    if (store.activeSceneId !== found.sceneId) {
      store.setActiveScene(found.sceneId);
    }
    if (store.selectedLayerIds.length !== 1 || store.selectedLayerId !== found.elementId) {
      store.selectLayer(found.elementId);
    }
    revealInspectorPart(part);
  }

  function showChannel(part: InspectorPart): void {
    if (!tourChannel(view())) {
      const channel = view().project?.audioMixer.channels.find((item) => item.global);
      if (!channel) {
        return;
      }
      store.selectGlobalChannel(channel.id);
    }
    revealInspectorPart(part);
  }

  useTourPreparation('live-source', () => showElement(isLivePicture, { rail: 'source' }));
  useTourPreparation('element-transform', () => showElement(hasTransform, { rail: 'transform' }));
  useTourPreparation('channel-settings', () => showChannel({ rail: 'source' }));
  useTourPreparation('channel-advanced', () => showChannel({ rail: 'source', advanced: true }));
  useTourPreparation('channel-effects', () => showChannel({ rail: 'effects' }));
}
