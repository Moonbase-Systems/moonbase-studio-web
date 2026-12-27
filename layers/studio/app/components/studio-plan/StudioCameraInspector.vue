<script setup lang="ts">
import { cameraSignals } from '../../application/director-bar-view';
import { findPlugin } from '../../application/director-plugins-view';
import {
  cameraSourceChoices,
  cameraTargetSummary,
  normalizeRotationDeg,
  roundMeters,
  scenesUsingCamera,
  STUDIO_LIMITS,
} from '../../application/studio-plan-view';
import { useDirector } from '../../composables/useDirector';
import type { CameraPriority, CameraShot } from '../../models/studio.domain';
import { DEFAULT_STUDIO_ROOM } from '../../models/studio.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planCaptionClass, planGroupClass, planLabelClass, planSegmentClass } from './studio-plan-classes';
import StudioCameraPreview from './StudioCameraPreview.vue';
import StudioPlanNumberField from './StudioPlanNumberField.vue';
import StudioPlanSelectField from './StudioPlanSelectField.vue';
import StudioPlanTextField from './StudioPlanTextField.vue';

const props = defineProps<{ cameraId: string }>();

const { t, locale } = useI18n();
const store = useStudioSessionStore();
const { availability, state, plugins } = useDirector();

/** What the director reports about this camera now. */
const signalText = computed(() => {
  if (availability.value !== 'ready') {
    return '';
  }
  const plugin = findPlugin(plugins.value, store.project?.settings.director?.plugin ?? null);
  return cameraSignals(state.value, plugin, props.cameraId, locale.value)
    .filter((signal) => signal.worded)
    .map((signal) => signal.label)
    .join(' · ');
});

/** Stand-ins: the select needs a non-empty value for "automatic". */
const AUTO = '__auto__';

const camera = computed(() => store.studio?.cameras.find((item) => item.id === props.cameraId) ?? null);
const room = computed(() => store.studio?.room ?? DEFAULT_STUDIO_ROOM);

const SHOTS: CameraShot[] = ['close', 'medium', 'wide'];
const PRIORITIES: CameraPriority[] = [1, 2, 3, 4, 5];

const sourceChoices = computed(() =>
  store.project
    ? cameraSourceChoices(store.project, props.cameraId).map((choice) =>
        choice.missing ? { ...choice, label: t('studio.plan.fields.sourceMissing') } : choice,
      )
    : [],
);

const targetChoices = computed(() => {
  const studio = store.studio;
  const summary = studio && camera.value ? cameraTargetSummary(studio, camera.value) : null;
  const autoNames =
    camera.value?.target.mode === 'auto' && summary && summary.kind !== 'nobody'
      ? summary.kind === 'everyone'
        ? t('studio.plan.target.everyone')
        : summary.names.join(', ')
      : '';
  return [
    {
      value: AUTO,
      label: autoNames ? t('studio.plan.target.autoWith', { names: autoNames }) : t('studio.plan.target.auto'),
    },
    ...(studio?.people ?? []).map((person) => ({ value: person.id, label: person.name })),
  ];
});

const targetValue = computed(() => {
  const target = camera.value?.target;
  const first = target?.personIds[0];
  return target?.mode === 'manual' && first ? first : AUTO;
});

const usedIn = computed(() =>
  store.project && camera.value ? scenesUsingCamera(store.project, camera.value).map((scene) => scene.name) : [],
);

const update = (changes: Parameters<typeof store.updateStudioCamera>[1]) =>
  store.updateStudioCamera(props.cameraId, changes);

function setTarget(value: string) {
  update({ target: value === AUTO ? { mode: 'auto', personIds: [] } : { mode: 'manual', personIds: [value] } });
}

function setX(value: number) {
  update({ position: { x: roundMeters(value), z: camera.value!.position.z } });
}
function setZ(value: number) {
  update({ position: { x: camera.value!.position.x, z: roundMeters(value) } });
}
</script>

