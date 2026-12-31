<script setup lang="ts">
import { AlertDialogCancel, AlertDialogRoot } from 'reka-ui';

import StudioDialog from '../../../../studio/app/components/studio-dialog/StudioDialog.vue';
import { planButtonClass, planCaptionClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderDemo } from '../../composables/useCommanderDemo';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** Starts the core with the program in its other copy. The present one stays there, so the way back is the same. */
defineProps<{ version: string }>();

const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const update = useCommanderUpdateStore();
const editor = useCommanderEditor();
const { onAir } = useCommanderDemo();

const asking = ref(false);
const busy = ref(false);
const refused = ref<string | null>(null);

onScopeDispose(() => busy.value && commander.leaveCode());

/** The device restarts, so unsaved changes of a profile are settled first. */
const ask = () => editor.guard(() => (asking.value = true));

async function goBack() {
  asking.value = false;
  busy.value = true;
  refused.value = null;
  const result = await commander.goBack();
  busy.value = false;
  refused.value = result.ok
    ? null
    : t(result.reason === 'not-found' ? 'commander.goBack.none' : `commander.refusal.${result.reason}`);
}
</script>

<template>
  <div class="gap-x-sm flex flex-wrap items-center">
    <button
      type="button"
      :class="planButtonClass"
      :disabled="busy || onAir || update.running || access.closed"
      data-commander-go-back
      @click="ask"
    >
      {{ t('commander.goBack.start', { version }) }}
    </button>
    <p
      v-if="busy && commander.codeAsked"
      class="text-body-sm text-on-surface"
      role="status"
      data-commander-code-asked
    >
      {{ t('commander.codeAsked') }}
    </p>
    <p
      v-else-if="refused"
      class="text-body-sm text-error"
      role="alert"
    >
      {{ refused }}
    </p>
    <p
      v-else-if="onAir"
      :class="planCaptionClass"
    >
      {{ t('commander.goBack.onAir') }}
    </p>
    <AlertDialogRoot v-model:open="asking">
      <StudioDialog
        :title="t('commander.goBack.question', { version })"
        :description="t('commander.goBack.about')"
      >
        <template #actions>
          <BaseTextButton
            :text="t('commander.goBack.confirm')"
            tone="signal"
            data-commander-go-back-confirm
            @click="goBack"
          />
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('commander.cancel')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>
  </div>
</template>
