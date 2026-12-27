<script setup lang="ts">
import { cn } from '~/utils/index';

import { directorBarView, type DirectorRuleId } from '../../application/director-bar-view';
import { faceAnalysisReady, facePackageView } from '../../application/director-modules-view';
import {
  parseDecimal,
  ruleSetting,
  SWITCHING_FIELDS,
  switchingChange,
  switchingValue,
  withRule,
} from '../../application/director-settings-view';
import { DIRECTOR_TAB_ROWS, directorNoticeKey, faceRowView } from '../../application/director-tab-view';
import { useDirector } from '../../composables/useDirector';
import { directorSettingsOf } from '../../models/studio.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { optionBoxClass } from '../studio-top-bar/studio-option-classes';
import { planButtonClass, planCaptionClass, planLabelClass } from './studio-plan-classes';
import { requestPackagesFocus } from './studio-plan-panel-focus';

// The contract for part K3: "Download" of the face analysis opens the Packages tab.
const emit = defineEmits<{ openPackages: [] }>();

const { t, locale } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const { availability, state, programSceneId, isPreview } = useDirector();

const settings = computed(() => (store.project ? directorSettingsOf(store.project) : null));
const status = computed(() =>
  store.project
    ? directorBarView({
        availability: availability.value,
        state: state.value,
        project: store.project,
        programSceneId: programSceneId.value,
        onAir: false,
        nowMs: 0,
      }).status
    : null,
);
const noticeKey = computed(() => (status.value ? directorNoticeKey(status.value) : null));
const face = computed(() =>
  faceRowView(
    facePackageView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules),
    isPreview || faceAnalysisReady(bridge.directorModules),
  ),
);

const WEIGHTS = [1, 2, 3, 4, 5] as const;
const ruleName = (id: DirectorRuleId) => t(`studio.director.rules.${id}`);
const rowOn = (id: DirectorRuleId) =>
  settings.value !== null &&
  !(id === 'face' && face.value.kind === 'locked') &&
  ruleSetting(settings.value, id).enabled;
const weightOf = (id: DirectorRuleId) => (settings.value ? ruleSetting(settings.value, id).weight : 0);
const enabledOf = (id: DirectorRuleId) => (settings.value ? ruleSetting(settings.value, id).enabled : false);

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

const openPackages = () => {
  requestPackagesFocus();
  emit('openPackages');
};
</script>

