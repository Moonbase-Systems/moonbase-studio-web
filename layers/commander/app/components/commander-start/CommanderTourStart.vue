<script setup lang="ts">
import { planButtonClass, planCaptionClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderDemo } from '../../composables/useCommanderDemo';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** Starts the tutorial on the screen of the device. While it runs, its own card in Studio ends it. */
const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const update = useCommanderUpdateStore();
const { onAir, playing } = useCommanderDemo();

const busy = ref(false);
const refused = ref<string | null>(null);

const about = computed(() =>
  t(
    onAir.value
      ? 'commander.deviceTour.onAir'
      : playing.value
        ? 'commander.deviceTour.demo'
        : access.lock?.locked
          ? 'commander.refusal.device-locked'
          : 'commander.deviceTour.about',
  ),
);
const canStart = computed(
  () => !busy.value && !onAir.value && !playing.value && !update.running && !access.closed && !access.lock?.locked,
);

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
          {{ about }}
        </p>
      </div>
      <div class="gap-xxx-sm flex shrink-0">
        <button
          type="button"
          :class="planButtonClass"
          :disabled="!canStart"
          data-commander-device-tour-whole
          @click="start(true)"
        >
          {{ t('commander.deviceTour.whole') }}
        </button>
        <button
          type="button"
          :class="planButtonClass"
          :disabled="!canStart"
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
