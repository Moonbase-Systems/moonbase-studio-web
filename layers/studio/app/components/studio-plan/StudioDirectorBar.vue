<script setup lang="ts">
import { cn } from '~/utils/index';

import { DIRECTOR_RULES, type DirectorBarView, type DirectorReason } from '../../application/director-bar-view';
import type { DirectorMode } from '../../models/bridge/contract.generated';
import { planButtonClass, planCaptionClass, planLabelClass, planSegmentClass } from './studio-plan-classes';
import StudioDirectorSegments from './StudioDirectorSegments.vue';

const props = defineProps<{
  view: DirectorBarView;
  pending: DirectorMode | null;
  modeFailed: boolean;
  bridgeVersion: string | null;
}>();
const emit = defineEmits<{ setMode: [mode: DirectorMode] }>();

const { t, locale } = useI18n();

const shown = computed(() => ['auto', 'manual', 'no-scenes'].includes(props.view.status));
const failed = computed(() => props.view.status === 'failed');
const scoresShown = computed(() => props.view.status === 'auto' || props.view.status === 'manual');
/** The mode Bridge runs. With `no-scenes` only the enabled button tells: it can leave `auto` and not `manual`. */
const currentMode = computed<DirectorMode | null>(() => {
  if (props.view.status === 'auto' || props.view.status === 'manual') {
    return props.view.status;
  }
  if (props.view.status === 'no-scenes') {
    return props.view.canSetMode.manual ? 'auto' : 'manual';
  }
  return null;
});
const frameTone = computed(() => {
  if (failed.value) {
    return 'error';
  }
  return currentMode.value === 'manual' || props.view.paused ? 'warning' : 'accent';
});

const badge = computed<{ state: 'live' | 'warning' | 'error' | 'offline'; label: string }>(() => {
  if (failed.value) {
    return { state: 'error', label: t('studio.director.mode.failed') };
  }
  if (props.view.paused) {
    return { state: 'warning', label: t('studio.director.mode.paused') };
  }
  switch (currentMode.value) {
    case 'auto':
      return { state: 'live', label: t('studio.director.mode.auto') };
    case 'manual':
      return { state: 'warning', label: t('studio.director.mode.manual') };
    default:
      return { state: 'offline', label: t('studio.director.mode.unavailable') };
  }
});

const STATUS_KEYS: Record<string, string> = {
  offline: 'offline',
  incompatible: 'incompatible',
  'no-director': 'noDirector',
  'not-loaded': 'notLoaded',
  'other-project': 'otherProject',
  'no-scenes': 'noScenes',
  failed: 'failed',
};
const statusText = computed(() => {
  const key = STATUS_KEYS[props.view.status];
  return key ? t(`studio.director.status.${key}`, { version: props.bridgeVersion ?? '?' }) : '';
});

const sceneTitle = computed(() => {
  const program = props.view.program;
  if (!program) {
    return t('studio.director.program.none');
  }
  return program.name ?? t('studio.director.program.unknownScene');
});

const duration = (seconds: number) =>
  seconds < 60
    ? t('studio.director.program.seconds', { s: seconds })
    : t('studio.director.program.minutes', { m: Math.floor(seconds / 60), s: String(seconds % 60).padStart(2, '0') });

const programCaption = computed(() => {
  const program = props.view.program;
  if (!program) {
    return '';
  }
  const parts = [program.onAir ? t('studio.director.program.onAir') : t('studio.director.program.onProgram')];
  if (program.shot) {
    parts.push(t(`studio.plan.shot.${program.shot}`));
  }
  if (program.seconds !== null) {
    parts.push(duration(program.seconds));
  }
  return parts.join(' · ');
});

const minShotSeconds = computed(() =>
  new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    props.view.limits.minShotMs / 1000,
  ),
);

