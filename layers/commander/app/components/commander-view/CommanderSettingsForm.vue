<script setup lang="ts">
import { fitText, LIMITS } from '@moonbase/commander-protocol';

import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioPlanNumberField from '../../../../studio/app/components/studio-plan/StudioPlanNumberField.vue';
import StudioPlanSelectField from '../../../../studio/app/components/studio-plan/StudioPlanSelectField.vue';
import StudioPlanTextField from '../../../../studio/app/components/studio-plan/StudioPlanTextField.vue';
import type { CommanderSettings, CommanderSettingsChange } from '../../models/commander-device.domain';
import { useCommanderStore } from '../../store/commander.store';
import CommanderCalibrate from './CommanderCalibrate.vue';

/** Settings kept by the device. They are not a part of a profile, so a change works at once. */
const { t } = useI18n();
const commander = useCommanderStore();
const settings = computed(() => commander.device?.settings ?? null);
const hasDeck = computed(() => commander.device?.modules.some(({ type }) => type === 'deck') ?? false);
const refused = ref<string | null>(null);

async function change(next: CommanderSettingsChange) {
  const result = await commander.changeSettings(next);
  refused.value = result.ok ? null : t(`commander.refusal.${result.reason}`);
}

const THEMES = ['dark', 'light', 'host'] as const;
const themes = computed(() => THEMES.map((value) => ({ value, label: t(`commander.settings.themes.${value}`) })));
const languages = [
  { value: 'pl', label: 'Polski' },
  { value: 'en', label: 'English' },
];

const CAPTIONS = ['always', 'briefly', 'never'] as const;
const captions = computed(() =>
  CAPTIONS.map((value) => ({ value, label: t(`commander.settings.keyCaptionModes.${value}`) })),
);

const IDLES = ['dark', 'dim', 'bright'] as const;
const idles = computed(() => IDLES.map((value) => ({ value, label: t(`commander.settings.deckIdles.${value}`) })));

type Switch =
  | 'brightnessAuto'
  | 'sounds'
  | 'rawMeasurements'
  | 'deckFullCharge'
  | 'deckShowsPercent'
  | 'deckShowsTime'
  | 'deckShowsSpeed';
const switches = computed<Switch[]>(() => [
  'brightnessAuto',
  'sounds',
  ...(hasDeck.value ? (['deckFullCharge', 'deckShowsPercent', 'deckShowsTime', 'deckShowsSpeed'] as const) : []),
  'rawMeasurements',
]);

/** The box shows what the device has, so a refused change goes back by itself. */
function onSwitch(event: Event, name: Switch) {
  const box = event.target as HTMLInputElement;
  const wanted = box.checked;
  box.checked = !wanted;
  void change({ [name]: wanted });
}
</script>

<template>
  <section
    v-if="settings"
    class="border-line gap-x-sm pt-md flex flex-col border-t"
    data-commander-settings
  >
    <h3 :class="planLabelClass">{{ t('commander.settings.title') }}</h3>
    <StudioPlanTextField
      :label="t('commander.device.name')"
      :model-value="settings.name"
      @commit="change({ name: fitText($event, LIMITS.deviceName) })"
    />
    <StudioPlanSelectField
      :label="t('commander.settings.theme')"
      :model-value="settings.theme"
      :choices="themes"
      @commit="change({ theme: $event as CommanderSettings['theme'] })"
    />
    <StudioPlanSelectField
      :label="t('commander.settings.language')"
      :model-value="settings.language"
      :choices="languages"
      @commit="change({ language: $event as CommanderSettings['language'] })"
    />
    <StudioPlanNumberField
      v-if="settings.brightnessAuto && settings.brightnessSensitivity !== null"
      :label="t('commander.settings.brightnessSensitivity')"
      :model-value="settings.brightnessSensitivity"
      suffix="%"
      :step="1"
      :min="0"
      :max="100"
      @commit="change({ brightnessSensitivity: Math.round($event) })"
    />
    <StudioPlanNumberField
      v-else
      :label="t('commander.settings.brightness')"
      :model-value="settings.brightnessPercent"
      suffix="%"
      :step="1"
      :min="0"
      :max="100"
      @commit="change({ brightnessPercent: Math.round($event) })"
    />
    <StudioPlanSelectField
      v-if="settings.keyCaptions !== null"
      :label="t('commander.settings.keyCaptions')"
      :model-value="settings.keyCaptions"
      :choices="captions"
      @commit="change({ keyCaptions: $event as NonNullable<CommanderSettings['keyCaptions']> })"
    />
    <StudioPlanNumberField
      v-if="hasDeck"
      :label="t('commander.settings.deckSleep')"
      :model-value="settings.deckSleepMinutes"
      suffix="min"
      :step="1"
      :min="1"
      :max="120"
      @commit="change({ deckSleepMinutes: Math.round($event) })"
    />
    <StudioPlanSelectField
      v-if="hasDeck"
      :label="t('commander.settings.deckIdle')"
      :model-value="settings.deckIdle"
      :choices="idles"
      @commit="change({ deckIdle: $event as CommanderSettings['deckIdle'] })"
    />
    <StudioPlanNumberField
      v-if="hasDeck && settings.deckIdle !== 'bright'"
      :label="t('commander.settings.deckIdleAfter')"
      :model-value="settings.deckIdleMinutes"
      suffix="min"
      :step="1"
      :min="0"
      :max="240"
      @commit="change({ deckIdleMinutes: Math.round($event) })"
    />
    <label
      v-for="name in switches"
      :key="name"
      class="gap-xxx-sm text-body-sm text-on-surface flex items-center"
    >
      <input
        type="checkbox"
        :class="
          cn(
            'border-line bg-surface checked:border-accent checked:bg-accent size-md shrink-0 cursor-pointer appearance-none border',
            inspectorFocusRingClass,
          )
        "
        :checked="settings[name]"
        :data-commander-setting="name"
        @change="onSwitch($event, name)"
      />
      {{ t(`commander.settings.${name}`) }}
    </label>
    <p
      v-if="refused"
      class="text-body-x-sm text-error"
      role="alert"
    >
      {{ refused }}
    </p>
    <CommanderCalibrate />
  </section>
</template>
