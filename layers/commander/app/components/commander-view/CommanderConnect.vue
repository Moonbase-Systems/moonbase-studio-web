<script setup lang="ts">
import { planButtonClass, planCaptionClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

const { t, locale } = useI18n();
const commander = useCommanderStore();
const update = useCommanderUpdateStore();
const { hasCable, connectCable, takeOver, connectVirtual } = useCommanderConnection();

const message = computed<{ title: string; body: string; warning: boolean }>(() => {
  const at = (key: string, values: Record<string, unknown> = {}, warning = true) => ({
    title: t(`commander.connect.${key}.title`, values),
    body: t(`commander.connect.${key}.body`, values),
    warning,
  });
  const { state } = commander;
  if (commander.otherTab) {
    return at(commander.otherTab === 'taken' ? 'taken' : 'otherTab');
  }
  switch (state.status) {
    case 'incompatible':
      return at('incompatible', { firmware: state.firmware });
    case 'failed':
      return state.reason === 'cancelled' ? at('none', {}, false) : at(state.reason);
    case 'connecting':
      return at('connecting', {}, false);
    default:
      return hasCable ? at('none', {}, false) : at('noSerial', {}, false);
  }
});
const connecting = computed(() => commander.status === 'connecting');
</script>

<template>
  <section class="p-xx-lg m-auto flex max-w-[56rem] flex-col items-start">
    <div
      class="border-line gap-md p-xx-lg relative flex flex-col items-start border"
      data-tour="commander-connect"
    >
      <BaseFrameBrackets
        corners="all"
        :tone="message.warning ? 'warning' : 'accent'"
      />
      <div
        class="gap-xxx-sm flex flex-col"
        role="status"
      >
        <h2 class="text-title text-on-surface font-light">{{ message.title }}</h2>
        <p class="text-body-md text-on-surface-dim">{{ message.body }}</p>
      </div>
      <div class="gap-x-sm flex flex-wrap items-center">
        <button
          v-if="commander.status === 'incompatible'"
          type="button"
          :class="[planButtonClass, 'border-accent text-accent']"
          data-commander-update-open
          @click="update.show()"
        >
          {{ t('commander.update.title') }}
        </button>
        <button
          v-else-if="hasCable && commander.otherTab"
          type="button"
          :class="[planButtonClass, 'border-accent text-accent']"
          @click="takeOver"
        >
          {{ t('commander.connect.take') }}
        </button>
        <button
          v-else-if="hasCable"
          type="button"
          :class="[planButtonClass, 'border-accent text-accent']"
          :disabled="connecting"
          data-commander-connect="cable"
          @click="connectCable"
        >
          {{ t('commander.connect.cable') }}
        </button>
        <button
          type="button"
          :class="planButtonClass"
          :disabled="connecting"
          data-commander-connect="virtual"
          @click="connectVirtual(locale)"
        >
          {{ t('commander.connect.virtual') }}
        </button>
      </div>
      <p :class="planCaptionClass">{{ t('commander.connect.virtualHint') }}</p>
    </div>
  </section>
</template>
