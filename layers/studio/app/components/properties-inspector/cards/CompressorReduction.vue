<script setup lang="ts">
import { useStudioAudioEngine } from '../../../composables/useStudioAudioEngine';

const props = defineProps<{
  effectId: string;
}>();

const audioEngine = useStudioAudioEngine();
const { t } = useI18n();

const reductionText = computed(() => {
  const value = audioEngine.levels.reductions[props.effectId];
  if (value === undefined || !Number.isFinite(value)) {
    return t('studio.audio.reductionUnknown');
  }
  return t('studio.audio.reductionValue', { db: value.toFixed(1) });
});
</script>

<template>
  <p class="text-body-sm text-on-surface font-sans">
    {{ t('studio.audio.reduction') }}
    <span>{{ reductionText }}</span>
  </p>
</template>
