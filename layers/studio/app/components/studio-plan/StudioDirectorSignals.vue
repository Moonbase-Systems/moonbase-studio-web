<script setup lang="ts">
import { cn } from '~/utils/index';

import type { DirectorBarView, DirectorSignal } from '../../application/director-bar-view';
import { decimalFormat } from './director-deck-text';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';
import StudioDirectorSegments from './StudioDirectorSegments.vue';

defineProps<{ bar: DirectorBarView }>();

const { t, locale } = useI18n();

/** A signal without words for its values shows the name and the number. */
const lit = (signal: DirectorSignal) => Math.round(Math.min(1, Math.max(0, signal.value)) * 10);
const numberText = (signal: DirectorSignal) => decimalFormat(locale.value, 2).format(signal.value);
</script>

<template>
  <div class="gap-xxx-sm flex flex-col">
    <span :class="planLabelClass">{{ t('studio.director.signals.title') }}</span>
    <p
      v-if="bar.people.length === 0 && bar.cameras.length === 0"
      :class="planCaptionClass"
    >
      {{ t('studio.director.signals.none') }}
    </p>
    <div
      v-for="person in bar.people"
      :key="person.personId"
      class="gap-x-sm gap-y-tiny text-body-sm flex min-h-[2.4rem] flex-wrap items-center"
    >
      <span class="w-[7.6rem] shrink-0 truncate">{{ person.name }}</span>
      <span
        v-if="person.note"
        :class="planLabelClass"
      >
        {{ t(`studio.director.signals.${person.note}`) }}
      </span>
      <span
        v-for="signal in person.signals"
        :key="signal.kind"
        class="gap-xxx-sm flex shrink-0 items-center whitespace-nowrap"
      >
        <span :class="cn(planLabelClass, signal.worded && signal.on && 'text-accent')">{{ signal.label }}</span>
        <template v-if="!signal.worded">
          <StudioDirectorSegments
            class="w-[10rem] flex-none"
            :lit="lit(signal)"
            tone="dim"
          />
          <span :class="[planLabelClass, 'tabular-nums']">{{ numberText(signal) }}</span>
        </template>
      </span>
    </div>
    <div
      v-for="camera in bar.cameras"
      :key="camera.cameraId"
      class="gap-x-md gap-y-tiny flex flex-wrap"
    >
      <span :class="planLabelClass">{{ camera.name }}</span>
      <span
        v-for="signal in camera.signals"
        :key="signal.kind"
        :class="cn(planLabelClass, 'text-on-surface')"
      >
        {{ signal.label }}
        <span
          v-if="!signal.worded"
          class="tabular-nums"
        >
          {{ numberText(signal) }}
        </span>
      </span>
    </div>
  </div>
</template>
