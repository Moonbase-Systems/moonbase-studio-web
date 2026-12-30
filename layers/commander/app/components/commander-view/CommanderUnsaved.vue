<script setup lang="ts">
import { AlertDialogCancel, AlertDialogRoot } from 'reka-ui';

import StudioDialog from '../../../../studio/app/components/studio-dialog/StudioDialog.vue';
import { useCommanderEditor } from '../../composables/useCommanderEditor';

/** The question about unsaved changes of the profile. Every page of the view can ask it. */
const { t } = useI18n();
const editor = useCommanderEditor();
</script>

<template>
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
</template>
