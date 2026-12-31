<script setup lang="ts">
import { planButtonClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderAccessStore } from '../../store/commander-access.store';

/** The device takes no changes now. The way out is on the start page. */
const { t } = useI18n();
const access = useCommanderAccessStore();
const editor = useCommanderEditor();
</script>

<template>
  <div
    v-if="access.closed"
    class="border-line gap-x-sm px-x-lg py-xxx-sm flex items-center justify-between border-b"
    data-commander-closed
  >
    <p
      class="text-body-sm text-warning"
      role="status"
    >
      {{ t(access.shopMode ? 'commander.access.closedShop' : 'commander.access.closedLock') }}
    </p>
    <button
      type="button"
      :class="planButtonClass"
      class="shrink-0"
      @click="editor.page.value = 'start'"
    >
      {{ t('commander.access.show') }}
    </button>
  </div>
</template>
