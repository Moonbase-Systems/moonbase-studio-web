<script setup lang="ts">
import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioPlanSelectField from '../../../../studio/app/components/studio-plan/StudioPlanSelectField.vue';
import { useStudioSessionStore } from '../../../../studio/app/store/studio-session.store';
import { ACTIONS } from '../../application/commander-actions';
import {
  findMapping,
  missingCameras,
  missingMappings,
  newAction,
  withTarget,
} from '../../application/commander-profile-edits';
import { targetChoices } from '../../application/commander-targets';
import type { CommanderAction } from '../../models/commander-profile.domain';
import { useCommanderProfileStore } from '../../store/commander-profile.store';

/** Scenes, channels and sounds the profile points at that are not in this project, each with a new one to pick. */
const { t } = useI18n();
const profiles = useCommanderProfileStore();
const studio = useStudioSessionStore();

const gone = computed(() => {
  const { draft } = profiles;
  const byTarget = new Map<string, { action: CommanderAction; labels: Set<string> }>();
  const put = (action: CommanderAction, label: string) => {
    const key = `${ACTIONS[action.kind].target}/${action.targetId}`;
    const group = byTarget.get(key) ?? { action, labels: new Set() };
    group.labels.add(label);
    byTarget.set(key, group);
  };
  for (const { action, label } of draft ? missingMappings(draft, studio.project) : []) {
    put(action, label || t(`commander.action.${action.kind}`));
  }
  for (const { control, page, label, sourceId } of draft ? missingCameras(draft, studio.project) : []) {
    const at = { control, page };
    const mapping =
      draft && (findMapping(draft, { ...at, gesture: 'press' }) ?? findMapping(draft, { ...at, gesture: 'hold' }));
    const name = label || mapping?.label || t('commander.control.key', { n: control.index + 1 });
    put(newAction('camera-to-program', sourceId), name);
  }
  return [...byTarget].map(([key, { action, labels }]) => {
    return {
      key,
      action,
      label: t('commander.missing.item', {
        target: t(`commander.target.${ACTIONS[action.kind].target}`),
        labels: [...labels].join(', '),
      }),
      choices: targetChoices(action.kind, studio.project).map(({ id, name }) => ({ value: id, label: name })),
    };
  });
});
</script>

<template>
  <section
    v-if="gone.length > 0"
    class="border-line gap-x-sm p-md flex max-h-[24rem] shrink-0 flex-col overflow-y-auto border-t"
    data-commander-missing
  >
    <h3 :class="[planLabelClass, 'text-warning']">{{ t('commander.missing.title', { n: gone.length }) }}</h3>
    <div class="gap-x-sm grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3">
      <StudioPlanSelectField
        v-for="{ key, action, label, choices } in gone"
        :key="key"
        :label="label"
        model-value=""
        :choices="choices"
        @commit="profiles.edit((profile) => withTarget(profile, action, $event))"
      />
    </div>
  </section>
</template>
