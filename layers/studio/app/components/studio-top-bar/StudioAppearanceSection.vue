<script setup lang="ts">
import { useTheme } from '#layers/moonbase-core/app/composables/useTheme';
import { THEME_PREFERENCES, toThemePreference } from '#layers/moonbase-core/app/utils/theme';

import type { StudioOptionSelectChoice } from './studio-option-catalog';
import { optionGroupClass, optionLabelClass, optionRowClass } from './studio-option-classes';
import StudioOptionSelect from './StudioOptionSelect.vue';

const { t } = useI18n();
const { preference } = useTheme();

const choices = computed<StudioOptionSelectChoice[]>(() =>
  THEME_PREFERENCES.map((value) => ({ value, label: t(`studio.options.appearance.themes.${value}`) })),
);
</script>

<template>
  <div class="gap-xxx-sm flex flex-col">
    <p :class="optionGroupClass">{{ t('studio.options.sections.appearance') }}</p>
    <div :class="optionRowClass">
      <label
        :class="optionLabelClass"
        for="studio-options-theme"
      >
        {{ t('studio.options.appearance.theme') }}
      </label>
      <StudioOptionSelect
        id="studio-options-theme"
        :model-value="preference"
        :choices="choices"
        @update:model-value="preference = toThemePreference($event)"
      />
    </div>
    <p class="text-body-sm text-on-surface-dim max-w-[46rem] font-sans">
      {{ t('studio.options.appearance.hint') }}
    </p>
  </div>
</template>
