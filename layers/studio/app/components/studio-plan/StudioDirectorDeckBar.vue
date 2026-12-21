<script setup lang="ts">
import { planButtonClass, planLabelClass } from './studio-plan-classes';

const { t } = useI18n();
const emit = defineEmits<{ expand: [] }>();
</script>

<template>
  <!-- The collapsed desk of the "Plan layout". Part K2 owns the inside. -->
  <BaseFrame
    as="section"
    :aria-label="t('studio.director.title')"
    class="px-md py-x-sm gap-md flex flex-wrap items-center"
    data-studio-director-deck-bar
  >
    <span :class="planLabelClass">{{ t('studio.director.title') }}</span>
    <span class="flex-1" />
    <button
      type="button"
      :class="planButtonClass"
      @click="emit('expand')"
    >
      {{ t('studio.director.deck.show') }}
    </button>
  </BaseFrame>
</template>
