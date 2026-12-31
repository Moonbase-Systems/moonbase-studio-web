<script setup lang="ts">
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderProfileStore } from '../../store/commander-profile.store';
import { useCommanderRepairStore } from '../../store/commander-repair.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';
import CommanderLinkCheck from './CommanderLinkCheck.vue';
import CommanderSettingsForm from './CommanderSettingsForm.vue';

const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const editor = useCommanderEditor();
const profiles = useCommanderProfileStore();
const repair = useCommanderRepairStore();
const update = useCommanderUpdateStore();
const { disconnect } = useCommanderConnection();

const power = computed(() => commander.device?.power ?? null);
const rows = computed(() => {
  const { device } = commander;
  if (!device) {
    return [];
  }
  const now = power.value;
  return [
    { label: t('commander.device.firmware'), text: device.firmware },
    { label: t('commander.device.modules'), text: String(device.modules.length) },
    {
      label: t('commander.device.power'),
      text: now
        ? t('commander.device.watts', {
            state: t(`commander.device.state.${now.state}`),
            watts: Math.round(now.watts),
          })
        : t('commander.device.powerUnknown'),
    },
  ];
});

const cuts = computed(() => {
  const fault = commander.device?.edgeFault;
  const weak = power.value?.state === 'pd-required' || power.value?.state === 'pd-too-weak';
  // A weak supply alone has its own line.
  if (!power.value || (weak && !fault)) {
    return [];
  }
  const reason = t(`commander.edge.${fault ?? 'unknown'}`);
  return power.value.cutEdges.map((edge) => t(`commander.edge.${edge}`, { reason }));
});

const storage = computed(() => commander.device?.storage ?? null);
const kilobytes = (bytes: number) => Math.round(bytes / 1024);
const cleaning = ref(false);
const cleaned = ref<string | null>(null);

/** Pictures stay on the device when a key stops showing them, because another profile may still do. */
async function clean() {
  cleaning.value = true;
  const unused = await profiles.unusedPictures();
  const results = [];
  for (const id of unused ?? []) {
    results.push(await commander.deletePicture(id));
  }
  const failed = unused === null || results.some(({ ok }) => !ok);
  cleaned.value = failed ? t('commander.refusal.failed') : t('commander.storage.cleaned', { n: results.length });
  cleaning.value = false;
}
</script>

<template>
  <div class="gap-md flex flex-col">
    <dl class="gap-md flex flex-col">
      <div
        v-for="{ label, text } in rows"
        :key="label"
        class="gap-tiny flex flex-col"
      >
        <dt :class="planLabelClass">{{ label }}</dt>
        <dd class="text-body-sm text-on-surface">{{ text }}</dd>
      </div>
    </dl>
    <p
      v-if="power?.neededWatts"
      class="text-body-x-sm text-warning"
    >
      {{ t('commander.device.needs', { watts: power.neededWatts }) }}
    </p>
    <p
      v-for="cut in cuts"
      :key="cut"
      class="text-body-x-sm text-warning"
      role="status"
    >
      {{ cut }}
    </p>
    <p
      v-if="commander.device?.chainBroken"
      class="text-body-x-sm text-warning"
      role="status"
    >
      {{ t('commander.device.chainBroken') }}
    </p>
    <button
      type="button"
      :class="planButtonClass"
      data-commander-versions-open
      @click="editor.page.value = 'versions'"
    >
      {{ t('commander.versions.title') }}
    </button>
    <button
      type="button"
      :class="planButtonClass"
      data-commander-update-open
      @click="editor.guard(update.show)"
    >
      {{ t(update.running ? 'commander.update.running' : 'commander.update.title') }}
    </button>
    <button
      type="button"
      :class="planButtonClass"
      data-commander-start-open
      @click="editor.page.value = 'start'"
    >
      {{ t(access.resets === 'deck' ? 'commander.start.deckTitle' : 'commander.start.title') }}
    </button>
    <button
      v-if="repair.core"
      type="button"
      :class="planButtonClass"
      data-commander-repair-open
      @click="repair.show"
    >
      {{ t('commander.repair.title') }}
    </button>
    <CommanderSettingsForm />
    <div
      v-if="storage"
      class="border-line gap-xxx-sm pt-md flex flex-col border-t"
    >
      <span :class="planLabelClass">{{ t('commander.storage.title') }}</span>
      <p class="text-body-sm text-on-surface">
        {{ t('commander.storage.state', { n: storage.files.length, free: kilobytes(storage.freeBytes) }) }}
      </p>
      <button
        type="button"
        :class="planButtonClass"
        :disabled="cleaning || storage.files.length === 0"
        @click="clean"
      >
        {{ t('commander.storage.clean') }}
      </button>
      <p
        v-if="cleaned"
        :class="planCaptionClass"
        role="status"
      >
        {{ cleaned }}
      </p>
    </div>
    <CommanderLinkCheck />
    <button
      type="button"
      :class="planButtonClass"
      data-commander-disconnect
      @click="editor.guard(disconnect)"
    >
      {{ t('commander.connect.disconnect') }}
    </button>
  </div>
</template>
