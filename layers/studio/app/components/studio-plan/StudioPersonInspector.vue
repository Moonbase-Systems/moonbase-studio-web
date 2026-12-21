<script setup lang="ts">
import {
  camerasSeeingPerson,
  normalizeRotationDeg,
  personMicrophone,
  roundMeters,
} from '../../application/studio-plan-view';
import { DEFAULT_STUDIO_ROOM } from '../../models/studio.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planCaptionClass, planGroupClass, planLabelClass } from './studio-plan-classes';
import StudioPlanNumberField from './StudioPlanNumberField.vue';
import StudioPlanTextField from './StudioPlanTextField.vue';

const props = defineProps<{ personId: string }>();

const { t } = useI18n();
const store = useStudioSessionStore();

const person = computed(() => store.studio?.people.find((item) => item.id === props.personId) ?? null);
const room = computed(() => store.studio?.room ?? DEFAULT_STUDIO_ROOM);
const microphone = computed(() => (store.studio ? personMicrophone(store.studio, props.personId) : null));
const seenBy = computed(() =>
  store.studio
    ? camerasSeeingPerson(store.studio, props.personId).map((camera) =>
        t('studio.plan.fields.seenByItem', { camera: camera.name, shot: t(`studio.plan.shot.${camera.shot}`) }),
      )
    : [],
);

const update = (changes: Parameters<typeof store.updateStudioPerson>[1]) =>
  store.updateStudioPerson(props.personId, changes);
</script>

<template>
  <template v-if="person">
    <BaseFrame class="p-md">
      <div class="gap-md flex flex-col">
        <StudioPlanTextField
          :label="t('studio.plan.fields.name')"
          :model-value="person.name"
          @commit="update({ name: $event })"
        />
        <div :class="planGroupClass">
          <span :class="planLabelClass">{{ t('studio.plan.fields.microphone') }}</span>
          <span class="text-body-sm text-on-surface font-sans">
            {{ microphone?.name ?? t('studio.plan.fields.noMicrophone') }}
          </span>
          <p :class="planCaptionClass">{{ t('studio.plan.fields.microphoneHint') }}</p>
        </div>
      </div>
    </BaseFrame>

    <BaseFrame
      :label="t('studio.plan.sections.position')"
      class="p-md"
    >
      <div class="gap-md grid grid-cols-3">
        <StudioPlanNumberField
          :label="t('studio.plan.fields.x')"
          :model-value="person.position.x"
          suffix="m"
          :min="0"
          :max="room.width"
          @commit="update({ position: { x: roundMeters($event), z: person.position.z } })"
        />
        <StudioPlanNumberField
          :label="t('studio.plan.fields.z')"
          :model-value="person.position.z"
          suffix="m"
          :min="0"
          :max="room.depth"
          @commit="update({ position: { x: person.position.x, z: roundMeters($event) } })"
        />
        <StudioPlanNumberField
          :label="t('studio.plan.fields.rotation')"
          :model-value="person.rotationDeg"
          suffix="°"
          :step="1"
          :min="0"
          :max="359"
          @commit="update({ rotationDeg: normalizeRotationDeg($event) })"
        />
      </div>
    </BaseFrame>

    <div :class="planGroupClass">
      <span :class="planLabelClass">{{ t('studio.plan.fields.seenBy') }}</span>
      <span class="text-body-sm text-on-surface font-sans">
        {{ seenBy.length > 0 ? seenBy.join(', ') : t('studio.plan.fields.noCamera') }}
      </span>
    </div>
  </template>
</template>
