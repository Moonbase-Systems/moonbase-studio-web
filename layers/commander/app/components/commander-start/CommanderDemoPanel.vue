<script setup lang="ts">
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderDemo } from '../../composables/useCommanderDemo';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import CommanderSwitch from './CommanderSwitch.vue';

/** Starts the demo of the device with what is chosen above, and ends it. */
const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const { demo, onAir, playing, busy, refused, start, stop } = useCommanderDemo();

const settings = computed(() => commander.device?.settings ?? null);
const content = computed(() => settings.value?.demoContent ?? 'show');
const alone = computed(() => (commander.device?.modules.length ?? 0) < 2);
const withShopMode = ref(false);

/** Why the chosen demo cannot start now. */
const obstacle = computed(() => {
  if (onAir.value) {
    return t('commander.demo.onAir');
  }
  if (content.value === 'session') {
    return t('commander.demo.sessionLater');
  }
  if (alone.value && content.value !== 'guide') {
    return t('commander.demo.needsModule');
  }
  return null;
});

async function begin() {
  await start({ content: content.value, sound: settings.value?.demoSound ?? true, shopMode: withShopMode.value });
  withShopMode.value = false;
}
</script>

<template>
  <div v-if="demo">
    <CommanderSwitch
      v-if="!access.shopMode"
      :label="t('commander.demo.shopMode')"
      :caption="t(demo.shopCodeSet ? 'commander.demo.shopModeAbout' : 'commander.demo.shopModeNoCode')"
      :on="withShopMode && demo.shopCodeSet"
      :disabled="!demo.shopCodeSet || playing !== null"
      data-commander-shop-mode
      @change="withShopMode = $event"
    />
    <div
      class="border-line gap-x-sm p-md mt-md relative flex items-center justify-between border"
      data-commander-demo
    >
      <BaseFrameBrackets
        v-if="playing"
        corners="all"
      />
      <div class="min-w-0">
        <p
          class="text-body-md text-on-surface"
          role="status"
        >
          {{
            playing
              ? t('commander.demo.running', { what: playing })
              : t(access.shopMode ? 'commander.demo.waiting' : 'commander.demo.idle')
          }}
        </p>
        <p :class="playing ? planLabelClass : planCaptionClass">
          {{
            playing
              ? t(access.shopMode ? 'commander.demo.locked' : 'commander.demo.open')
              : (obstacle ?? t('commander.demo.about'))
          }}
        </p>
      </div>
      <button
        v-if="playing && !access.shopMode"
        type="button"
        :class="planButtonClass"
        class="shrink-0"
        :disabled="busy || access.closed"
        data-commander-demo-stop
        @click="stop"
      >
        {{ t('commander.demo.stop') }}
      </button>
      <button
        v-else-if="!playing && !access.shopMode"
        type="button"
        :class="planButtonClass"
        class="shrink-0"
        :disabled="busy || access.closed || obstacle !== null"
        data-commander-demo-start
        @click="begin"
      >
        {{ t('commander.demo.start') }}
      </button>
    </div>
    <p
      v-if="refused"
      class="text-body-sm text-error pt-x-sm"
      role="alert"
    >
      {{ refused }}
    </p>
    <p
      :class="planCaptionClass"
      class="pt-x-sm"
    >
      {{ t('commander.demo.after') }}
    </p>
  </div>
</template>
