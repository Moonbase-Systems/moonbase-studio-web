<script setup lang="ts">
import { planButtonClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderDemo } from '../../composables/useCommanderDemo';
import type { CommanderDemoFaders, CommanderDemoScene } from '../../models/commander-device.domain';
import CommanderChoice from './CommanderChoice.vue';

/** Leads the demo that plays, as the bar on the screen of the device does. */
const { t } = useI18n();
const { demo, busy, refused, control } = useCommanderDemo();

const SCENES = ['breath', 'wave', 'mirror', 'chase', 'mix'] as const satisfies readonly CommanderDemoScene[];
const FADERS = ['follow', 'mirror', 'free'] as const satisfies readonly CommanderDemoFaders[];
const scenes = computed(() => SCENES.map((value) => ({ value, label: t(`commander.demo.scenes.${value}`) })));
const faders = computed(() => FADERS.map((value) => ({ value, label: t(`commander.demo.faders.${value}`) })));
</script>

<template>
  <div data-commander-demo-controls>
    <CommanderChoice
      v-if="demo?.content === 'show' && demo.scene"
      :label="t('commander.demo.scene')"
      :value="demo.scene"
      :choices="scenes"
      :disabled="busy"
      @choose="control({ scene: $event })"
    >
      <button
        type="button"
        :class="planButtonClass"
        class="whitespace-nowrap"
        :disabled="busy"
        data-commander-demo-play
        @click="control({ play: true })"
      >
        {{ t('commander.demo.play') }}
      </button>
    </CommanderChoice>
    <CommanderChoice
      v-else-if="demo?.content === 'playground' && demo.faders"
      :label="t('commander.demo.otherFaders')"
      :caption="t('commander.demo.otherFadersAbout')"
      :value="demo.faders"
      :choices="faders"
      :disabled="busy"
      @choose="control({ faders: $event })"
    />
    <button
      v-else-if="demo?.content === 'guide'"
      type="button"
      :class="planButtonClass"
      class="mt-x-sm"
      :disabled="busy"
      data-commander-demo-next
      @click="control({ next: true })"
    >
      {{ t('commander.demo.next') }}
    </button>
    <p
      v-if="refused"
      class="text-body-sm text-error pt-x-sm"
      role="alert"
    >
      {{ refused }}
    </p>
  </div>
</template>
