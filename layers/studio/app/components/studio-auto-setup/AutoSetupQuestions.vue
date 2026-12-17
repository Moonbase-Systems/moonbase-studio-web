<script setup lang="ts">
import { parseUploadMbps } from '../../application/auto-setup';
import type { StreamPriority } from '../../application/stream-recommendation';
import { STREAM_SERVICES, type StreamService } from '../../models/stream-output.domain';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import type { StudioOptionSelectChoice } from '../studio-top-bar/studio-option-catalog';
import { optionBoxClass, optionLabelClass } from '../studio-top-bar/studio-option-classes';
import StudioOptionSelect from '../studio-top-bar/StudioOptionSelect.vue';

defineProps<{
  /** Bridge is not connected: the result will be an estimate. */
  withoutBridge: boolean;
}>();

const service = defineModel<StreamService>('service', { required: true });
const priority = defineModel<StreamPriority>('priority', { required: true });
const uploadText = defineModel<string>('uploadText', { required: true });
const uploadUnknown = defineModel<boolean>('uploadUnknown', { required: true });

const emit = defineEmits<{ submit: [] }>();

const { t } = useI18n();
const ids = { service: useId(), priority: useId(), upload: useId(), unknown: useId(), hint: useId() };

const serviceChoices = computed<StudioOptionSelectChoice[]>(() =>
  STREAM_SERVICES.map((value) => ({ value, label: t(`studio.options.values.${value}`) })),
);
const priorityChoices = computed<StudioOptionSelectChoice[]>(() => [
  { value: 'motion', label: t('studio.autoSetup.motion') },
  { value: 'detail', label: t('studio.autoSetup.detail') },
]);

const uploadInvalid = computed(
  () => !uploadUnknown.value && uploadText.value.trim() !== '' && parseUploadMbps(uploadText.value) === null,
);

function setService(value: string): void {
  const next = STREAM_SERVICES.find((known) => known === value);
  if (next) {
    service.value = next;
  }
}

function setPriority(value: string): void {
  if (value === 'motion' || value === 'detail') {
    priority.value = value;
  }
}

const rowClass = 'flex min-w-0 flex-col gap-tiny sm:flex-row sm:items-center sm:gap-xxx-sm';
</script>

<template>
  <form
    class="gap-xxx-sm flex flex-col"
    novalidate
    @submit.prevent="emit('submit')"
  >
    <p
      v-if="withoutBridge"
      class="text-body-sm text-warning font-sans"
      role="status"
    >
      {{ t('studio.autoSetup.noBridge') }}
    </p>

    <div :class="rowClass">
      <label
        :class="[optionLabelClass, 'sm:w-[22rem]']"
        :for="ids.service"
      >
        {{ t('studio.autoSetup.service') }}
      </label>
      <StudioOptionSelect
        :id="ids.service"
        :model-value="service"
        :choices="serviceChoices"
        @update:model-value="setService"
      />
    </div>
    <p class="text-body-x-sm text-on-surface-dim font-sans">
      {{ t('studio.autoSetup.serviceNote') }}
    </p>

    <div :class="rowClass">
      <label
        :class="[optionLabelClass, 'sm:w-[22rem]']"
        :for="ids.priority"
      >
        {{ t('studio.autoSetup.priority') }}
      </label>
      <StudioOptionSelect
        :id="ids.priority"
        :model-value="priority"
        :choices="priorityChoices"
        @update:model-value="setPriority"
      />
    </div>

    <div :class="rowClass">
      <label
        :class="[optionLabelClass, 'sm:w-[22rem]']"
        :for="ids.upload"
      >
        {{ t('studio.autoSetup.upload') }}
      </label>
      <input
        :id="ids.upload"
        v-model="uploadText"
        :class="[optionBoxClass, 'tabular-nums']"
        inputmode="decimal"
        autocomplete="off"
        :disabled="uploadUnknown"
        :aria-invalid="uploadInvalid ? true : undefined"
        :aria-describedby="ids.hint"
      />
    </div>
    <div :class="rowClass">
      <span
        class="hidden shrink-0 sm:block sm:w-[22rem]"
        aria-hidden="true"
      />
      <label class="gap-xxx-sm text-body-sm text-on-surface flex cursor-pointer items-center font-sans">
        <input
          :id="ids.unknown"
          v-model="uploadUnknown"
          type="checkbox"
          class="border-line bg-surface checked:border-accent checked:bg-accent size-md shrink-0 cursor-pointer appearance-none border"
          :class="inspectorFocusRingClass"
        />
        {{ t('studio.autoSetup.uploadUnknown') }}
      </label>
    </div>
    <p
      :id="ids.hint"
      class="text-body-x-sm text-on-surface-dim font-sans"
    >
      {{ t('studio.autoSetup.uploadHint') }}
    </p>
    <p
      v-if="uploadInvalid"
      class="text-body-x-sm text-error font-sans"
      role="alert"
    >
      {{ t('studio.autoSetup.uploadInvalid') }}
    </p>
  </form>
</template>
