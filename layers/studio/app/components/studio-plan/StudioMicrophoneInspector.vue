<script setup lang="ts">
import { channelChoices, roundMeters } from '../../application/studio-plan-view';
import { DEFAULT_STUDIO_ROOM } from '../../models/studio.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioPlanNumberField from './StudioPlanNumberField.vue';
import StudioPlanSelectField from './StudioPlanSelectField.vue';
import StudioPlanTextField from './StudioPlanTextField.vue';

const props = defineProps<{ microphoneId: string }>();

const { t } = useI18n();
const store = useStudioSessionStore();

/** Stand-in: the select needs a non-empty value for "nobody". */
const NONE = '__none__';

const microphone = computed(() => store.studio?.microphones.find((item) => item.id === props.microphoneId) ?? null);
const room = computed(() => store.studio?.room ?? DEFAULT_STUDIO_ROOM);

const channels = computed(() =>
  store.project && microphone.value
    ? channelChoices(store.project, microphone.value.channelId).map((choice) =>
        choice.missing ? { ...choice, label: t('studio.plan.fields.channelMissing') } : choice,
      )
    : [],
);
const personChoices = computed(() => [
  { value: NONE, label: t('studio.plan.fields.noPerson') },
  ...(store.studio?.people ?? []).map((person) => ({ value: person.id, label: person.name })),
]);

const update = (changes: Parameters<typeof store.updateStudioMicrophone>[1]) =>
  store.updateStudioMicrophone(props.microphoneId, changes);
</script>

<template>
  <template v-if="microphone">
    <BaseFrame class="p-md">
      <div class="gap-md flex flex-col">
        <StudioPlanTextField
          :label="t('studio.plan.fields.name')"
          :model-value="microphone.name"
          @commit="update({ name: $event })"
        />
        <StudioPlanSelectField
          :label="t('studio.plan.fields.channel')"
          :model-value="microphone.channelId"
          :choices="channels"
          @commit="update({ channelId: $event })"
        />
        <StudioPlanSelectField
          :label="t('studio.plan.fields.person')"
          :model-value="microphone.personId ?? NONE"
          :choices="personChoices"
          @commit="update({ personId: $event === NONE ? null : $event })"
        />
      </div>
    </BaseFrame>

    <BaseFrame
      :label="t('studio.plan.sections.position')"
      class="p-md"
    >
      <div class="gap-md grid grid-cols-2">
        <StudioPlanNumberField
          :label="t('studio.plan.fields.x')"
          :model-value="microphone.position.x"
          suffix="m"
          :min="0"
          :max="room.width"
          @commit="update({ position: { x: roundMeters($event), z: microphone.position.z } })"
        />
        <StudioPlanNumberField
          :label="t('studio.plan.fields.z')"
          :model-value="microphone.position.z"
          suffix="m"
          :min="0"
          :max="room.depth"
          @commit="update({ position: { x: microphone.position.x, z: roundMeters($event) } })"
        />
      </div>
    </BaseFrame>
  </template>
</template>