const reasonText = (reason: DirectorReason): string => {
  switch (reason.key) {
    case 'speaker':
      return reason.camera
        ? t('studio.director.reason.speakerCamera', { person: reason.person, camera: reason.camera })
        : t('studio.director.reason.speaker', { person: reason.person });
    case 'cameraOccluded':
      return t('studio.director.reason.cameraOccluded', { camera: reason.camera });
    case 'faceMissing':
      return t('studio.director.reason.faceMissing', { camera: reason.camera });
    case 'operatorPick':
      return t('studio.director.reason.operatorPick', { seconds: minShotSeconds.value });
    default:
      return t(`studio.director.reason.${reason.key}`);
  }
};
const reason = computed(() => {
  if (props.view.status === 'no-scenes') {
    return t('studio.director.status.noScenes');
  }
  return props.view.reason ? reasonText(props.view.reason) : '';
});

const modes = ['auto', 'manual'] as const;
/** `aria-disabled`, not `disabled`: a pressed button that turns inert would drop the keyboard focus. */
const modeDisabled = (mode: DirectorMode) => !props.view.canSetMode[mode] || props.pending !== null;
const chooseMode = (mode: DirectorMode) => {
  // "Back to auto" asks for `auto` while the director is in it, so it is not behind `canSetMode`.
  const allowed = mode === 'auto' && props.view.canResume ? props.pending === null : !modeDisabled(mode);
  if (allowed) {
    emit('setMode', mode);
  }
};
const modeClass = (mode: DirectorMode) => {
  const active = currentMode.value === mode;
  return cn(
    planSegmentClass(active),
    'flex-none',
    active && mode === 'manual' && 'border-warning text-warning',
    !active && modeDisabled(mode) && 'cursor-not-allowed border-dashed hover:border-line hover:text-on-surface-dim',
  );
};

const score = computed(
  () => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
);
const ruleName = (rule: string) =>
  (DIRECTOR_RULES as readonly string[]).includes(rule) ? t(`studio.director.ruleShort.${rule}`) : rule;
const contributionsText = (contributions: { rule: string; value: number }[]) =>
  contributions.map((part) => `${ruleName(part.rule)} ${score.value.format(part.value)}`).join(' · ');
const limitsText = computed(() =>
  t('studio.director.scores.limits', {
    seconds: minShotSeconds.value,
    margin: score.value.format(props.view.limits.switchMargin),
  }),
);

const personWord = (state: string) =>
  ({
    speaking: t('studio.director.signals.speaking'),
    silent: t('studio.director.signals.silent'),
    'no-microphone': t('studio.director.signals.noMicrophone'),
    'no-signal': t('studio.director.signals.noSignal'),
  })[state];
</script>

