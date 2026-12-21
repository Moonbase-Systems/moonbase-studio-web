<script setup lang="ts">
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planButtonClass, planLabelClass } from './studio-plan-classes';
import StudioCameraInspector from './StudioCameraInspector.vue';
import StudioMicrophoneInspector from './StudioMicrophoneInspector.vue';
import StudioPersonInspector from './StudioPersonInspector.vue';
import StudioRoomInspector from './StudioRoomInspector.vue';

const { t } = useI18n();
const store = useStudioSessionStore();

const selection = computed(() => store.studioSelection);

const title = computed(() => {
  const studio = store.studio;
  const current = selection.value;
  if (!current || !studio) {
    return t('studio.plan.kind.room');
  }
  const list: { id: string; name: string }[] =
    current.kind === 'camera' ? studio.cameras : current.kind === 'person' ? studio.people : studio.microphones;
  return list.find((item) => item.id === current.id)?.name ?? '';
});

function remove() {
  const current = selection.value;
  if (!current) {
    return;
  }
  if (current.kind === 'camera') {
    store.removeStudioCamera(current.id);
  } else if (current.kind === 'person') {
    store.removeStudioPerson(current.id);
  } else {
    store.removeStudioMicrophone(current.id);
  }
}
</script>

<template>
  <aside
    class="px-md py-md gap-md flex min-h-0 min-w-0 flex-col overflow-y-auto"
    :aria-label="t('studio.plan.inspector')"
  >
    <header class="gap-tiny flex flex-col">
      <span :class="planLabelClass">{{ t(`studio.plan.kind.${selection?.kind ?? 'room'}`) }}</span>
      <h2 class="text-title text-on-surface truncate font-light">{{ title }}</h2>
    </header>

    <!-- The key makes a new component for each item, so no field keeps a draft of the previous one. -->
    <StudioCameraInspector
      v-if="selection?.kind === 'camera'"
      :key="selection.id"
      :camera-id="selection.id"
    />
    <StudioPersonInspector
      v-else-if="selection?.kind === 'person'"
      :key="selection.id"
      :person-id="selection.id"
    />
    <StudioMicrophoneInspector
      v-else-if="selection?.kind === 'microphone'"
      :key="selection.id"
      :microphone-id="selection.id"
    />
    <StudioRoomInspector v-else />

    <button
      v-if="selection"
      type="button"
      :class="[planButtonClass, 'mt-auto self-start']"
      @click="remove"
    >
      {{ t('studio.plan.remove') }}
    </button>
  </aside>
</template>
