<script setup lang="ts">
import { planButtonClass, planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type {
  CommanderDeckStart,
  CommanderDemoContent,
  CommanderSettingsChange,
  CommanderStartSettings,
  CommanderStartSound,
  CommanderStartStyle,
} from '../../models/commander-device.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import CommanderAccess from './CommanderAccess.vue';
import CommanderChoice from './CommanderChoice.vue';
import CommanderDemoPanel from './CommanderDemoPanel.vue';
import CommanderReset from './CommanderReset.vue';
import CommanderSwitch from './CommanderSwitch.vue';
import CommanderTourStart from './CommanderTourStart.vue';

/** How long the mark of a playing sound stays. The device does not tell when the sound ends. */
const PLAYING_MS = 1600;

/** The start of the device and its demo: the same settings as on its own screen. */
const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const editor = useCommanderEditor();

const title = computed(() => t(access.resets === 'deck' ? 'commander.start.deckTitle' : 'commander.start.title'));
const settings = computed(() => commander.device?.settings ?? null);
const hasDeck = computed(() => commander.device?.modules.some(({ type }) => type === 'deck') ?? false);

const START = ['startStyle', 'deckStart', 'startSound', 'faderSweep', 'reduceMotion', 'hints'] as const;
const DEMO = ['demoContent', 'demoSound'] as const;
const knows = (names: readonly (keyof CommanderStartSettings)[]) =>
  names.some((name) => settings.value?.[name] != null);

const named = <Value extends string>(group: string, values: readonly Value[]) =>
  values.map((value) => ({ value, label: t(`commander.start.${group}.${value}`) }));
const styles = computed(() => named<CommanderStartStyle>('styles', ['default', 'sunrise', 'telemetry']));
const deckStarts = computed(() => named<CommanderDeckStart>('deckStarts', ['as-core', 'sign', 'wordmark', 'tests']));
const sounds = computed(() => named<CommanderStartSound>('sounds', ['off', 'signal', 'pulse', 'orbit']));
const contents = computed(() => named<CommanderDemoContent>('contents', ['show', 'playground', 'guide', 'session']));

const refused = ref<string | null>(null);
async function change(next: CommanderSettingsChange) {
  const result = await commander.changeSettings(next);
  refused.value = result.ok ? null : t(`commander.refusal.${result.reason}`);
  return result.ok;
}

const playing = ref(false);
let ringing: ReturnType<typeof setTimeout> | undefined;
/** The device plays the sound that is written, also when it had the same one. */
async function chooseSound(sound: CommanderStartSound) {
  const written = await change({ startSound: sound });
  clearTimeout(ringing);
  playing.value = written && sound !== 'off' && settings.value?.sounds === true;
  ringing = setTimeout(() => (playing.value = false), PLAYING_MS);
}
onBeforeUnmount(() => clearTimeout(ringing));
</script>

<template>
  <section
    class="gap-x-lg p-x-lg mx-auto flex min-h-0 w-full max-w-[128rem] flex-1 flex-col overflow-y-auto"
    :aria-label="title"
    data-commander-start
  >
    <header class="gap-x-sm flex flex-wrap items-end">
      <div class="mr-auto">
        <p :class="planLabelClass">{{ t('commander.versions.caption') }}</p>
        <h2 class="text-title text-on-surface font-light">{{ title }}</h2>
      </div>
      <div class="gap-x-sm flex items-center">
        <span :class="planLabelClass">
          {{ t('commander.start.kept') }}
        </span>
        <button
          type="button"
          :class="planButtonClass"
          data-commander-start-close
          @click="editor.page.value = null"
        >
          {{ t('commander.versions.close') }}
        </button>
      </div>
    </header>

    <p
      v-if="refused"
      class="text-body-sm text-error"
      role="alert"
    >
      {{ refused }}
    </p>

    <div
      v-if="settings && (knows(START) || knows(DEMO))"
      class="gap-xxxx-lg grid items-start lg:grid-cols-2"
    >
      <section v-if="knows(START)">
        <h3
          :class="planLabelClass"
          class="border-line pb-xxx-sm border-b"
        >
          {{ t('commander.start.start') }}
        </h3>
        <CommanderChoice
          v-if="settings.startStyle"
          :label="t('commander.start.startStyle')"
          :caption="t('commander.start.startStyleAbout')"
          :value="settings.startStyle"
          :choices="styles"
          data-commander-setting="startStyle"
          @choose="change({ startStyle: $event })"
        />
        <CommanderChoice
          v-if="settings.deckStart && hasDeck"
          :label="t('commander.start.deckStart')"
          :caption="t('commander.start.deckStartAbout')"
          :value="settings.deckStart"
          :choices="deckStarts"
          data-commander-setting="deckStart"
          @choose="change({ deckStart: $event })"
        />
        <CommanderChoice
          v-if="settings.startSound"
          :label="t('commander.start.startSound')"
          :caption="t(settings.sounds ? 'commander.start.startSoundAbout' : 'commander.start.startSoundMuted')"
          :value="settings.startSound"
          :choices="sounds"
          data-commander-setting="startSound"
          @choose="chooseSound"
        >
          <span
            v-if="playing"
            class="gap-tiny h-md flex items-end motion-safe:animate-pulse"
            role="status"
            :aria-label="t('commander.start.playing')"
          >
            <span
              v-for="height in ['h-1/2', 'h-full', 'h-2/3', 'h-1/3']"
              :key="height"
              class="bg-accent w-tiny"
              :class="height"
            />
          </span>
        </CommanderChoice>
        <CommanderSwitch
          v-if="settings.faderSweep !== null"
          :label="t('commander.start.faderSweep')"
          :caption="t('commander.start.faderSweepAbout')"
          :on="settings.faderSweep"
          data-commander-setting="faderSweep"
          @change="change({ faderSweep: $event })"
        />
        <CommanderSwitch
          v-if="settings.reduceMotion !== null"
          :label="t('commander.start.reduceMotion')"
          :caption="t('commander.start.reduceMotionAbout')"
          :on="settings.reduceMotion"
          data-commander-setting="reduceMotion"
          @change="change({ reduceMotion: $event })"
        />
        <CommanderSwitch
          v-if="settings.hints !== null"
          :label="t('commander.start.hints')"
          :caption="t('commander.start.hintsAbout')"
          :on="settings.hints"
          data-commander-setting="hints"
          @change="change({ hints: $event })"
        />
        <CommanderTourStart v-if="commander.device?.features.includes('tour-start')" />
      </section>
      <section v-if="knows(DEMO)">
        <h3
          :class="planLabelClass"
          class="border-line pb-xxx-sm border-b"
        >
          {{ t('commander.start.demo') }}
        </h3>
        <CommanderChoice
          v-if="settings.demoContent"
          :label="t('commander.start.demoContent')"
          :caption="t('commander.start.demoContentAbout')"
          :value="settings.demoContent"
          :choices="contents"
          data-commander-setting="demoContent"
          @choose="change({ demoContent: $event })"
        />
        <CommanderSwitch
          v-if="settings.demoSound !== null"
          :label="t('commander.start.demoSound')"
          :on="settings.demoSound"
          data-commander-setting="demoSound"
          @change="change({ demoSound: $event })"
        />
        <CommanderDemoPanel />
      </section>
    </div>
    <!-- A deck on its own cable has no start and no demo of its own: nothing is missing there. -->
    <p
      v-else-if="!settings || access.resets !== 'deck'"
      class="text-body-sm text-on-surface-dim"
      role="status"
    >
      {{ t(settings ? 'commander.start.tooOld' : 'commander.start.waiting') }}
    </p>
    <CommanderAccess />
    <CommanderReset />
  </section>
</template>
