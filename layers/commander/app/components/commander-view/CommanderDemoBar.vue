<script setup lang="ts">
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderDemo } from '../../composables/useCommanderDemo';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderAccessStore } from '../../store/commander-access.store';

/** Over the set while the device plays a demo: what plays, and the way to end it. */
const { t } = useI18n();
const access = useCommanderAccessStore();
const editor = useCommanderEditor();
const { demo, playing, busy, refused, stop } = useCommanderDemo();
</script>

<template>
  <div
    v-if="playing"
    class="border-line gap-x-sm px-x-lg py-xxx-sm flex flex-wrap items-center justify-between border-b"
    data-commander-demo-bar
  >
    <div class="min-w-0">
      <p
        class="text-body-sm text-on-surface"
        role="status"
      >
        {{ t('commander.demo.running', { what: playing }) }}
      </p>
      <p
        :class="refused ? undefined : planCaptionClass"
        class="text-body-x-sm"
      >
        <span
          v-if="refused"
          class="text-error"
          role="alert"
          >{{ refused }}</span
        >
        <template v-else>{{ t('commander.demo.untouched') }}</template>
      </p>
    </div>
    <div class="gap-xxx-sm flex shrink-0 items-center">
      <span :class="planLabelClass">
        {{ t(demo?.sound ? 'commander.demo.soundOn' : 'commander.demo.soundOff') }}
      </span>
      <template v-if="!access.shopMode">
        <button
          type="button"
          :class="planButtonClass"
          @click="editor.page.value = 'start'"
        >
          {{ t('commander.demo.change') }}
        </button>
        <button
          type="button"
          :class="planButtonClass"
          :disabled="busy || access.closed"
          data-commander-demo-bar-stop
          @click="stop"
        >
          {{ t('commander.demo.stop') }}
        </button>
      </template>
    </div>
  </div>
</template>
