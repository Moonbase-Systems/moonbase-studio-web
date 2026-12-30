<script setup lang="ts">
import { LIMITS, textBytes } from '@moonbase/commander-protocol';

import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
  planSegmentClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioPlanNumberField from '../../../../studio/app/components/studio-plan/StudioPlanNumberField.vue';
import StudioPlanSelectField from '../../../../studio/app/components/studio-plan/StudioPlanSelectField.vue';
import StudioPlanTextField from '../../../../studio/app/components/studio-plan/StudioPlanTextField.vue';
import { useStudioSessionStore } from '../../../../studio/app/store/studio-session.store';
import { ACTIONS, findEffect, targetMissing } from '../../application/commander-actions';
import { gesturesOf, setsFixedValue } from '../../application/commander-profile-edits';
import { parameterChoices, targetChoices } from '../../application/commander-targets';
import {
  parameterScale,
  RANGE_UNIT,
  type ScaleName,
  scaleOf,
  type ValueScale,
} from '../../application/commander-values';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { controlKey } from '../../models/commander-device.domain';
import type { CommanderAction, CommanderActionKind, CommanderRange } from '../../models/commander-profile.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderProfileStore } from '../../store/commander-profile.store';
import { textActionClass } from './commander-classes';
import CommanderFaceEditor from './CommanderFaceEditor.vue';
import CommanderTryControl from './CommanderTryControl.vue';

const { t } = useI18n();
const commander = useCommanderStore();
const profiles = useCommanderProfileStore();
const studio = useStudioSessionStore();
const editor = useCommanderEditor();
const { virtualDevice } = useCommanderConnection();

const control = computed(() => editor.selected.value);
const mapping = computed(() => editor.mapping.value);
const action = computed(() => mapping.value?.action ?? null);
const info = computed(() => (action.value ? ACTIONS[action.value.kind] : null));
const missing = computed(() => action.value !== null && targetMissing(action.value, studio.project));
const module = computed(() => commander.device?.modules.find(({ uid }) => uid === control.value?.moduleUid) ?? null);
/** The saved action has nothing to do now, for example nothing is on air. */
const unavailable = computed(
  () =>
    control.value !== null &&
    !profiles.dirty &&
    !missing.value &&
    !info.value?.local &&
    commander.shown.get(controlKey(control.value))?.state === 'disabled',
);
const heading = computed(() =>
  control.value ? t(`commander.control.${control.value.kind}`, { n: control.value.index + 1 }) : '',
);

const setAction = (changes: Partial<CommanderAction>) => {
  if (action.value) {
    editor.setMapping({ action: { ...action.value, ...changes } });
  }
};

const targets = computed(() => {
  if (!action.value) {
    return [];
  }
  const choices = targetChoices(action.value.kind, studio.project).map(({ id, name }) => ({ value: id, label: name }));
  // A gone target stays in the list, so the field shows what is wrong.
  return missing.value && action.value.targetId !== ''
    ? [{ value: action.value.targetId, label: t('commander.inspector.targetGone'), disabled: true }, ...choices]
    : choices;
});

const setTarget = (targetId: string) => {
  const next = action.value && { ...action.value, targetId };
  if (next) {
    const [parameter = ''] = parameterChoices(next, studio.project);
    const keep = parameterChoices(next, studio.project).includes(next.parameter);
    setAction({ targetId, ...(info.value?.target === 'parameter' && !keep ? { parameter } : {}) });
  }
};

const parameters = computed(() =>
  action.value
    ? parameterChoices(action.value, studio.project).map((name) => ({
        value: name,
        label: t(`commander.parameter.${name}`),
      }))
    : [],
);

const LAYOUTS = ['factory', 'scenes', 'audio', 'director', 'custom'] as const;

/** Choices of an action that points at a number of the device. `null`: a plain number. */
const numbers = computed(() => {
  switch (action.value?.kind) {
    case 'profile':
      return (commander.device?.profiles ?? []).map(({ id, name }) => ({ value: String(id), label: name }));
    case 'key-page':
      // The device counts pages from 0.
      return Array.from({ length: profiles.draft?.keyPages ?? 1 }, (_, page) => ({
        value: String(page),
        label: t('commander.pages.page', { n: page + 1 }),
      }));
    case 'session-layout':
      return LAYOUTS.map((layout, index) => ({ value: String(index + 1), label: t(`commander.layout.${layout}`) }));
    default:
      return null;
  }
});

