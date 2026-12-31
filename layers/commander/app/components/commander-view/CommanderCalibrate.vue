<script setup lang="ts">
import { planButtonClass, planCaptionClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useBridgeRecording } from '../../../../studio/app/composables/useBridgeRecording';
import { useBridgeStream } from '../../../../studio/app/composables/useBridgeStream';
import { fadersToCalibrate } from '../../models/commander-device.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** The calibration of all faders, as on the screen of the device. Not shown for a set without a fader. */
const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const update = useCommanderUpdateStore();
const { stream } = useBridgeStream();
const { controls: recording } = useBridgeRecording();

const hasFader = computed(() => commander.device?.modules.some(({ faders }) => faders > 0) ?? false);
const onAir = computed(() => stream.value.active || recording.value.active);
const movable = computed(() => commander.device !== null && fadersToCalibrate(commander.device).length > 0);
const busy = ref(false);
const outcome = ref<{ good: boolean; text: string } | null>(null);

async function calibrate() {
  busy.value = true;
  const result = await commander.calibrateFaders();
  busy.value = false;
  // The device has no such module only when it has just been taken away.
  const reason = result.ok || result.reason === 'not-found' ? 'failed' : result.reason;
  outcome.value = result.ok
    ? { good: true, text: t('commander.calibrate.started') }
    : { good: false, text: t(`commander.refusal.${reason}`) };
}
</script>

<template>
  <div
    v-if="hasFader"
    class="gap-xxx-sm flex flex-col"
  >
    <button
      type="button"
      :class="planButtonClass"
      :disabled="busy || onAir || update.running || access.closed || !movable"
      data-commander-calibrate
      @click="calibrate"
    >
      {{ t('commander.calibrate.start') }}
    </button>
    <p :class="planCaptionClass">
      {{
        t(
          onAir
            ? 'commander.calibrate.onAir'
            : movable
              ? 'commander.calibrate.about'
              : 'commander.calibrate.cannotMove',
        )
      }}
    </p>
    <p
      v-if="outcome && movable && !onAir"
      :class="outcome.good ? planCaptionClass : 'text-body-x-sm text-error'"
      :role="outcome.good ? 'status' : 'alert'"
    >
      {{ outcome.text }}
    </p>
  </div>
</template>
