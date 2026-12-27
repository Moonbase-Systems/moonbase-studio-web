<script setup lang="ts">
import type { PluginProblem } from '../../application/director-plugins-view';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import { planCaptionClass } from './studio-plan-classes';

/** Why a plugin does not work: a sentence by the code of Bridge, its own log text folded under "Details". */
defineProps<{ problem: PluginProblem }>();

const { t } = useI18n();
</script>

<template>
  <div class="gap-tiny flex min-w-0 flex-col">
    <p class="text-body-x-sm text-error break-words">
      {{ t(`studio.plan.panel.director.errors.${problem.key}`) }}
    </p>
    <details v-if="problem.message">
      <summary :class="[planCaptionClass, inspectorFocusRingClass, 'cursor-pointer']">
        {{ t('studio.plan.panel.director.details') }}
      </summary>
      <p class="text-body-x-sm text-on-surface-dim select-text break-words font-mono">{{ problem.message }}</p>
    </details>
  </div>
</template>
