<script setup lang="ts">
import {
  cameraTargetSummary,
  newCameraDraft,
  newMicrophoneDraft,
  newPersonDraft,
  personMicrophone,
} from '../../application/studio-plan-view';
import type { StudioItemRef } from '../../models/editor.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planButtonClass, planGroupClass, planLabelClass, planRowClass } from './studio-plan-classes';
import StudioPlanSceneList from './StudioPlanSceneList.vue';

const { t } = useI18n();
const store = useStudioSessionStore();

const studio = computed(() => store.studio);
const cameras = computed(() => studio.value?.cameras ?? []);
const people = computed(() => studio.value?.people ?? []);
const microphones = computed(() => studio.value?.microphones ?? []);

const isSelected = (kind: StudioItemRef['kind'], id: string) =>
  store.studioSelection?.kind === kind && store.studioSelection.id === id;

const select = (ref: StudioItemRef) => store.selectStudioItem(ref);

const cameraDraft = computed(() =>
  store.project
    ? newCameraDraft(studio.value, store.project, t('studio.plan.defaultName.camera', { n: cameras.value.length + 1 }))
    : null,
);
const microphoneDraft = computed(() =>
  store.project
    ? newMicrophoneDraft(
        studio.value,
        store.project,
        t('studio.plan.defaultName.microphone', { n: microphones.value.length + 1 }),
      )
    : null,
);

/** Adds the item, then opens it. The selection is not a history step, so undo removes only the item. */
function addCamera() {
  if (cameraDraft.value && store.addStudioCamera(cameraDraft.value).ok) {
    const added = store.studio?.cameras.at(-1);
    if (added) {
      store.selectStudioItem({ kind: 'camera', id: added.id });
    }
  }
}

function addPerson() {
  const draft = newPersonDraft(studio.value, t('studio.plan.defaultName.person', { n: people.value.length + 1 }));
  if (store.addStudioPerson(draft).ok) {
    const added = store.studio?.people.at(-1);
    if (added) {
      store.selectStudioItem({ kind: 'person', id: added.id });
    }
  }
}

function addMicrophone() {
  if (microphoneDraft.value && store.addStudioMicrophone(microphoneDraft.value).ok) {
    const added = store.studio?.microphones.at(-1);
    if (added) {
      store.selectStudioItem({ kind: 'microphone', id: added.id });
    }
  }
}

const sourceExists = (sourceId: string) => store.project?.sources.some((source) => source.id === sourceId) ?? false;

function cameraNote(camera: NonNullable<typeof studio.value>['cameras'][number]) {
  const summary = cameraTargetSummary(studio.value!, camera);
  const names =
    summary.kind === 'everyone'
      ? t('studio.plan.target.everyone')
      : summary.kind === 'nobody'
        ? t('studio.plan.target.nobody')
        : summary.names.join(', ');
  return `${t(`studio.plan.shot.${camera.shot}`)} · ${names}`;
}
</script>

<template>
  <aside
    class="px-md py-md gap-md flex min-h-0 min-w-0 flex-col overflow-y-auto"
    :aria-label="t('studio.plan.title')"
  >
    <h2 class="text-title text-on-surface font-light">{{ t('studio.plan.title') }}</h2>

    <section :class="planGroupClass">
      <h3 :class="planLabelClass">{{ t('studio.plan.groups.cameras') }}</h3>
      <button
        v-for="camera in cameras"
        :key="camera.id"
        type="button"
        :class="planRowClass(isSelected('camera', camera.id))"
        :aria-pressed="isSelected('camera', camera.id)"
        @click="select({ kind: 'camera', id: camera.id })"
      >
        <span class="max-w-[60%] shrink-0 truncate">{{ camera.name }}</span>
        <span
          v-if="!sourceExists(camera.sourceId)"
          class="text-warning text-label shrink-0 font-mono uppercase"
        >
          {{ t('studio.plan.fields.sourceMissing') }}
        </span>
        <span
          v-else
          class="text-on-surface-dim text-label min-w-0 truncate font-mono uppercase"
          :title="cameraNote(camera)"
        >
          {{ cameraNote(camera) }}
        </span>
      </button>
    </section>

    <section :class="planGroupClass">
      <h3 :class="planLabelClass">{{ t('studio.plan.groups.people') }}</h3>
      <button
        v-for="person in people"
        :key="person.id"
        type="button"
        :class="planRowClass(isSelected('person', person.id))"
        :aria-pressed="isSelected('person', person.id)"
        @click="select({ kind: 'person', id: person.id })"
      >
        <span class="truncate">{{ person.name }}</span>
        <span class="text-on-surface-dim text-label shrink-0 truncate font-mono uppercase">
          {{ personMicrophone(studio!, person.id)?.name }}
        </span>
      </button>
    </section>

    <section :class="planGroupClass">
      <h3 :class="planLabelClass">{{ t('studio.plan.groups.microphones') }}</h3>
      <button
        v-for="microphone in microphones"
        :key="microphone.id"
        type="button"
        :class="planRowClass(isSelected('microphone', microphone.id))"
        :aria-pressed="isSelected('microphone', microphone.id)"
        @click="select({ kind: 'microphone', id: microphone.id })"
      >
        <span class="truncate">{{ microphone.name }}</span>
        <span class="text-on-surface-dim text-label shrink-0 truncate font-mono uppercase">
          {{ people.find((person) => person.id === microphone.personId)?.name }}
        </span>
      </button>
    </section>

    <div class="gap-xxx-sm flex flex-wrap">
      <button
        type="button"
        :class="planButtonClass"
        :disabled="!cameraDraft"
        :title="cameraDraft ? undefined : t('studio.plan.add.needsSource')"
        @click="addCamera"
      >
        {{ t('studio.plan.add.camera') }}
      </button>
      <button
        type="button"
        :class="planButtonClass"
        @click="addPerson"
      >
        {{ t('studio.plan.add.person') }}
      </button>
      <button
        type="button"
        :class="planButtonClass"
        :disabled="!microphoneDraft"
        :title="microphoneDraft ? undefined : t('studio.plan.add.needsChannel')"
        @click="addMicrophone"
      >
        {{ t('studio.plan.add.microphone') }}
      </button>
    </div>
    <p
      v-if="!cameraDraft"
      class="text-body-x-sm text-on-surface-dim"
    >
      {{ t('studio.plan.add.needsSource') }}
    </p>
    <p
      v-if="!microphoneDraft"
      class="text-body-x-sm text-on-surface-dim"
    >
      {{ t('studio.plan.add.needsChannel') }}
    </p>

    <StudioPlanSceneList class="border-line pt-md border-t" />
  </aside>
</template>
