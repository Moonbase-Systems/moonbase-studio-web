import { ariaKeyShortcut, keyBindingParts, sceneActionId } from '../../application/shortcut-bindings';
import { useShortcutStore } from '../../store/shortcut.store';

/** The keys shown at a rocket or a satellite, from the current bindings. `n` is its number on the desk. */
export function useSceneShortcutLabels() {
  const shortcuts = useShortcutStore();

  const bindingOf = (orbit: boolean, n: number | null) => {
    const actionId = n === null ? null : sceneActionId(orbit, n);
    return actionId ? shortcuts.bindingOf(actionId) : null;
  };

  return {
    label: (orbit: boolean, n: number | null): string | null => {
      const binding = bindingOf(orbit, n);
      return binding ? keyBindingParts(binding).join(' ') : null;
    },
    aria: (orbit: boolean, n: number | null): string | undefined => {
      const binding = bindingOf(orbit, n);
      return binding ? ariaKeyShortcut(binding) : undefined;
    },
  };
}