<template>
  <section
    :aria-label="t('studio.director.title')"
    class="gap-md flex flex-wrap"
  >
    <BaseFrame
      active
      corners="diagonal"
      :tone="frameTone"
      class="p-md gap-x-sm flex flex-[1_1_26rem] flex-col"
    >
      <div class="gap-sm flex items-center justify-between">
        <span :class="planLabelClass">{{ t('studio.director.title') }}</span>
        <BaseStatusBadge
          live
          :state="badge.state"
          :label="badge.label"
        />
      </div>
      <template v-if="shown">
        <h3 class="text-title text-on-surface truncate font-light">{{ sceneTitle }}</h3>
        <span
          v-if="programCaption"
          :class="planLabelClass"
        >
          {{ programCaption }}
        </span>
        <p class="text-body-sm text-on-surface">{{ reason }}</p>
        <button
          v-if="view.canResume"
          type="button"
          :class="cn(planButtonClass, 'self-start', pending !== null && 'cursor-not-allowed border-dashed')"
          :title="t('studio.director.resumeTitle')"
          :aria-disabled="pending !== null"
          data-director-resume
          @click="chooseMode('auto')"
        >
          {{ t('studio.director.resume') }}
        </button>
      </template>
      <p
        v-else
        class="text-body-sm"
        :class="failed ? 'text-error' : 'text-on-surface-dim'"
      >
        {{ statusText }}
      </p>
      <div
        role="group"
        :aria-label="t('studio.director.mode.group')"
        class="gap-xxx-sm flex"
      >
        <button
          v-for="mode in modes"
          :key="mode"
          type="button"
          :class="modeClass(mode)"
          :aria-pressed="currentMode === mode"
          :aria-disabled="modeDisabled(mode)"
          @click="chooseMode(mode)"
        >
          {{ t(`studio.director.mode.${mode}`) }}
        </button>
      </div>
      <p
        v-if="modeFailed"
        role="alert"
        class="text-body-x-sm text-error"
      >
        {{ t('studio.director.status.modeFailed') }}
      </p>
    </BaseFrame>

    <BaseFrame
      v-if="shown"
      class="p-md gap-xxx-sm flex flex-[1_1_26rem] flex-col"
    >
      <span :class="planLabelClass">{{ t('studio.director.signals.title') }}</span>
      <p
        v-if="view.people.length === 0"
        :class="planCaptionClass"
      >
        {{ t('studio.director.signals.noPeople') }}
      </p>
      <div
        v-for="person in view.people"
        :key="person.personId"
        class="gap-x-sm text-body-sm flex min-h-[2.4rem] items-center"
      >
        <span class="w-[7.6rem] shrink-0 truncate">{{ person.name }}</span>
        <StudioDirectorSegments
          :lit="person.lit"
          :tone="person.state === 'speaking' ? 'accent' : 'dim'"
        />
        <span :class="cn(planLabelClass, person.state === 'speaking' && 'text-accent')">
          {{ personWord(person.state) }}
        </span>
      </div>
      <div
        v-for="camera in view.cameras"
        :key="camera.cameraId"
        class="gap-x-sm text-body-sm flex min-h-[2.4rem] items-center"
      >
        <span class="w-[7.6rem] shrink-0 truncate">{{ camera.name }}</span>
        <span class="flex-1" />
        <span
          :class="
            cn(
              planLabelClass,
              'w-[9.6rem] shrink-0 whitespace-nowrap text-right',
              camera.state === 'occluded' && 'text-warning',
            )
          "
        >
          {{ camera.state ? t(`studio.director.signals.${camera.state}`) : '' }}
        </span>
        <span
          :class="
            cn(
              planLabelClass,
              'w-[13rem] shrink-0 whitespace-nowrap text-right',
              camera.face === 'missing' && 'text-warning',
            )
          "
        >
          {{
            camera.face
              ? t(
                  camera.face === 'missing'
                    ? 'studio.director.signals.faceMissing'
                    : 'studio.director.signals.faceVisible',
                )
              : ''
          }}
        </span>
      </div>
    </BaseFrame>

    <BaseFrame
      v-if="scoresShown"
      class="p-md gap-xxx-sm flex flex-[1_1_26rem] flex-col"
    >
      <span :class="planLabelClass">{{ t('studio.director.scores.title') }}</span>
      <p
        v-if="view.scores.length === 0"
        :class="planCaptionClass"
      >
        {{ t('studio.director.scores.empty') }}
      </p>
      <div
        v-for="row in view.scores"
        :key="row.sceneId"
        class="flex flex-col"
      >
        <div class="gap-x-sm text-body-sm flex min-h-[2.4rem] items-center">
          <span
            class="w-[7.6rem] shrink-0 truncate"
            :class="row.onProgram ? 'text-accent' : ''"
          >
            {{ row.name }}
          </span>
          <StudioDirectorSegments
            :lit="row.lit"
            :tone="row.onProgram ? 'accent' : 'dim'"
          />
          <span class="w-[4rem] text-right tabular-nums">{{ score.format(row.score) }}</span>
        </div>
        <span
          v-if="row.contributions.length > 0"
          :class="planCaptionClass"
        >
          {{ contributionsText(row.contributions) }}
        </span>
      </div>
      <p :class="[planCaptionClass, 'mt-xxx-sm']">{{ limitsText }}</p>
    </BaseFrame>
  </section>
</template>
