<script setup lang="ts">
import { cn } from '~/utils/index';

import { directorBarView, type DirectorRuleId, pickKeepsAuto } from '../../application/director-bar-view';
import { FACE_PACKAGE_ID, faceAnalysisReady, facePackageView } from '../../application/director-modules-view';
import {
  parseDecimal,
  ruleSetting,
  SWITCHING_FIELDS,
  switchingChange,
  switchingValue,
  withRule,
} from '../../application/director-settings-view';
import { useDirector } from '../../composables/useDirector';
import { directorSettingsOf } from '../../models/studio.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planSegmentClass } from '../studio-plan/studio-plan-classes';
import { optionBoxClass, optionGroupClass } from './studio-option-classes';

const { t, locale } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const { availability, state, programSceneId, pending, modeFailed, setMode, isPreview } = useDirector();

const settings = computed(() => (store.project ? directorSettingsOf(store.project) : null));

const view = computed(() =>
  store.project
    ? directorBarView({
        availability: availability.value,
        state: state.value,
        project: store.project,
        programSceneId: programSceneId.value,
        onAir: false,
        nowMs: 0,
      })
    : null,
);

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
  const key = view.value ? STATUS_KEYS[view.value.status] : undefined;
  return key ? t(`studio.director.status.${key}`, { version: bridge.bridgeVersion ?? '?' }) : '';
});

const currentMode = computed(() => {
  const status = view.value?.status;
  if (status === 'auto' || status === 'manual') {
    return status;
  }
  if (status === 'no-scenes') {
    return view.value!.canSetMode.manual ? 'auto' : 'manual';
  }
  return null;
});
const modes = ['auto', 'manual'] as const;
const modeDisabled = (mode: 'auto' | 'manual') => !view.value?.canSetMode[mode] || pending.value !== null;
const modeClass = (mode: 'auto' | 'manual') => {
  const active = currentMode.value === mode;
  return cn(
    planSegmentClass(active),
    'flex-none',
    active && mode === 'manual' && 'border-warning text-warning',
    !active && modeDisabled(mode) && 'cursor-not-allowed border-dashed hover:border-line hover:text-on-surface-dim',
  );
};
const chooseMode = (mode: 'auto' | 'manual') => {
  if (!modeDisabled(mode)) {
    void setMode(mode);
  }
};

type AnalysisRow =
  | { kind: 'rule'; id: DirectorRuleId; typeKey: 'builtin' | 'rule' }
  | { kind: 'package'; id: 'face'; typeKey: 'builtin' | 'package' };
const ROWS: AnalysisRow[] = [
  { kind: 'rule', id: 'speaker', typeKey: 'builtin' },
  { kind: 'rule', id: 'shot', typeKey: 'rule' },
  { kind: 'rule', id: 'occlusion', typeKey: 'builtin' },
  { kind: 'package', id: 'face', typeKey: 'package' },
  { kind: 'rule', id: 'priority', typeKey: 'rule' },
];
const WEIGHTS = [1, 2, 3, 4, 5] as const;

const faceReady = computed(() => isPreview || faceAnalysisReady(bridge.directorModules));
const facePackage = computed(() => facePackageView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules));
const packageSize = computed(() => {
  const bytes = facePackage.value.sizeBytes;
  return bytes === null
    ? null
    : new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(bytes / 1_000_000);
});
const packageStateText = computed(() => {
  const { status, percent } = facePackage.value;
  const key = status === 'ready-no-analysis' ? 'readyNoAnalysis' : status;
  return status === 'failed' ? '' : t(`studio.options.director.packages.state.${key}`, { percent: percent ?? 0 });
});
const packageErrorText = computed(() => {
  const { errorKey } = facePackage.value;
  return errorKey
    ? t('studio.options.director.packages.failed', { error: t(`studio.options.director.packages.errors.${errorKey}`) })
    : '';
});
const packageStateIsSentence = computed(() =>
  ['ready-no-analysis', 'offline', 'unavailable', 'waiting'].includes(facePackage.value.status),
);
const installing = ref(false);
const installRefused = ref(false);
const installFace = async () => {
  if (!facePackage.value.canInstall || installing.value) {
    return;
  }
  installing.value = true;
  installRefused.value = false;
  const result = await bridge.installDirectorModule(FACE_PACKAGE_ID);
  installing.value = false;
  installRefused.value = !result.ok;
};

const setWeight = (id: DirectorRuleId, weight: number) => {
  if (settings.value) {
    store.updateDirectorSettings({ analyses: withRule(settings.value, id, { weight }) });
  }
};
const toggleRule = (id: DirectorRuleId) => {
  if (settings.value) {
    store.updateDirectorSettings({
      analyses: withRule(settings.value, id, { enabled: !ruleSetting(settings.value, id).enabled }),
    });
  }
};

