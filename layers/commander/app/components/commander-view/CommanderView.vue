<script setup lang="ts">
import { isEditableTarget } from '../../../../studio/app/composables/useDocumentShortcuts';
import { useShortcutStore } from '../../../../studio/app/store/shortcut.store';
import { useTourStore } from '../../../../tour/app/store/tour.store';
import { provideCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderProfileStore } from '../../store/commander-profile.store';
import { useCommanderRepairStore } from '../../store/commander-repair.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';
import { CommanderRepair, CommanderStart } from '../commander-start';
import { CommanderUpdate } from '../commander-update';
import { CommanderLicences, CommanderVersions } from '../commander-versions';
import CommanderActionList from './CommanderActionList.vue';
import CommanderClosedBar from './CommanderClosedBar.vue';
import CommanderConnect from './CommanderConnect.vue';
import CommanderDemoBar from './CommanderDemoBar.vue';
import CommanderMissingTargets from './CommanderMissingTargets.vue';
import CommanderReplica from './CommanderReplica.vue';
import CommanderScreenEditor from './CommanderScreenEditor.vue';
import CommanderSidePanel from './CommanderSidePanel.vue';
import CommanderToolbar from './CommanderToolbar.vue';
import CommanderUnsaved from './CommanderUnsaved.vue';

const commander = useCommanderStore();
const profiles = useCommanderProfileStore();
const repair = useCommanderRepairStore();
const update = useCommanderUpdateStore();
const shortcuts = useShortcutStore();
const editor = provideCommanderEditor();

/** The keys of undo work on the profile here, and on the project in the other views. */
function onKeyDown(event: KeyboardEvent) {
  if (isEditableTarget(event.target)) {
    return;
  }
  if (shortcuts.matchesKey(event, 'history.undo')) {
    event.preventDefault();
    profiles.undo();
  } else if (shortcuts.matchesKey(event, 'history.redo')) {
    event.preventDefault();
    profiles.redo();
  }
}
onMounted(() => window.addEventListener('keydown', onKeyDown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown));

const tours = useTourStore();
onScopeDispose(tours.registerCondition('commander-control-selected', () => editor.selected.value !== null));
// Also for a control that had its action before: no step waits for what is there already.
onScopeDispose(tours.registerCondition('commander-action-assigned', () => editor.mapping.value !== null));
</script>

<template>
  <div
    class="bg-surface text-on-surface flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    data-commander-view
  >
    <CommanderRepair v-if="repair.open && (commander.isConnected || repair.phase !== 'ready')" />
    <CommanderUpdate v-else-if="update.open" />
    <CommanderConnect v-else-if="!commander.isConnected" />
    <CommanderVersions v-else-if="editor.page.value === 'versions'" />
    <CommanderLicences v-else-if="editor.page.value === 'licences'" />
    <CommanderStart v-else-if="editor.page.value === 'start'" />
    <template v-else>
      <CommanderToolbar />
      <CommanderClosedBar />
      <CommanderDemoBar />
      <div class="grid min-h-0 min-w-0 flex-1 grid-cols-[26rem_minmax(0,1fr)_30rem] overflow-hidden">
        <CommanderActionList class="border-line border-r" />
        <div class="flex min-h-0 min-w-0 flex-col">
          <CommanderScreenEditor v-if="editor.area.value === 'screen'" />
          <CommanderReplica v-else />
          <CommanderMissingTargets />
        </div>
        <CommanderSidePanel class="border-line border-l" />
      </div>
    </template>
    <CommanderUnsaved />
  </div>
</template>
