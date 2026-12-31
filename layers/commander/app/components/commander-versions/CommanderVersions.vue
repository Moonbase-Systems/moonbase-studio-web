<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';

import { cn } from '~/utils/index';

import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
  planRowClass,
  planTabClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useBridgeConnectionStore } from '../../../../studio/app/store/bridge-connection.store';
import { extraText, logEntries, placeText, versionReport } from '../../application/commander-version-report';
import { buildText, commonFirmware, serialText, versionRows } from '../../application/commander-versions';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';
import CommanderGoBack from './CommanderGoBack.vue';
import CommanderVersionPicture from './CommanderVersionPicture.vue';
import CommanderVersionTable from './CommanderVersionTable.vue';
import { stateOf, stateTone } from './version-state';

/** The programs of the whole set: what runs where, and what is due for an update. */
const { t, locale } = useI18n();
const commander = useCommanderStore();
const update = useCommanderUpdateStore();
const editor = useCommanderEditor();
const bridge = useBridgeConnectionStore();
const { studioVersion } = useRuntimeConfig().public;

// The versions come by themselves. The log and the cell do not.
onMounted(commander.refreshVersions);

const device = computed(() => commander.device);
const rows = computed(() => (device.value ? versionRows(device.value) : []));
const due = computed(() => rows.value.filter((row) => row.due));
const known = computed(() => device.value?.versions != null);
const common = computed(() => (due.value.length > 0 ? commonFirmware(rows.value) : null));

const picked = ref('');
/** The choice of the person, else the first module that is due, else `core`. */
const current = computed(
  () =>
    rows.value.find(({ module }) => module.uid === picked.value) ??
    due.value[0] ??
    rows.value.find(({ module }) => module.type === 'core') ??
    rows.value[0],
);
const selected = computed({
  get: () => current.value?.module.uid ?? '',
  set: (uid: string) => (picked.value = uid),
});

type Row = (typeof rows.value)[number];
const placeOf = (row: Row) => placeText(row, t);
const extraOf = (row: Row) => extraText(row, device.value?.batteries ?? {}, t);
const nameOf = (row: Row) =>
  [
    t(`commander.module.${row.module.type}`),
    placeOf(row),
    row.firmware,
    t(`commander.versions.state.${stateOf(row)}`),
  ].join(', ');

const headline = computed(() =>
  !known.value
    ? t('commander.versions.headline.unknown')
    : due.value.length > 0
      ? t('commander.versions.headline.due', { n: due.value.length })
      : t('commander.versions.headline.current'),
);

const details = computed(() => {
  const row = current.value;
  if (!row) {
    return [];
  }
  const { version, module, firmware, needed } = row;
  return [
    {
      label: t('commander.versions.version'),
      text: row.due && needed ? `${firmware} → ${needed}` : firmware,
      tone: row.due ? 'text-warning' : 'text-on-surface',
    },
    ...(version?.build ? [{ label: t('commander.versions.build'), text: buildText(version.build) }] : []),
    ...(module.board > 0 ? [{ label: t('commander.versions.board'), text: `rev${module.board}` }] : []),
    ...(extraOf(row) ? [{ label: t('commander.versions.extraTitle'), text: extraOf(row) }] : []),
  ];
});

/** The program in the other copy of the core. An older firmware cannot start it for Studio. */
const previous = computed(() => {
  const now = device.value;
  return now?.versions?.modules.find(({ uid }) => uid === now.uid)?.previous ?? null;
});
const goesBackTo = computed(() =>
  current.value?.module.type === 'core' && device.value?.features.includes('go-back') ? previous.value : null,
);

const footer = computed(() => {
  const now = device.value;
  if (!now) {
    return [];
  }
  return [
    `SN ${serialText(now.uid)}`,
    t('commander.versions.protocol', { version: `${now.protocol}.0` }),
    ...(previous.value ? [t('commander.versions.previous', { version: previous.value })] : []),
  ];
});
const programs = computed(() => ({ studio: studioVersion, bridge: bridge.bridgeVersion }));
const readAt = computed(() => {
  const at = device.value?.versions?.readAt;
  return at === undefined ? null : new Date(at).toLocaleTimeString(locale.value, { hour12: false });
});

/** An older firmware has no log. */
const log = computed(() => (device.value?.log ? logEntries(device.value.log, t) : null));
const tabs = computed(() => (log.value ? (['set', 'table', 'log'] as const) : (['set', 'table'] as const)));

const copied = ref<'done' | 'failed' | null>(null);
async function copyReport() {
  if (!device.value) {
    return;
  }
  try {
    await navigator.clipboard.writeText(versionReport(device.value, programs.value, t));
    copied.value = 'done';
  } catch {
    copied.value = 'failed';
  }
}
</script>

