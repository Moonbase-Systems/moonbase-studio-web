<script setup lang="ts">
import { type DirectorSceneRow, directorSceneRows } from '../../application/studio-plan-view';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import { planLabelClass } from './studio-plan-classes';

const { t } = useI18n();
const store = useStudioSessionStore();

const rows = computed(() => (store.project ? directorSceneRows(store.project) : []));

/** A refused change puts the box back to what the project says. */
function onToggle(row: DirectorSceneRow, event: Event) {
  const box = event.target as HTMLInputElement;
  if (!store.setSceneDirectorEnabled(row.sceneId, box.checked).ok) {
    box.checked = row.enabled;
  }
}

function peopleNote(row: DirectorSceneRow) {
  if (!row.hasCameras) {
    return t('studio.plan.scenes.none');
  }
  if (row.people.kind === 'everyone') {
    return t('studio.plan.scenes.everyone');
  }
  return row.people.names.join(', ');
}
</script>

<template>
  <section class="gap-xxx-sm flex flex-col">
    <h3 :class="planLabelClass">{{ t('studio.plan.groups.scenes') }}</h3>
    <label
      v-for="row in rows"
      :key="row.sceneId"
      class="h-row gap-xxx-sm px-xxx-sm flex min-w-0 items-center"
      :class="row.hasCameras ? 'cursor-pointer' : 'cursor-not-allowed'"
    >
      <input
        type="checkbox"
        :class="[
          'border-line bg-surface checked:border-accent checked:bg-accent size-md shrink-0 cursor-pointer appearance-none border',
          'disabled:checked:bg-on-surface-dim disabled:cursor-not-allowed disabled:border-dashed disabled:checked:border-solid',
          inspectorFocusRingClass,
        ]"
        :checked="row.enabled"
        :disabled="!row.hasCameras"
        :aria-label="t('studio.plan.scenes.toggle', { name: row.name })"
        @change="onToggle(row, $event)"
      />
      <span
        class="text-body-sm min-w-0 flex-1 truncate font-sans"
        :class="row.hasCameras ? 'text-on-surface' : 'text-on-surface-dim'"
      >
        {{ row.name }}
      </span>
      <span class="text-label text-on-surface-dim shrink-0 truncate font-mono uppercase">
        {{ peopleNote(row) }}
      </span>
    </label>
    <p class="text-body-x-sm text-on-surface-dim">{{ t('studio.plan.scenes.hint') }}</p>
  </section>
</template>
