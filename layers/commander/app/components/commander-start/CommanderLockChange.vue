<script setup lang="ts">
import { planButtonClass, planCaptionClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderDemo } from '../../composables/useCommanderDemo';
import { type CommanderLockChange, LOCK_MINUTES } from '../../models/commander-access.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';
import CommanderChoice from './CommanderChoice.vue';

/** A lock that is set: closes it at once, and changes its time. Its code belongs to the screen of the device. */
const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const update = useCommanderUpdateStore();
const { onAir, playing } = useCommanderDemo();

const times = computed(() =>
  LOCK_MINUTES.map((minutes) => ({ value: String(minutes), label: t(`commander.lockChange.times.${minutes}`) })),
);
const now = computed(() => String(access.lock?.minutes ?? 0));
const busy = ref(false);
const refused = ref<string | null>(null);

async function change(next: CommanderLockChange) {
  busy.value = true;
  const result = await commander.changeLock(next);
  busy.value = false;
  refused.value = result.ok ? null : t(`commander.refusal.${result.reason}`);
}
</script>

<template>
  <div data-commander-lock-change>
    <CommanderChoice
      :label="t('commander.lockChange.after')"
      :caption="t(access.lock?.trusted ? 'commander.lockChange.afterAbout' : 'commander.lockChange.needsPairing')"
      :value="now"
      :choices="times"
      :disabled="busy || !access.lock?.trusted"
      @choose="change({ minutes: Number($event) })"
    />
    <div
      v-if="!access.lock?.locked"
      class="border-line gap-x-sm py-x-sm flex items-center justify-between border-b"
    >
      <div class="min-w-0">
        <p class="text-body-md text-on-surface">{{ t('commander.lockChange.now') }}</p>
        <p :class="planCaptionClass">
          {{
            t(
              onAir
                ? 'commander.lockChange.onAir'
                : update.running
                  ? 'commander.lockChange.update'
                  : playing
                    ? 'commander.lockChange.demo'
                    : 'commander.lockChange.nowAbout',
            )
          }}
        </p>
      </div>
      <button
        type="button"
        :class="planButtonClass"
        class="shrink-0"
        :disabled="busy || onAir || update.running || playing !== null"
        data-commander-lock-now
        @click="change({ now: true })"
      >
        {{ t('commander.lockChange.go') }}
      </button>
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