const SCALES: Partial<Record<CommanderActionKind, ScaleName>> = {
  'channel-volume': 'fader',
  'overlay-volume': 'fader',
  'master-volume': 'master',
  'channel-pan': 'pan',
  'channel-trim': 'trim',
};

/** The scale the control has now, `null` for an action without a value of Studio. */
const scale = computed<ValueScale | null>(() => {
  const now = action.value;
  if (!now || !mapping.value) {
    return null;
  }
  const name = SCALES[now.kind];
  if (name) {
    return scaleOf(name, mapping.value.range);
  }
  const effect = now.kind === 'effect-parameter' && studio.project ? findEffect(studio.project, now.targetId) : null;
  return effect ? parameterScale(effect.type, now.parameter, mapping.value.range) : null;
});

const setRange = (changes: Partial<Record<'min' | 'max', number>>) => {
  const now = scale.value;
  if (!now) {
    return;
  }
  const { min, max } = { min: now.min, max: now.max, ...changes };
  if (min >= max) {
    return;
  }
  const range: CommanderRange = {
    min: Math.round(min * RANGE_UNIT),
    max: Math.round(max * RANGE_UNIT),
    step: Math.max(1, Math.round(now.step * RANGE_UNIT)),
    curve: SCALES[action.value!.kind] === 'fader' ? 'audio' : 'linear',
  };
  editor.setMapping({ range });
};

const labelTooLong = ref(false);
const setLabel = (label: string) => {
  labelTooLong.value = textBytes(label) > LIMITS.label;
  if (!labelTooLong.value) {
    editor.setMapping({ label });
  }
};
watch(control, () => {
  labelTooLong.value = false;
});

const color = computed(() => `#${(mapping.value?.color ?? 0).toString(16).padStart(6, '0')}`);
const setColor = (value: string) => editor.setMapping({ color: Number.parseInt(value.replace('#', ''), 16) || 0 });
</script>

