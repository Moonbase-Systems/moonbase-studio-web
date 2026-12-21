<script setup lang="ts">
import { roundMeters, STUDIO_LIMITS } from '../../application/studio-plan-view';
import { DEFAULT_STUDIO_ROOM } from '../../models/studio.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planGroupClass, planLabelClass } from './studio-plan-classes';
import StudioPlanNumberField from './StudioPlanNumberField.vue';

const { t } = useI18n();
const store = useStudioSessionStore();

const room = computed(() => store.studio?.room ?? DEFAULT_STUDIO_ROOM);
</script>

<template>
  <BaseFrame
    :label="t('studio.plan.sections.room')"
    class="p-md"
  >
    <div class="gap-md grid grid-cols-2">
      <StudioPlanNumberField
        :label="t('studio.plan.fields.width')"
        :model-value="room.width"
        suffix="m"
        :min="STUDIO_LIMITS.roomMin"
        :max="STUDIO_LIMITS.roomMax"
        @commit="store.updateStudioRoom({ width: roundMeters($event) })"
      />
      <StudioPlanNumberField
        :label="t('studio.plan.fields.depth')"
        :model-value="room.depth"
        suffix="m"
        :min="STUDIO_LIMITS.roomMin"
        :max="STUDIO_LIMITS.roomMax"
        @commit="store.updateStudioRoom({ depth: roundMeters($event) })"
      />
    </div>
  </BaseFrame>
  <div :class="planGroupClass">
    <span :class="planLabelClass">
      {{
        t('studio.plan.fields.counts', {
          cameras: store.studio?.cameras.length ?? 0,
          people: store.studio?.people.length ?? 0,
          microphones: store.studio?.microphones.length ?? 0,
        })
      }}
    </span>
  </div>
</template>