<template>
  <section
    class="gap-x-lg p-x-lg mx-auto flex min-h-0 w-full max-w-[128rem] flex-1 flex-col overflow-y-auto"
    :aria-label="t('commander.versions.title')"
    data-commander-versions
  >
    <header class="gap-x-sm flex flex-wrap items-end">
      <div class="mr-auto">
        <p :class="planLabelClass">{{ t('commander.versions.caption') }}</p>
        <h2 class="text-title text-on-surface font-light">{{ t('commander.versions.title') }}</h2>
      </div>
      <p
        v-if="copied"
        class="text-body-sm self-center"
        :class="copied === 'done' ? 'text-on-surface-dim' : 'text-error'"
        role="status"
      >
        {{ t(copied === 'done' ? 'commander.versions.copied' : 'commander.versions.copyFailed') }}
      </p>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-version-report
        @click="copyReport"
      >
        {{ t('commander.versions.copyReport') }}
      </button>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-licences-open
        @click="editor.page.value = 'licences'"
      >
        {{ t('commander.licences.title') }}
      </button>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-versions-close
        @click="editor.page.value = null"
      >
        {{ t('commander.versions.close') }}
      </button>
    </header>

    <p
      class="gap-x-sm flex flex-wrap items-baseline"
      role="status"
    >
      <span
        class="text-title font-light"
        :class="due.length > 0 ? 'text-warning' : 'text-on-surface'"
      >
        {{ headline }}
      </span>
      <span
        v-if="common"
        class="text-body-sm text-on-surface-dim"
      >
        {{ t('commander.versions.others', { version: common }) }}
      </span>
    </p>

    <TabsRoot
      default-value="set"
      class="gap-x-lg flex flex-col"
    >
      <div class="border-line flex items-center border-b">
        <TabsList
          class="flex"
          :aria-label="t('commander.versions.tab.label')"
        >
          <TabsTrigger
            v-for="tab in tabs"
            :key="tab"
            :value="tab"
            :class="planTabClass"
            class="px-x-sm whitespace-nowrap"
            :data-commander-version-tab="tab"
          >
            {{ t(`commander.versions.tab.${tab}`) }}
          </TabsTrigger>
        </TabsList>
        <span
          v-if="readAt"
          :class="planLabelClass"
          class="ml-auto tabular-nums"
        >
          {{ t('commander.versions.read', { time: readAt }) }}
        </span>
      </div>

      <TabsContent
        value="set"
        class="gap-x-lg flex flex-col outline-none data-[state=inactive]:hidden"
      >
        <div class="gap-xxxx-lg grid items-center lg:grid-cols-2">
          <CommanderVersionPicture
            v-model="selected"
            :rows="rows"
            :name-of="nameOf"
          />
          <ul class="border-line flex flex-col border-t">
            <li
              v-for="row in rows"
              :key="row.module.uid"
              class="border-line border-b"
            >
              <button
                type="button"
                :class="planRowClass(false)"
                :aria-pressed="selected === row.module.uid"
                :data-commander-version-row="row.module.type"
                @click="selected = row.module.uid"
              >
                <span
                  class="text-body-md"
                  :class="row.due ? 'text-warning' : 'text-on-surface'"
                >
                  {{ t(`commander.module.${row.module.type}`) }}
                </span>
                <span class="text-body-x-sm text-on-surface-dim mr-auto">{{ placeOf(row) }}</span>
                <span
                  class="text-body-x-sm"
                  :class="stateTone(row)"
                >
                  {{ t(`commander.versions.state.${stateOf(row)}`) }}
                </span>
                <span
                  class="text-body-md w-xxxx-huge text-right tabular-nums"
                  :class="row.due ? 'text-warning' : 'text-on-surface'"
                >
                  {{ row.firmware }}
                </span>
              </button>
            </li>
          </ul>
        </div>

        <div
          v-if="current"
          class="border-line gap-xx-lg p-md relative flex flex-wrap items-center border"
          aria-live="polite"
          data-commander-version-details
        >
          <BaseFrameBrackets
            corners="all"
            :tone="current.due ? 'warning' : 'accent'"
          />
          <div>
            <p
              :class="planLabelClass"
              class="whitespace-nowrap"
            >
              {{ placeOf(current) }}
            </p>
            <h3 class="text-numeric-md text-on-surface font-light">
              {{ t(`commander.module.${current.module.type}`) }}
            </h3>
          </div>
          <dl class="gap-xx-lg flex flex-wrap">
            <div
              v-for="{ label, text, tone } in details"
              :key="label"
            >
              <dt :class="planLabelClass">{{ label }}</dt>
              <dd
                class="text-numeric-md font-light tabular-nums"
                :class="tone ?? 'text-on-surface'"
              >
                {{ text }}
              </dd>
            </div>
          </dl>
          <p class="text-body-sm text-on-surface-dim min-w-0 flex-1 basis-[16rem]">
            {{ t(`commander.versions.status.${stateOf(current)}`) }}
          </p>
          <button
            v-if="current.due !== false"
            type="button"
            :class="cn(planButtonClass, 'border-accent text-accent')"
            data-commander-version-update
            @click="editor.guard(update.show)"
          >
            {{ t('commander.versions.update') }}
          </button>
          <CommanderGoBack
            v-if="goesBackTo"
            :version="goesBackTo"
          />
        </div>
      </TabsContent>

      <TabsContent
        value="table"
        class="outline-none data-[state=inactive]:hidden"
      >
        <CommanderVersionTable
          :rows="rows"
          :place-of="placeOf"
          :extra-of="extraOf"
        />
      </TabsContent>

      <TabsContent
        v-if="log"
        value="log"
        class="gap-x-sm flex flex-col outline-none data-[state=inactive]:hidden"
        data-commander-log
      >
        <dl class="border-line border-t">
          <div
            v-for="{ label, value, day } in log"
            :key="label"
            class="border-line gap-x-sm h-row flex items-center justify-between border-b"
          >
            <dt class="text-body-sm text-on-surface-dim">{{ label }}</dt>
            <dd class="text-body-md text-on-surface tabular-nums">
              {{ day ? `${value} · ${day}` : value }}
            </dd>
          </div>
        </dl>
        <p :class="planCaptionClass">{{ t('commander.versions.log.about') }}</p>
      </TabsContent>
    </TabsRoot>

    <footer class="text-body-x-sm text-on-surface-dim gap-xxxx-lg flex flex-wrap tabular-nums">
      <span
        v-for="text in footer"
        :key="text"
      >
        {{ text }}
      </span>
      <span class="ml-auto">
        {{ `Studio ${programs.studio}${programs.bridge ? ` · Bridge ${programs.bridge}` : ''}` }}
      </span>
    </footer>
  </section>
</template>
