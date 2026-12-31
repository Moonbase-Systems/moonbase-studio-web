<script setup lang="ts">
import { planButtonClass, planCaptionClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useTourStore } from '../../../../tour/app/store/tour.store';
import { useCommanderDemo } from '../../composables/useCommanderDemo';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** Starts the tutorial on the screen of the device. While it runs, its own card in Studio ends it. */
const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const update = useCommanderUpdateStore();
const tours = useTourStore();
const { onAir, playing } = useCommanderDemo();

const busy = ref(false);
const refused = ref<string | null>(null);

/** Why it cannot start now. The step of the device would also end a tour of Studio, with its demo project. */
const obstacle = computed(() => {
  if (onAir.value) {
    return 'commander.deviceTour.onAir';
  }
  if (update.running) {
    return 'commander.deviceTour.update';
  }
  if (access.shopMode) {
    return 'commander.access.closedShop';
  }
  if (access.closed || access.lock?.locked) {
    return 'commander.refusal.device-locked';
  }
  if (playing.value) {
    return 'commander.deviceTour.demo';
  }
  return tours.mode === 'internal' ? 'commander.deviceTour.studioTour' : null;
});

async function start(whole: boolean) {
  busy.value = true;
  const result = await commander.startTour(whole);
  busy.value = false;
  refused.value = result.ok ? null : t(`commander.refusal.${result.reason}`);
}
</script>

<template>
  <div
    class="border-line py-x-sm border-b"
    data-commander-device-tour
  >
    <div class="gap-x-sm flex flex-wrap items-center justify-between">
      <div class="min-w-0">
        <p class="text-body-md text-on-surface">{{ t('commander.deviceTour.title') }}</p>
        <p
          :class="planCaptionClass"
          role="status"
        >
          {{ t(obstacle ?? 'commander.deviceTour.about') }}
        </p>
      </div>
      <div class="gap-xxx-sm flex shrink-0">
        <button
          type="button"
          :class="planButtonClass"
          :disabled="busy || obstacle !== null"
          data-commander-device-tour-whole
          @click="start(true)"
        >
          {{ t('commander.deviceTour.whole') }}
        </button>
        <button
          type="button"
          :class="planButtonClass"
          :disabled="busy || obstacle !== null"
          data-commander-device-tour-modules
          @click="start(false)"
        >
          {{ t('commander.deviceTour.modules') }}
        </button>
      </div>
    </div>
    <p
      v-if="refused"
      class="text-body-sm text-error pt-x-sm"
      role="alert"
    >
      {{ refused }}
    </p>
  </div>
</template>
