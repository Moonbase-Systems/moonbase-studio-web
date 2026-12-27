<script setup lang="ts">
import { cn } from '~/utils/index';

import type { DirectorBarView } from '../../application/director-bar-view';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';
import StudioDirectorSegments from './StudioDirectorSegments.vue';

defineProps<{ bar: DirectorBarView }>();

const { t } = useI18n();

const personWord = (state: string) =>
  ({
    speaking: t('studio.director.signals.speaking'),
    silent: t('studio.director.signals.silent'),
    'no-microphone': t('studio.director.signals.noMicrophone'),
    'no-signal': t('studio.director.signals.noSignal'),
  })[state];
</script>

<template>
  <div class="gap-xxx-sm flex flex-col">
    <span :class="planLabelClass">{{ t('studio.director.signals.title') }}</span>
    <p
      v-if="bar.people.length === 0"
      :class="planCaptionClass"
    >
      {{ t('studio.director.signals.noPeople') }}
    </p>
    <div
      v-for="person in bar.people"
      :key="person.personId"
      class="gap-x-sm text-body-sm flex min-h-[2.4rem] items-center"
    >
      <span class="w-[7.6rem] shrink-0 truncate">{{ person.name }}</span>
      <StudioDirectorSegments
        class="w-[16rem] flex-none"
        :lit="person.lit"
        :tone="person.state === 'speaking' ? 'accent' : 'dim'"
      />
      <span :class="cn(planLabelClass, person.state === 'speaking' && 'text-accent')">
        {{ personWord(person.state) }}
      </span>
    </div>
    <div
      v-for="camera in bar.cameras"
      :key="camera.cameraId"
      class="gap-x-md gap-y-tiny flex flex-wrap"
    >
      <span :class="planLabelClass">{{ camera.name }}</span>
      <span
        v-if="camera.state"
        :class="cn(planLabelClass, camera.state === 'occluded' ? 'text-warning' : 'text-on-surface')"
      >
        {{ t(`studio.director.signals.${camera.state}`) }}
      </span>
      <span
        v-if="camera.face"
        :class="cn(planLabelClass, camera.face === 'missing' ? 'text-warning' : 'text-on-surface')"
      >
        {{
          t(camera.face === 'missing' ? 'studio.director.signals.faceMissing' : 'studio.director.signals.faceVisible')
        }}
      </span>
    </div>
  </div>
</template>
