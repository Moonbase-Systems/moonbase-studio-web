<script setup lang="ts">
import { AlertDialogAction, AlertDialogCancel, AlertDialogRoot, AlertDialogTrigger } from 'reka-ui';

import { PUBLIC_SITE_URL } from '#layers/core/app/constants/public-site';

import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioDialog from '../studio-dialog/StudioDialog.vue';
import ProjectDocumentActions from './ProjectDocumentActions.vue';

const { t } = useI18n();
const store = useStudioSessionStore();

const open = ref(false);
/** Bridge is not wired yet — keep transport actions disabled. */
const bridgeOnline = ref(false);

const transportLabels = computed(() => ({
  group: t('studio.transport.group'),
  status: t('studio.transport.statusIdle'),
  pause: t('studio.transport.pause'),
  resume: t('studio.transport.resume'),
  stop: t('studio.transport.stop'),
  stream: t('studio.transport.stream'),
  record: t('studio.transport.record'),
}));

/** The public site is another app: leaving drops the project held in memory. */
const exitMessage = computed(() =>
  store.isDirty ? t('studio.exitConfirm.messageUnsaved') : t('studio.exitConfirm.message'),
);

async function leaveToPublicSite() {
  await navigateTo(PUBLIC_SITE_URL, { external: true });
}
</script>

<template>
  <header class="border-line bg-surface px-md h-bar gap-xx-lg flex shrink-0 items-center border-b">
    <AlertDialogRoot v-model:open="open">
      <AlertDialogTrigger as-child>
        <button
          type="button"
          class="text-on-surface hover:text-accent focus-visible:ring-accent focus-visible:ring-offset-surface outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          <BrandLogo :label="t('nav.logo')" />
        </button>
      </AlertDialogTrigger>

      <StudioDialog
        :title="t('studio.exitConfirm.title')"
        :description="exitMessage"
      >
        <template #actions>
          <AlertDialogAction as-child>
            <BaseTextButton
              :text="t('studio.exitConfirm.yes')"
              class="text-accent"
              @click="leaveToPublicSite"
            />
          </AlertDialogAction>
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('studio.exitConfirm.no')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>

    <ProjectDocumentActions>
      <template #trailing>
        <BaseTransportControl
          state="idle"
          time="00:00:00"
          :stream-disabled="!bridgeOnline"
          :labels="transportLabels"
        />
        <span
          class="bg-line h-xx-lg w-px shrink-0"
          aria-hidden="true"
        />
        <div class="gap-md flex shrink-0 items-center">
          <BaseStatusBadge
            :state="bridgeOnline ? 'ok' : 'offline'"
            :label="t('studio.transport.bridge')"
          />
          <BaseStatusBadge
            state="offline"
            :label="t('studio.transport.controller')"
          />
        </div>
        <span
          class="bg-line h-xx-lg w-px shrink-0"
          aria-hidden="true"
        />
      </template>
    </ProjectDocumentActions>
  </header>
</template>