<template>
  <div
    class="gap-md flex min-h-full flex-col"
    data-commander-inspector
  >
    <p
      v-if="!control"
      :class="planCaptionClass"
    >
      {{ t('commander.inspector.empty') }}
    </p>
    <template v-else>
      <header class="gap-tiny flex flex-col">
        <div class="gap-x-sm flex items-baseline justify-between">
          <span :class="planLabelClass">{{ module ? t(`commander.module.${module.type}`) : '' }}</span>
          <button
            type="button"
            :class="textActionClass"
            :title="t('commander.module.identifyTitle')"
            @click="commander.identify(control.moduleUid)"
          >
            {{ t('commander.module.identify') }}
          </button>
        </div>
        <h2 class="text-title text-on-surface font-light">{{ heading }}</h2>
      </header>

      <div
        class="flex"
        role="group"
        :aria-label="t('commander.inspector.gesture')"
      >
        <button
          v-for="gesture in gesturesOf(control.kind)"
          :key="gesture"
          type="button"
          :class="planSegmentClass(editor.gesture.value === gesture)"
          :aria-pressed="editor.gesture.value === gesture"
          @click="editor.gesture.value = gesture"
        >
          {{ t(`commander.gesture.${gesture}`) }}
        </button>
      </div>

      <template v-if="mapping && action && info">
        <div class="gap-xxx-sm flex flex-col">
          <span :class="planLabelClass">{{ t('commander.inspector.action') }}</span>
          <p class="text-body-md text-on-surface">{{ t(`commander.action.${action.kind}`) }}</p>
          <p
            v-if="info.local"
            :class="planCaptionClass"
          >
            {{ t('commander.inspector.local') }}
          </p>
          <p
            v-if="action.kind === 'brightness'"
            :class="planCaptionClass"
          >
            {{ t('commander.inspector.brightnessAuto') }}
          </p>
        </div>

        <p
          v-if="unavailable"
          :class="planCaptionClass"
        >
          {{ t('commander.inspector.unavailable') }}
        </p>

        <StudioPlanSelectField
          v-if="targets.length > 0"
          :label="t(`commander.target.${info.target}`)"
          :model-value="action.targetId"
          :choices="targets"
          @commit="setTarget"
        />
        <p
          v-if="missing && targets.length > 0"
          class="text-body-x-sm text-warning"
          role="status"
        >
          {{ t(action.targetId === '' ? 'commander.inspector.pickTarget' : 'commander.inspector.missing') }}
        </p>
        <p
          v-else-if="info.target !== 'none' && info.target !== 'number' && targets.length === 0"
          :class="planCaptionClass"
        >
          {{ t('commander.inspector.noTargets') }}
        </p>
        <StudioPlanSelectField
          v-if="info.target === 'parameter' && parameters.length > 0"
          :label="t('commander.target.parameter')"
          :model-value="action.parameter"
          :choices="parameters"
          @commit="setAction({ parameter: $event })"
        />
        <StudioPlanSelectField
          v-if="info.target === 'number' && numbers"
          :label="t('commander.target.number')"
          :model-value="String(action.number)"
          :choices="numbers"
          @commit="setAction({ number: Number($event) })"
        />
        <StudioPlanNumberField
          v-else-if="info.target === 'number'"
          :label="t('commander.target.number')"
          :model-value="action.number"
          :step="1"
          :min="1"
          :max="9"
          @commit="setAction({ number: $event })"
        />

        <StudioPlanNumberField
          v-if="setsFixedValue(action.kind, mapping.gesture)"
          :label="t('commander.inspector.fixedValue')"
          :model-value="action.number"
          suffix="%"
          :step="1"
          :min="5"
          :max="100"
          @commit="setAction({ number: Math.round($event) })"
        />

        <StudioPlanTextField
          :label="t('commander.inspector.label')"
          :model-value="mapping.label"
          @commit="setLabel"
        />
        <p
          v-if="labelTooLong"
          class="text-body-x-sm text-error"
          role="alert"
        >
          {{ t('commander.inspector.labelTooLong') }}
        </p>

        <div
          v-if="control.kind === 'key'"
          class="gap-xxx-sm flex flex-col"
        >
          <div class="gap-x-sm flex items-end">
            <BaseColorSwatch
              :model-value="color"
              :label="t('commander.inspector.color')"
              @change="setColor"
            />
            <button
              v-if="mapping.color !== 0"
              type="button"
              :class="textActionClass"
              @click="editor.setMapping({ color: 0 })"
            >
              {{ t('commander.inspector.colorAuto') }}
            </button>
            <span
              v-else
              :class="planCaptionClass"
            >
              {{ t('commander.inspector.colorOfAction') }}
            </span>
          </div>
        </div>

        <StudioPlanNumberField
          v-if="mapping.gesture === 'hold'"
          :label="t('commander.inspector.holdTime')"
          :model-value="mapping.holdMs / 1000"
          suffix="s"
          :step="0.1"
          :min="0.3"
          :max="5"
          @commit="editor.setMapping({ holdMs: Math.round($event * 1000) })"
        />

        <div
          v-if="scale"
          class="gap-xxx-sm flex flex-col"
        >
          <div class="gap-x-sm grid grid-cols-2">
            <StudioPlanNumberField
              :label="t('commander.inspector.rangeMin')"
              :model-value="scale.min"
              :step="scale.step"
              @commit="setRange({ min: $event })"
            />
            <StudioPlanNumberField
              :label="t('commander.inspector.rangeMax')"
              :model-value="scale.max"
              :step="scale.step"
              @commit="setRange({ max: $event })"
            />
          </div>
          <div v-if="mapping.range">
            <button
              type="button"
              :class="textActionClass"
              @click="editor.setMapping({ range: null })"
            >
              {{ t('commander.inspector.rangeFull') }}
            </button>
          </div>
        </div>

        <button
          type="button"
          :class="planButtonClass"
          @click="editor.clear()"
        >
          {{ t('commander.inspector.clear') }}
        </button>
      </template>
      <p
        v-else
        :class="planCaptionClass"
      >
        {{ t('commander.inspector.free') }}
      </p>

      <CommanderFaceEditor v-if="editor.facePlace.value !== null" />

      <CommanderTryControl
        v-if="virtualDevice"
        :device="virtualDevice"
        :control="control"
      />
    </template>
  </div>
</template>