const format = (field: (typeof SWITCHING_FIELDS)[number], value: number) =>
  new Intl.NumberFormat(locale.value, {
    minimumFractionDigits: field.digits,
    maximumFractionDigits: field.digits,
    useGrouping: false,
  }).format(value);
const shownValue = (field: (typeof SWITCHING_FIELDS)[number]) =>
  settings.value ? format(field, switchingValue(settings.value, field.id)) : '';

/** Writes the typed value, then puts the stored one back in the box, also when nothing changed. */
const onSwitchingChange = (field: (typeof SWITCHING_FIELDS)[number], event: Event) => {
  const input = event.target as HTMLInputElement;
  const typed = parseDecimal(input.value);
  if (typed !== null) {
    store.updateDirectorSettings(switchingChange(field.id, typed));
  }
  input.value = shownValue(field);
};
</script>

<template>
  <p
    v-if="!settings || !view"
    class="text-body-sm text-on-surface-dim max-w-[56rem] font-sans"
  >
    {{ t('studio.options.director.noProject') }}
  </p>
  <div
    v-else
    class="gap-lg flex flex-col"
  >
    <div class="gap-xxx-sm flex flex-col">
      <p :class="optionGroupClass">{{ t('studio.options.director.mode.group') }}</p>
      <div class="gap-md flex max-w-[56rem] items-center justify-between">
        <span class="text-body-sm text-on-surface">{{ t('studio.options.director.mode.title') }}</span>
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
      </div>
      <p class="text-body-sm text-on-surface-dim max-w-[56rem]">
        {{
          t(
            pickKeepsAuto(bridge.state)
              ? 'studio.options.director.mode.hintKeepsAuto'
              : 'studio.options.director.mode.hint',
          )
        }}
      </p>
      <p
        v-if="statusText"
        class="text-body-sm max-w-[56rem]"
        :class="view.status === 'failed' ? 'text-error' : 'text-on-surface-dim'"
      >
        {{ statusText }}
      </p>
      <p
        v-if="modeFailed"
        role="alert"
        class="text-body-x-sm text-error"
      >
        {{ t('studio.director.status.modeFailed') }}
      </p>
    </div>

    <div class="gap-xxx-sm flex flex-col">
      <p :class="optionGroupClass">{{ t('studio.options.director.analyses.group') }}</p>
      <ul class="flex flex-col">
        <li
          v-for="row in ROWS"
          :key="row.id"
          class="gap-md border-line py-x-sm grid max-w-[72rem] grid-cols-[minmax(0,1fr)_9.6rem_12rem_4.8rem_11rem] items-center border-b"
        >
          <template v-if="row.kind === 'rule' || faceReady">
            <span class="text-body-sm text-on-surface">{{ t(`studio.director.rules.${row.id}`) }}</span>
            <span :class="optionGroupClass">{{ t(`studio.options.director.analyses.kind.${row.typeKey}`) }}</span>
            <div class="gap-xxx-sm flex">
              <button
                v-for="value in WEIGHTS"
                :key="value"
                type="button"
                class="h-row focus-visible:ring-accent flex flex-1 items-center outline-none focus-visible:ring-2"
                :aria-label="
                  t('studio.options.director.analyses.weightSegment', {
                    rule: t(`studio.director.rules.${row.id}`),
                    value,
                  })
                "
                :aria-pressed="value === ruleSetting(settings, row.id).weight"
                :disabled="!ruleSetting(settings, row.id).enabled"
                @click="setWeight(row.id, value)"
              >
                <span
                  class="h-xxx-sm w-full"
                  :class="
                    value <= ruleSetting(settings, row.id).weight
                      ? ruleSetting(settings, row.id).enabled
                        ? 'bg-accent'
                        : 'bg-on-surface-dim'
                      : 'bg-surface-container-high'
                  "
                />
              </button>
            </div>
            <span class="text-label text-on-surface font-mono tabular-nums">
              {{ t('studio.options.director.analyses.weight', { value: ruleSetting(settings, row.id).weight }) }}
            </span>
            <button
              type="button"
              class="focus-visible:ring-accent justify-self-start outline-none focus-visible:ring-2"
              :aria-pressed="ruleSetting(settings, row.id).enabled"
              :aria-label="t('studio.options.director.analyses.toggle', { rule: t(`studio.director.rules.${row.id}`) })"
              @click="toggleRule(row.id)"
            >
              <BaseStatusBadge
                :state="ruleSetting(settings, row.id).enabled ? 'ok' : 'offline'"
                :label="
                  ruleSetting(settings, row.id).enabled
                    ? t('studio.options.director.analyses.on')
                    : t('studio.options.director.analyses.off')
                "
              />
            </button>
          </template>
          <template v-else>
            <span class="text-body-sm text-on-surface-dim">{{ t(`studio.director.rules.${row.id}`) }}</span>
            <span class="text-label text-on-surface-dim font-mono uppercase">
              {{ t(`studio.options.director.analyses.kind.${row.typeKey}`) }}
            </span>
            <span :class="cn(optionGroupClass, 'col-span-3 whitespace-nowrap')">
              {{
                t(
                  facePackage.status === 'ready-no-analysis'
                    ? 'studio.options.director.analyses.packageLater'
                    : 'studio.options.director.analyses.needsPackage',
                )
              }}
            </span>
          </template>
        </li>
      </ul>
      <p class="text-body-sm text-on-surface-dim max-w-[72rem]">{{ t('studio.options.director.analyses.hint') }}</p>
    </div>

    <div class="gap-xxx-sm flex flex-col">
      <p :class="optionGroupClass">{{ t('studio.options.director.switching.group') }}</p>
      <div class="gap-md grid max-w-[72rem] grid-cols-2 items-end xl:grid-cols-4">
        <div
          v-for="field in SWITCHING_FIELDS"
          :key="field.id"
          class="gap-xxx-sm flex flex-col"
        >
          <label
            :class="optionGroupClass"
            :for="`studio-director-${field.id}`"
          >
            {{ t(`studio.options.director.switching.${field.id}`) }}
          </label>
          <span :class="cn(optionBoxClass, 'focus-within:border-accent flex-none')">
            <input
              :id="`studio-director-${field.id}`"
              type="text"
              inputmode="decimal"
              class="min-w-0 flex-1 bg-transparent tabular-nums outline-none"
              :value="shownValue(field)"
              @change="onSwitchingChange(field, $event)"
            />
            <span
              v-if="field.unit"
              class="text-label text-on-surface-dim font-mono"
            >
              {{ field.unit }}
            </span>
          </span>
        </div>
      </div>
      <p class="text-body-sm text-on-surface-dim max-w-[72rem]">{{ t('studio.options.director.switching.hint') }}</p>
    </div>

    <div class="gap-xxx-sm flex flex-col">
      <p :class="optionGroupClass">{{ t('studio.options.director.packages.group') }}</p>
      <div class="gap-md border-line py-x-sm flex max-w-[72rem] items-center justify-between border-b">
        <div class="gap-xxx-sm flex shrink-0 flex-col">
          <span class="text-body-sm text-on-surface">{{ t('studio.options.director.packages.face') }}</span>
          <span
            v-if="packageSize !== null"
            class="text-body-x-sm text-on-surface-dim"
          >
            {{ t('studio.options.director.packages.size', { size: packageSize }) }}
          </span>
        </div>
        <div class="gap-md flex items-center">
          <div
            v-if="facePackage.status === 'downloading'"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="facePackage.percent ?? 0"
            :aria-label="
              t('studio.options.director.packages.progressLabel', { name: t('studio.options.director.packages.face') })
            "
            class="bg-surface-container-high h-xxx-sm w-[12rem]"
          >
            <div
              class="bg-accent h-full"
              :style="{ width: `${facePackage.percent ?? 0}%` }"
            />
          </div>
          <span
            v-if="packageStateText"
            :class="packageStateIsSentence ? 'text-body-sm text-on-surface-dim text-right' : optionGroupClass"
          >
            {{ packageStateText }}
          </span>
          <button
            v-if="facePackage.status === 'missing' || facePackage.status === 'failed'"
            type="button"
            :class="cn(planSegmentClass(false), 'flex-none')"
            :disabled="!facePackage.canInstall || installing"
            @click="installFace"
          >
            {{
              t(
                facePackage.status === 'failed'
                  ? 'studio.options.director.packages.retry'
                  : 'studio.options.director.packages.download',
              )
            }}
          </button>
        </div>
      </div>
      <p
        v-if="packageErrorText"
        role="alert"
        class="text-body-x-sm text-error"
      >
        {{ packageErrorText }}
      </p>
      <p
        v-if="installRefused"
        role="alert"
        class="text-body-x-sm text-error"
      >
        {{ t('studio.options.director.packages.refused') }}
      </p>
      <p class="text-body-sm text-on-surface-dim max-w-[72rem]">
        {{
          packageSize !== null
            ? t('studio.options.director.packages.hint', { size: packageSize })
            : t('studio.options.director.packages.hintNoSize')
        }}
      </p>
    </div>
  </div>
</template>
