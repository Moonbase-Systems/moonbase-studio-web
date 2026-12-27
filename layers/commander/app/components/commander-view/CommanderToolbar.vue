<script setup lang="ts">
import { AlertDialogCancel, AlertDialogRoot } from 'reka-ui';

import StudioDialog from '../../../../studio/app/components/studio-dialog/StudioDialog.vue';
import {
  planButtonClass,
  planChoiceClass,
  planLabelClass,
  planSwitchClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioOptionSelect from '../../../../studio/app/components/studio-top-bar/StudioOptionSelect.vue';
import { useBridgeRecording } from '../../../../studio/app/composables/useBridgeRecording';
import { useBridgeStream } from '../../../../studio/app/composables/useBridgeStream';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderProfileStore } from '../../store/commander-profile.store';
import { textActionClass } from './commander-classes';

const { t } = useI18n();
const commander = useCommanderStore();
const profiles = useCommanderProfileStore();
const editor = useCommanderEditor();
const { stream } = useBridgeStream();
const { controls: recording } = useBridgeRecording();

const onAir = computed(() => stream.value.active || recording.value.active);

const choices = computed(() =>
  (commander.device?.profiles ?? []).map(({ id, name }) => ({ value: String(id), label: name })),
);
const activate = (value: string) => {
  const id = Number(value);
  if (id !== commander.device?.activeProfileId) {
    editor.guard(() => profiles.activate(id));
  }
};

const status = computed<{ word: string; tone: string }>(() => {
  const { status: now, dirty } = profiles;
  if (now.kind === 'failed') {
    return { word: t(`commander.refusal.${now.reason}`), tone: 'text-error' };
  }
  if (now.kind === 'saving' && now.progress !== null) {
    const percent = Math.round(now.progress * 100);
    return { word: t('commander.profile.sending', { percent }), tone: 'text-on-surface-dim' };
  }
  if (now.kind === 'saving' || now.kind === 'loading') {
    return { word: t(`commander.profile.${now.kind}`), tone: 'text-on-surface-dim' };
  }
  if (dirty) {
    return onAir.value
      ? { word: t('commander.profile.dirtyOnAir'), tone: 'text-warning' }
      : { word: t('commander.profile.dirty'), tone: 'text-on-surface' };
  }
  return { word: t('commander.profile.saved'), tone: 'text-on-surface-dim' };
});
const selectId = useId();
</script>

<template>
  <header class="border-line gap-x-sm px-md py-x-sm flex flex-wrap items-center border-b">
    <label
      :for="selectId"
      :class="planLabelClass"
    >
      {{ t('commander.profile.title') }}
    </label>
    <div class="flex w-[20rem]">
      <StudioOptionSelect
        :id="selectId"
        :model-value="String(commander.device?.activeProfileId ?? '')"
        :choices="choices"
        @update:model-value="activate"
      />
    </div>
    <div
      class="flex"
      role="group"
      :aria-label="t('commander.area.label')"
    >
      <button
        v-for="area in ['set', 'screen'] as const"
        :key="area"
        type="button"
        :class="planChoiceClass(editor.area.value === area)"
        :aria-pressed="editor.area.value === area"
        :data-commander-area="area"
        @click="editor.area.value = area"
      >
        {{ t(`commander.area.${area}`) }}
      </button>
    </div>
    <button
      type="button"
      :class="planSwitchClass(editor.listening.value)"
      :aria-pressed="editor.listening.value"
      :title="t('commander.listen.title')"
      @click="editor.listening.value = !editor.listening.value"
    >
      {{ t('commander.listen.label') }}
    </button>

    <div class="gap-x-sm ml-auto flex items-center">
      <span
        class="text-body-sm"
        :class="status.tone"
        role="status"
        data-commander-save-state
      >
        {{ status.word }}
      </span>
      <button
        type="button"
        :class="textActionClass"
        :disabled="!profiles.canUndo"
        @click="profiles.undo()"
      >
        {{ t('commander.profile.undo') }}
      </button>
      <button
        type="button"
        :class="textActionClass"
        :disabled="!profiles.canRedo"
        @click="profiles.redo()"
      >
        {{ t('commander.profile.redo') }}
      </button>
      <button
        type="button"
        :class="textActionClass"
        :disabled="!profiles.dirty"
        @click="profiles.discard()"
      >
        {{ t('commander.profile.discard') }}
      </button>
      <button
        type="button"
        :class="[planButtonClass, profiles.dirty && 'border-accent text-accent']"
        :disabled="!profiles.dirty || profiles.status.kind === 'saving'"
        data-commander-save
        @click="profiles.save()"
      >
        {{ t('commander.profile.save') }}
      </button>
    </div>

    <AlertDialogRoot
      :open="editor.waiting.value !== null"
      @update:open="!$event && (editor.waiting.value = null)"
    >
      <StudioDialog
        :title="t('commander.profile.unsavedTitle')"
        :description="t('commander.profile.unsavedMessage')"
      >
        <template #actions>
          <BaseTextButton
            :text="t('commander.profile.save')"
            class="text-accent"
            @click="editor.answer(true)"
          />
          <BaseTextButton
            :text="t('commander.profile.discard')"
            @click="editor.answer(false)"
          />
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('commander.cancel')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>

    <AlertDialogRoot :open="profiles.status.kind === 'conflict'">
      <StudioDialog
        tone="error"
        :title="t('commander.profile.conflictTitle')"
        :description="t('commander.profile.conflictMessage')"
      >
        <template #actions>
          <BaseTextButton
            :text="t('commander.profile.keepDraft')"
            class="text-accent"
            @click="profiles.resolveConflict('draft')"
          />
          <BaseTextButton
            :text="t('commander.profile.keepDevice')"
            @click="profiles.resolveConflict('device')"
          />
        </template>
      </StudioDialog>
    </AlertDialogRoot>
  </header>
</template>
