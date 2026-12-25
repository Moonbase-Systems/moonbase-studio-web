<script setup lang="ts">
import { fitText, LIMITS } from '@moonbase/commander-protocol';
import { AlertDialogAction, AlertDialogCancel, AlertDialogRoot } from 'reka-ui';

import StudioDialog from '../../../../studio/app/components/studio-dialog/StudioDialog.vue';
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioPlanTextField from '../../../../studio/app/components/studio-plan/StudioPlanTextField.vue';
import { useStudioSessionStore } from '../../../../studio/app/store/studio-session.store';
import { newProfile, suggestedStrips, withKeyPages } from '../../application/commander-profile-edits';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type { CommanderProfile, CommanderResult } from '../../models/commander-profile.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderProfileStore } from '../../store/commander-profile.store';

const MAX_KEY_PAGES = 4;

const { t } = useI18n();
const commander = useCommanderStore();
const profiles = useCommanderProfileStore();
const studio = useStudioSessionStore();
const editor = useCommanderEditor();

const has = (...types: string[]) => commander.device?.modules.some(({ type }) => types.includes(type)) ?? false;
const refused = ref<string | null>(null);
const removing = ref(false);

const report = (result: CommanderResult) => {
  refused.value = result.ok ? null : t(`commander.refusal.${result.reason}`);
};

/** A new profile starts empty, a copy from the one that is open. */
const add = (copy: boolean) =>
  editor.guard(async () => {
    const source = profiles.saved;
    const name = copy && source ? t('commander.profile.copyOf', { name: source.name }) : t('commander.profile.newName');
    const empty = newProfile(commander.device?.profiles ?? [], fitText(name, LIMITS.profileName));
    if (!empty) {
      refused.value = t('commander.profile.full', { n: LIMITS.profiles });
      return;
    }
    const next: CommanderProfile = copy && source ? { ...source, id: empty.id, name: empty.name } : empty;
    report(await profiles.create(next));
  });

async function remove() {
  const { device } = commander;
  const id = device?.activeProfileId;
  const other = device?.profiles.find((item) => item.id !== id);
  if (!id || !other) {
    return;
  }
  profiles.discard();
  const moved = await profiles.activate(other.id);
  report(moved.ok ? await commander.deleteProfile(id) : moved);
}

const rename = (name: string) => profiles.edit((profile) => ({ ...profile, name: fitText(name, LIMITS.profileName) }));

const spread = () => {
  const { device } = commander;
  const { project } = studio;
  if (device && project) {
    profiles.edit((profile) => suggestedStrips(profile, device.modules, project));
  }
};
</script>

<template>
  <div class="gap-md flex flex-col">
    <StudioPlanTextField
      :label="t('commander.profile.name')"
      :model-value="profiles.draft?.name ?? ''"
      @commit="rename"
    />

    <div
      v-if="has('deck')"
      class="gap-xxx-sm flex flex-col"
      role="group"
      :aria-label="t('commander.pages.label')"
    >
      <span :class="planLabelClass">{{ t('commander.pages.label') }}</span>
      <div class="gap-x-sm flex items-center">
        <button
          type="button"
          :class="planButtonClass"
          :aria-label="t('commander.pages.remove')"
          :disabled="(profiles.draft?.keyPages ?? 1) <= 1"
          @click="profiles.edit((profile) => withKeyPages(profile, profile.keyPages - 1))"
        >
          −
        </button>
        <span class="text-body-sm text-on-surface tabular-nums">{{ profiles.draft?.keyPages ?? 1 }}</span>
        <button
          type="button"
          :class="planButtonClass"
          :aria-label="t('commander.pages.add')"
          :disabled="(profiles.draft?.keyPages ?? 1) >= MAX_KEY_PAGES"
          data-commander-add-page
          @click="profiles.edit((profile) => withKeyPages(profile, profile.keyPages + 1))"
        >
          +
        </button>
      </div>
    </div>

    <div
      v-if="has('strip-channel', 'strip-master')"
      class="gap-xxx-sm flex flex-col"
    >
      <button
        type="button"
        :class="planButtonClass"
        data-commander-spread
        @click="spread"
      >
        {{ t('commander.profile.spread') }}
      </button>
      <p :class="planCaptionClass">{{ t('commander.profile.spreadTitle') }}</p>
    </div>

    <div class="border-line gap-xxx-sm pt-md grid grid-cols-2 border-t">
      <button
        type="button"
        :class="planButtonClass"
        @click="add(false)"
      >
        {{ t('commander.profile.new') }}
      </button>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-copy
        @click="add(true)"
      >
        {{ t('commander.profile.copy') }}
      </button>
      <button
        type="button"
        :class="[planButtonClass, 'col-span-2']"
        :disabled="(commander.device?.profiles.length ?? 0) < 2"
        data-commander-delete
        @click="removing = true"
      >
        {{ t('commander.profile.delete') }}
      </button>
    </div>
    <p
      v-if="refused"
      class="text-body-x-sm text-error"
      role="alert"
    >
      {{ refused }}
    </p>

    <AlertDialogRoot v-model:open="removing">
      <StudioDialog
        tone="error"
        :title="t('commander.profile.deleteTitle', { name: profiles.saved?.name ?? '' })"
        :description="t('commander.profile.deleteMessage')"
      >
        <template #actions>
          <AlertDialogAction as-child>
            <BaseTextButton
              :text="t('commander.profile.delete')"
              class="text-accent"
              @click="remove"
            />
          </AlertDialogAction>
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('commander.cancel')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>
  </div>
</template>
