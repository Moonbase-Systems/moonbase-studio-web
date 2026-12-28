<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';

import { studioViewAvailability } from '../../application/studio-view-availability';
import type { WorkspaceView } from '../../models/editor.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioBridgeDownloadLink from './StudioBridgeDownloadLink.vue';

/** `controller`: the workspace has a view of the Commander. */
const { controller = false } = defineProps<{ controller?: boolean }>();

const { t } = useI18n();
const titleId = useId();
const bodyId = useId();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();

const availability = computed(() => studioViewAvailability(bridge.state));
const available = computed(() => availability.value === 'available');
const inEditor = computed(() => store.workspaceView === 'editor');
const inStudio = computed(() => store.workspaceView === 'studio');
const inController = computed(() => store.workspaceView === 'controller');
const hasProject = computed(() => Boolean(store.project));
/** Entering is blocked. Leaving the view open (connection lost inside it) is not. */
const entryLocked = computed(() => !available.value && !inStudio.value);
const showLock = computed(() => !available.value);

const lockOpen = ref(false);
const lockBodyKey = computed(() => {
  switch (availability.value) {
    case 'incompatible':
      return 'studio.workspaceView.locked.bodyIncompatible';
    case 'no-director':
      return 'studio.workspaceView.locked.bodyNoDirector';
    default:
      return 'studio.workspaceView.locked.body';
  }
});

watch(available, (isAvailable) => {
  if (isAvailable) {
    lockOpen.value = false;
  }
});

const onOpenChange = (open: boolean) => {
  lockOpen.value = open && entryLocked.value;
};

const choose = (view: WorkspaceView) => {
  if (!hasProject.value || (view === 'studio' && entryLocked.value)) {
    return;
  }
  store.setWorkspaceView(view);
};

const segmentClass =
  'text-label gap-xxx-sm px-x-sm focus-visible:ring-accent relative flex h-control items-center font-mono uppercase outline-none focus-visible:ring-2 focus-visible:ring-inset';
const stateClass = (active: boolean) =>
  active ? 'text-accent' : 'text-on-surface-dim hover:text-accent aria-disabled:hover:text-on-surface-dim';
</script>

<template>
  <div
    role="group"
    :aria-label="t('studio.workspaceView.label')"
    class="h-control flex shrink-0 items-stretch border"
    :class="hasProject ? 'border-line' : 'border-line cursor-not-allowed border-dashed'"
    data-tour="view-switch"
  >
    <button
      type="button"
      :class="[segmentClass, stateClass(inEditor), !hasProject && 'pointer-events-none']"
      :aria-pressed="inEditor"
      :disabled="!hasProject"
      data-view-switch="editor"
      @click="choose('editor')"
    >
      {{ t('studio.workspaceView.editor') }}
      <BaseFrameBrackets
        v-if="inEditor"
        corners="diagonal"
        tone="accent"
      />
    </button>

    <span
      :id="bodyId + '-hint'"
      class="sr-only"
    >
      {{ t(lockBodyKey, { version: bridge.bridgeVersion ?? '' }) }}
    </span>
    <PopoverRoot
      :open="lockOpen"
      @update:open="onOpenChange"
    >
      <PopoverTrigger as-child>
        <button
          type="button"
          :class="[
            segmentClass,
            'border-line border-l',
            stateClass(inStudio),
            entryLocked && 'cursor-not-allowed',
            !hasProject && 'pointer-events-none',
          ]"
          :aria-pressed="inStudio"
          :aria-disabled="entryLocked ? 'true' : undefined"
          :aria-describedby="entryLocked ? bodyId + '-hint' : undefined"
          :disabled="!hasProject"
          :title="showLock && inStudio ? t('studio.workspaceView.locked.title') : undefined"
          data-view-switch="studio"
          @click="choose('studio')"
        >
          <Icon
            v-if="showLock"
            name="material-symbols:lock-outline"
            class="size-md"
            aria-hidden="true"
          />
          {{ t('studio.workspaceView.studio') }}
          <BaseFrameBrackets
            v-if="inStudio"
            corners="diagonal"
            tone="accent"
          />
        </button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          side="bottom"
          align="start"
          :side-offset="4"
          :aria-labelledby="titleId"
          class="border-line bg-surface-container p-md gap-y-x-sm relative z-50 flex w-[36rem] flex-col border outline-none"
        >
          <BaseFrameBrackets
            corners="all"
            tone="accent"
          />
          <span class="text-label text-on-surface-dim font-mono uppercase">
            {{ t('studio.workspaceView.locked.eyebrow') }}
          </span>
          <h2
            :id="titleId"
            class="text-title text-on-surface font-light"
          >
            {{ t('studio.workspaceView.locked.title') }}
          </h2>
          <p
            :id="bodyId"
            class="text-body-sm text-on-surface-dim"
          >
            {{ t(lockBodyKey, { version: bridge.bridgeVersion ?? '' }) }}
          </p>
          <div class="border-line pt-x-sm gap-xxx-sm flex flex-wrap items-center border-t">
            <StudioBridgeDownloadLink variant="download" />
            <BaseTextButton
              :text="t('studio.workspaceView.locked.close')"
              @click="lockOpen = false"
            />
          </div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <button
      v-if="controller"
      type="button"
      :class="[segmentClass, 'border-line border-l', stateClass(inController), !hasProject && 'pointer-events-none']"
      :aria-pressed="inController"
      :disabled="!hasProject"
      data-view-switch="controller"
      @click="choose('controller')"
    >
      {{ t('studio.workspaceView.controller') }}
      <BaseFrameBrackets
        v-if="inController"
        corners="diagonal"
        tone="accent"
      />
    </button>
  </div>
</template>