<template>
  <p
    v-if="!settings"
    class="text-body-sm text-on-surface-dim"
    data-studio-plan-director-tab
  >
    {{ t('studio.plan.panel.director.noProject') }}
  </p>
  <div
    v-else
    class="gap-md flex flex-col"
    data-studio-plan-director-tab
  >
    <h2 class="text-title text-on-surface font-light">{{ t('studio.plan.panel.director.title') }}</h2>
    <p :class="planCaptionClass">{{ t('studio.plan.panel.director.intro') }}</p>
    <p
      v-if="noticeKey"
      class="text-body-sm"
      :class="noticeKey === 'failed' ? 'text-error' : 'text-on-surface-dim'"
    >
      {{ t(`studio.director.status.${noticeKey}`, { version: bridge.bridgeVersion ?? '?' }) }}
    </p>

    <BaseFrame
      as="section"
      aria-labelledby="studio-plan-director-analyses"
      class="p-md gap-tiny flex flex-col"
    >
      <h3
        id="studio-plan-director-analyses"
        :class="planLabelClass"
      >
        {{ t('studio.plan.panel.director.analyses.group') }}
      </h3>
      <ul class="flex flex-col">
        <li
          v-for="row in DIRECTOR_TAB_ROWS"
          :key="row.id"
          class="gap-tiny border-line py-xxx-sm flex flex-col border-t"
        >
          <div class="gap-xxx-sm flex items-baseline justify-between">
            <span
              class="text-body-sm min-w-0 truncate"
              :class="rowOn(row.id) ? 'text-on-surface' : 'text-on-surface-dim'"
            >
              {{ ruleName(row.id) }}
            </span>
            <span :class="planLabelClass">{{ t(`studio.plan.panel.director.analyses.kind.${row.kind}`) }}</span>
          </div>
          <div
            v-if="row.id !== 'face' || face.kind === 'weights'"
            class="gap-x-sm grid grid-cols-[minmax(0,1fr)_auto_auto] items-center"
          >
            <div
              role="group"
              :aria-label="t('studio.plan.panel.director.analyses.weightGroup', { rule: ruleName(row.id) })"
              class="gap-tiny flex"
            >
              <button
                v-for="value in WEIGHTS"
                :key="value"
                type="button"
                class="h-row focus-visible:ring-accent flex flex-1 items-center outline-none focus-visible:ring-2"
                :aria-label="t('studio.plan.panel.director.analyses.weightSegment', { rule: ruleName(row.id), value })"
                :aria-pressed="value === weightOf(row.id)"
                :disabled="!enabledOf(row.id)"
                @click="setWeight(row.id, value)"
              >
                <span
                  class="h-xxx-sm w-full"
                  :class="
                    value <= weightOf(row.id)
                      ? enabledOf(row.id)
                        ? 'bg-accent'
                        : 'bg-on-surface-dim'
                      : 'bg-surface-container-high'
                  "
                />
              </button>
            </div>
            <span class="text-label text-on-surface font-mono tabular-nums">
              {{ t('studio.plan.panel.director.analyses.weight', { value: weightOf(row.id) }) }}
            </span>
            <button
              type="button"
              class="focus-visible:ring-accent outline-none focus-visible:ring-2"
              :aria-pressed="enabledOf(row.id)"
              :aria-label="t('studio.plan.panel.director.analyses.toggle', { rule: ruleName(row.id) })"
              @click="toggleRule(row.id)"
            >
              <BaseStatusBadge
                :state="enabledOf(row.id) ? 'ok' : 'offline'"
                :label="
                  enabledOf(row.id)
                    ? t('studio.plan.panel.director.analyses.on')
                    : t('studio.plan.panel.director.analyses.off')
                "
              />
            </button>
          </div>
          <div
            v-else-if="face.kind === 'locked'"
            class="gap-x-sm flex items-center justify-between"
          >
            <span :class="planCaptionClass">
              {{ t(`studio.plan.panel.director.analyses.${face.note}`, { percent: face.percent ?? 0 }) }}
            </span>
            <button
              type="button"
              :class="planButtonClass"
              :aria-label="
                t(
                  face.action === 'download'
                    ? 'studio.plan.panel.director.analyses.downloadLabel'
                    : 'studio.plan.panel.director.analyses.openPackagesLabel',
                  { rule: ruleName(row.id) },
                )
              "
              @click="openPackages"
            >
              {{
                t(
                  face.action === 'download'
                    ? 'studio.plan.panel.director.analyses.download'
                    : 'studio.plan.panel.director.analyses.openPackages',
                )
              }}
            </button>
          </div>
        </li>
      </ul>
      <p :class="planCaptionClass">{{ t('studio.plan.panel.director.analyses.hint') }}</p>
    </BaseFrame>

    <BaseFrame
      as="section"
      aria-labelledby="studio-plan-director-switching"
      class="p-md gap-xxx-sm flex flex-col"
    >
      <h3
        id="studio-plan-director-switching"
        :class="planLabelClass"
      >
        {{ t('studio.plan.panel.director.switching.group') }}
      </h3>
      <div
        v-for="field in SWITCHING_FIELDS"
        :key="field.id"
        class="gap-x-sm flex items-center"
      >
        <label
          :for="`studio-plan-director-${field.id}`"
          class="text-body-sm text-on-surface min-w-0 flex-1"
        >
          {{ t(`studio.plan.panel.director.switching.${field.id}`) }}
        </label>
        <span :class="cn(optionBoxClass, 'focus-within:border-accent w-[12rem] flex-none')">
          <input
            :id="`studio-plan-director-${field.id}`"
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
      <p :class="planCaptionClass">{{ t('studio.plan.panel.director.switching.hint') }}</p>
    </BaseFrame>
  </div>
</template>