<template>
  <template v-if="camera">
    <StudioCameraPreview :source-id="camera.sourceId" />
    <p
      v-if="signalText"
      role="status"
      class="text-body-sm text-on-surface-dim"
    >
      {{ t('studio.plan.cameraSignals', { signals: signalText }) }}
    </p>
    <BaseFrame
      :label="t('studio.plan.sections.sourceAndShot')"
      class="p-md"
    >
      <div class="gap-md flex flex-col">
        <StudioPlanTextField
          :label="t('studio.plan.fields.name')"
          :model-value="camera.name"
          @commit="update({ name: $event })"
        />
        <StudioPlanSelectField
          :label="t('studio.plan.fields.source')"
          :model-value="camera.sourceId"
          :choices="sourceChoices"
          @commit="update({ sourceId: $event })"
        />
        <div :class="planGroupClass">
          <span :class="planLabelClass">{{ t('studio.plan.fields.shot') }}</span>
          <div class="gap-xxx-sm flex">
            <button
              v-for="shot in SHOTS"
              :key="shot"
              type="button"
              :class="planSegmentClass(camera.shot === shot)"
              :aria-pressed="camera.shot === shot"
              @click="update({ shot })"
            >
              {{ t(`studio.plan.shot.${shot}`) }}
            </button>
          </div>
        </div>
        <div :class="planGroupClass">
          <StudioPlanSelectField
            :label="t('studio.plan.fields.target')"
            :model-value="targetValue"
            :choices="targetChoices"
            @commit="setTarget"
          />
          <p :class="planCaptionClass">{{ t('studio.plan.fields.targetHint') }}</p>
        </div>
        <div :class="planGroupClass">
          <div class="flex items-baseline justify-between">
            <span :class="planLabelClass">{{ t('studio.plan.fields.priority') }}</span>
            <span class="text-label text-on-surface font-mono">
              {{ t('studio.plan.fields.priorityValue', { value: camera.priority }) }}
            </span>
          </div>
          <div class="gap-xxx-sm flex">
            <button
              v-for="value in PRIORITIES"
              :key="value"
              type="button"
              class="h-row focus-visible:ring-accent flex flex-1 items-center outline-none focus-visible:ring-2"
              :aria-label="t('studio.plan.fields.prioritySegment', { value })"
              :aria-pressed="value === camera.priority"
              @click="update({ priority: value })"
            >
              <span
                class="h-xxx-sm w-full"
                :class="value <= camera.priority ? 'bg-accent' : 'bg-surface-container-high'"
              />
            </button>
          </div>
          <p :class="planCaptionClass">{{ t('studio.plan.fields.priorityHint') }}</p>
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
          :model-value="camera.position.x"
          suffix="m"
          :min="0"
          :max="room.width"
          @commit="setX"
        />
        <StudioPlanNumberField
          :label="t('studio.plan.fields.z')"
          :model-value="camera.position.z"
          suffix="m"
          :min="0"
          :max="room.depth"
          @commit="setZ"
        />
        <StudioPlanNumberField
          :label="t('studio.plan.fields.height')"
          :model-value="camera.height"
          suffix="m"
          :min="STUDIO_LIMITS.heightMin"
          :max="STUDIO_LIMITS.heightMax"
          @commit="update({ height: roundMeters($event) })"
        />
        <StudioPlanNumberField
          :label="t('studio.plan.fields.rotation')"
          :model-value="camera.rotationDeg"
          suffix="°"
          :step="1"
          :min="0"
          :max="359"
          @commit="update({ rotationDeg: normalizeRotationDeg($event) })"
        />
        <StudioPlanNumberField
          class="col-span-2"
          :label="t('studio.plan.fields.fov')"
          :model-value="camera.fovDeg"
          suffix="°"
          :step="1"
          :min="STUDIO_LIMITS.fovMin"
          :max="STUDIO_LIMITS.fovMax"
          @commit="update({ fovDeg: Math.round($event) })"
        />
      </div>
    </BaseFrame>

    <div :class="planGroupClass">
      <span :class="planLabelClass">{{ t('studio.plan.fields.usedInScenes') }}</span>
      <span class="text-body-sm text-on-surface font-sans">
        {{ usedIn.length > 0 ? usedIn.join(', ') : t('studio.plan.fields.notUsed') }}
      </span>
    </div>
  </template>
</template>
