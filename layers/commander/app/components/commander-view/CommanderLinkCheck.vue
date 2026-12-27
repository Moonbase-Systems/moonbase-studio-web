<script setup lang="ts">
import { planButtonClass, planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import type { CommanderDiagnostics } from '../../models/commander-device.domain';
import type { CommanderResult } from '../../models/commander-profile.domain';
import { useCommanderStore } from '../../store/commander.store';

/** How the link does now, on request. */
const { t } = useI18n();
const commander = useCommanderStore();
const result = shallowRef<CommanderResult<CommanderDiagnostics> | null>(null);
const busy = ref(false);

async function check() {
  busy.value = true;
  result.value = await commander.diagnose();
  busy.value = false;
}

const uptime = (seconds: number) =>
  t('commander.link.uptimeText', { h: Math.floor(seconds / 3600), min: Math.floor((seconds % 3600) / 60) });

const rows = computed(() => {
  if (!result.value?.ok) {
    return [];
  }
  const { latencyMs, uptimeSeconds, crcErrors, modules } = result.value.value;
  const nameOf = (uid: string) => {
    const module = commander.device?.modules.find((item) => item.uid === uid);
    const name = t(`commander.module.${module?.type ?? 'unknown'}`);
    return module?.edge ? `${name} ${t(`commander.link.${module.edge}`)} ${module.position}` : name;
  };
  return [
    { label: t('commander.link.latency'), text: `${latencyMs.toFixed(1)} ms`, bad: false },
    { label: t('commander.link.uptime'), text: uptime(uptimeSeconds), bad: false },
    { label: t('commander.link.errors'), text: String(crcErrors), bad: crcErrors > 0 },
    ...modules
      .filter((module) => module.crcErrors + module.retries > 0)
      .map((module) => ({
        label: nameOf(module.uid),
        text: t('commander.link.moduleErrors', { errors: module.crcErrors, retries: module.retries }),
        bad: true,
      })),
  ];
});
</script>

<template>
  <section class="border-line gap-x-sm pt-md flex flex-col border-t">
    <h3 :class="planLabelClass">{{ t('commander.link.title') }}</h3>
    <dl
      v-if="rows.length > 0"
      class="gap-xxx-sm flex flex-col"
      data-commander-link
    >
      <div
        v-for="{ label, text, bad } in rows"
        :key="label"
        class="gap-x-sm text-body-sm flex justify-between"
      >
        <dt class="text-on-surface-dim">{{ label }}</dt>
        <dd
          class="tabular-nums"
          :class="bad ? 'text-warning' : 'text-on-surface'"
        >
          {{ text }}
        </dd>
      </div>
    </dl>
    <p
      v-else-if="result && !result.ok"
      class="text-body-x-sm text-error"
      role="alert"
    >
      {{ t(`commander.refusal.${result.reason}`) }}
    </p>
    <button
      type="button"
      :class="planButtonClass"
      :disabled="busy"
      data-commander-check
      @click="check"
    >
      {{ t('commander.link.check') }}
    </button>
  </section>
</template>
