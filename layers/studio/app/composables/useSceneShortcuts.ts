import { deckSceneForKey, deckSceneOrder } from '../application/director-deck-view';
import { sceneShortcutHit } from '../application/shortcut-bindings';
import { useShortcutStore } from '../store/shortcut.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useDirector } from './useDirector';
import { isDialogTarget, isEditableTarget, isTypeaheadTarget } from './useDocumentShortcuts';

/** The scene keys of the Studio view: a press does what a click on the rocket or the satellite does. */
export function useSceneShortcuts() {
  const store = useStudioSessionStore();
  const shortcuts = useShortcutStore();
  const director = useDirector();

  function onKeyDown(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.repeat ||
      store.gestureActive ||
      isEditableTarget(event.target) ||
      isDialogTarget(event.target) ||
      isTypeaheadTarget(event.target)
    ) {
      return;
    }
    const project = store.project;
    const hit = project ? sceneShortcutHit(shortcuts.bindings, event) : null;
    if (!project || !hit) {
      return;
    }
    const sceneId = deckSceneForKey(deckSceneOrder(project), hit);
    // A number without a scene: the key goes on.
    if (!sceneId) {
      return;
    }
    event.preventDefault();
    void director.pickScene(sceneId);
  }

  onMounted(() => window.addEventListener('keydown', onKeyDown));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown));
}
