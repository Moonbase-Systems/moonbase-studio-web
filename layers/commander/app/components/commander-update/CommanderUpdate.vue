<script setup lang="ts">
import { cn } from '~/utils/index';

import { planButtonClass, planCaptionClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useBridgeRecording } from '../../../../studio/app/composables/useBridgeRecording';
import { useBridgeStream } from '../../../../studio/app/composables/useBridgeStream';
import { FIRMWARE_FILE_ENDING, readFirmwareFile } from '../../application/commander-firmware-file';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { createVirtualFirmware } from '../../infrastructure/virtual-firmware';
import { useCommanderUpdateStore } from '../../store/commander-update.store';
import CommanderUpdateBar from './CommanderUpdateBar.vue';
import CommanderUpdateList from './CommanderUpdateList.vue';
import CommanderUpdateNews from './CommanderUpdateNews.vue';
import CommanderUpdateSet from './CommanderUpdateSet.vue';

/** The firmware of the whole set: the choice, the course and the end. It stays open while the device restarts. */
const { t } = useI18n();
const update = useCommanderUpdateStore();
const { virtualDevice } = useCommanderConnection();
const { stream } = useBridgeStream();
const { controls: recording } = useBridgeRecording();

const onAir = computed(() => stream.value.active || recording.value.active);
const canStart = computed(() => update.chosen.size > 0 && !onAir.value && update.direct !== null);
const input = useTemplateRef<HTMLInputElement>('input');
const unreadable = ref(false);

async function onFile() {
  const file = input.value?.files?.[0];
  if (!file || !input.value) {
    return;
  }
  const read = readFirmwareFile(new Uint8Array(await file.arrayBuffer()));
  // The same file can be chosen again.
  input.value.value = '';
  unreadable.value = read === null;
  if (read) {
    update.choose(read);
  }
}

const percent = computed(() => Math.floor(update.progress * 100 + 0.001));
const current = computed(() => update.steps.find(({ state }) => state === 'writing' || state === 'restarting'));

const headline = computed(() => {
  if (update.phase === 'over') {
    return update.failed.length === 0
      ? t('commander.update.headline.done')
      : t('commander.update.headline.partly', { n: update.failed.length });
  }
  if (update.phase === 'sending') {
    return t('commander.update.headline.sending');
  }
  const step = current.value;
  return step
    ? t(`commander.update.headline.${step.state === 'writing' ? 'writing' : 'restarting'}`, {
        module: t(`commander.module.${step.type}`),
      })
    : t(onAir.value ? 'commander.update.headline.onAir' : 'commander.update.headline.waiting');
});

const none = computed(
  () => update.firmwares.length > 0 && update.choices.every(({ relation }) => relation !== 'newer'),
);
const slowDeck = computed(() =>
  (update.phase === 'choosing' ? update.choices.filter(({ uid }) => update.chosen.has(uid)) : update.steps).some(
    ({ type, inBay }) => type === 'deck' && inBay,
  ),
);
</script>

<template>
  <section
    class="gap-x-lg p-x-lg mx-auto flex min-h-0 w-full max-w-[110rem] flex-1 flex-col overflow-y-auto"
    :aria-label="t('commander.update.title')"
    data-commander-update
    :data-phase="update.phase"
  >
    <header class="gap-md flex items-center justify-between">
      <h2 class="text-title text-on-surface font-light">{{ t('commander.update.title') }}</h2>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-update-close
        @click="update.open = false"
      >
        {{ t(update.running ? 'commander.update.hide' : 'commander.update.close') }}
      </button>
    </header>

    <div class="border-line gap-x-lg p-x-lg relative flex flex-col border">
      <BaseFrameBrackets
        v-if="update.phase !== 'choosing'"
        corners="all"
        :tone="update.failed.length > 0 ? 'warning' : 'accent'"
      />
      <CommanderUpdateSet />
      <div
        v-if="update.phase !== 'choosing'"
        class="gap-md flex flex-col"
      >
        <div class="gap-md flex items-end justify-between">
          <p
            class="text-title font-light"
            :class="update.failed.length > 0 ? 'text-warning' : 'text-on-surface'"
            role="status"
          >
            {{ headline }}
          </p>
          <p
            class="text-numeric-lg text-on-surface font-light tabular-nums"
            aria-hidden="true"
          >
            {{ percent }}%
          </p>
        </div>
        <CommanderUpdateBar
          :value="update.progress"
          :label="t('commander.update.title')"
          :tone="update.failed.length > 0 ? 'warning' : 'accent'"
          :moving="update.running"
        />
      </div>
    </div>

    <CommanderUpdateList />
    <CommanderUpdateNews v-if="update.phase === 'choosing' && update.firmwares.length > 0" />

    <p
      v-if="update.phase === 'choosing' && none"
      :class="planCaptionClass"
      role="status"
    >
      {{ t('commander.update.none') }}
    </p>
    <p
      v-if="slowDeck && update.phase !== 'over'"
      :class="planCaptionClass"
    >
      {{ t('commander.update.slowDeck') }}
    </p>
    <p
      v-if="update.running"
      :class="planCaptionClass"
    >
      {{ t('commander.update.keep') }}
    </p>
    <p
      v-if="onAir && update.phase === 'choosing'"
      class="text-body-sm text-warning"
      role="status"
    >
      {{ t('commander.update.onAir') }}
    </p>
    <p
      v-if="unreadable"
      class="text-body-sm text-error"
      role="alert"
    >
      {{ t('commander.update.unreadable') }}
    </p>

    <div class="gap-x-sm flex flex-wrap items-center">
      <template v-if="update.phase === 'choosing'">
        <button
          type="button"
          :class="cn(planButtonClass, canStart && 'border-accent text-accent')"
          :disabled="!canStart"
          data-commander-update-start
          @click="update.start()"
        >
          {{ t('commander.update.start', { n: update.chosen.size }) }}
        </button>
        <button
          type="button"
          :class="planButtonClass"
          @click="input?.click()"
        >
          {{ t('commander.update.file') }}
        </button>
        <button
          v-if="virtualDevice"
          type="button"
          :class="planButtonClass"
          data-commander-update-trial
          @click="update.choose(createVirtualFirmware(update.modules))"
        >
          {{ t('commander.update.trial') }}
        </button>
        <input
          ref="input"
          type="file"
          :accept="FIRMWARE_FILE_ENDING"
          class="hidden"
          :aria-label="t('commander.update.file')"
          data-commander-update-file
          @change="onFile"
        />
      </template>
      <button
        v-else-if="update.phase === 'over' && update.failed.length > 0"
        type="button"
        :class="cn(planButtonClass, 'border-accent text-accent')"
        :disabled="onAir || !update.direct"
        data-commander-update-retry
        @click="update.retry()"
      >
        {{ t('commander.update.retry') }}
      </button>
    </div>
  </section>
</template>
