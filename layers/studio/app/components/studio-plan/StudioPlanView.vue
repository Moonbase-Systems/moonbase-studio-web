<script setup lang="ts">
import { isDialogTarget, isEditableTarget } from '../../composables/useDocumentShortcuts';
import { useSceneShortcuts } from '../../composables/useSceneShortcuts';
import { useShortcutStore } from '../../store/shortcut.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioPlanSidebar from './StudioPlanSidebar.vue';
import StudioPlanSidePanel from './StudioPlanSidePanel.vue';
import StudioPlanStage from './StudioPlanStage.vue';

const store = useStudioSessionStore();
const shortcuts = useShortcutStore();

useSceneShortcuts();

/** Delete removes the selected plan item. The canvas takes no focus, so the listener sits on the window. */
function onKeyDown(event: KeyboardEvent) {
  // A drag in progress owns the selected item.
  if (store.gestureActive || event.repeat || isEditableTarget(event.target) || isDialogTarget(event.target)) {
    return;
  }
  if (!shortcuts.matchesKey(event, 'layer.delete')) {
    return;
  }
  const selection = store.studioSelection;
  if (!selection) {
    return;
  }
  event.preventDefault();
  if (selection.kind === 'camera') {
    store.removeStudioCamera(selection.id);
  } else if (selection.kind === 'person') {
    store.removeStudioPerson(selection.id);
  } else {
    store.removeStudioMicrophone(selection.id);
  }
}

onMounted(() => window.addEventListener('keydown', onKeyDown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown));
</script>

<template>
  <div
    v-if="store.project"
    class="bg-surface text-on-surface grid min-h-0 min-w-0 grid-cols-[32rem_minmax(0,1fr)_38rem] overflow-hidden"
    data-studio-plan
  >
    <StudioPlanSidebar class="border-line border-r" />
    <StudioPlanStage />
    <StudioPlanSidePanel class="border-line border-l" />
  </div>
</template>
