<script setup lang="ts">
import type { DirectorFormGroup } from '../../application/director-plugins-view';
import type { DirectorValue } from '../../models/studio.domain';
import DirectorPluginField from './DirectorPluginField.vue';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';

defineProps<{ groups: DirectorFormGroup[] }>();
/** `null` removes the stored value, so the plugin's default applies. */
const emit = defineEmits<{ change: [key: string, value: DirectorValue | null] }>();

const { t } = useI18n();
const id = useId();
</script>

<template>
  <BaseFrame
    v-for="group in groups"
    :key="group.toolId ?? ''"
    as="section"
    :aria-labelledby="`${id}-${group.toolId ?? 'general'}`"
    class="p-md gap-x-sm flex flex-col"
  >
    <h3
      :id="`${id}-${group.toolId ?? 'general'}`"
      :class="planLabelClass"
    >
      {{ group.toolId === null ? t('studio.plan.panel.director.form.general') : group.title }}
    </h3>
    <p
      v-if="group.description"
      :class="planCaptionClass"
    >
      {{ group.description }}
    </p>
    <DirectorPluginField
      v-for="field in group.fields"
      :key="field.key"
      :field="field"
      @set="emit('change', field.key, $event)"
      @reset="emit('change', field.key, null)"
    />
  </BaseFrame>
</template>
