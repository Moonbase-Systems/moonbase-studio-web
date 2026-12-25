<script setup lang="ts">
import { planButtonClass, planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { useCommanderStore } from '../../store/commander.store';

const { t } = useI18n();
const commander = useCommanderStore();
const editor = useCommanderEditor();
const { disconnect } = useCommanderConnection();

const power = computed(() => commander.device?.power ?? null);
const rows = computed(() => {
  const { device } = commander;
  if (!device) {
    return [];
  }
  const now = power.value;
  return [
    { label: t('commander.device.name'), text: device.name },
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
      v-if="commander.device?.chainBroken"
      class="text-body-x-sm text-warning"
      role="status"
    >
      {{ t('commander.device.chainBroken') }}
    </p>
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
