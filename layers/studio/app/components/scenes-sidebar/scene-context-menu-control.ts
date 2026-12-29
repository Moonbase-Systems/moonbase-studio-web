import { injectContextMenuRootContext } from 'reka-ui';
import { defineComponent } from 'vue';

/**
 * Opens and closes the menu from code. The library gives the menu no `open` property, only a context
 * inside its root, so this has to be a component there. It draws nothing.
 */
export const SceneContextMenuControl = defineComponent({
  name: 'SceneContextMenuControl',
  setup(_, { expose }) {
    const menu = injectContextMenuRootContext();
    expose({
      /** Opens the menu as a right click at this point of the window would. */
      open(at: { x: number; y: number }) {
        menu.triggerElement.value?.dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }),
        );
      },
      close() {
        menu.onOpenChange(false);
      },
    });
    return () => null;
  },
});

export type SceneContextMenuControlHandle = { open: (at: { x: number; y: number }) => void; close: () => void };
