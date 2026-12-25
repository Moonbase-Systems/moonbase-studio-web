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
import { newProfile, pictureIds, suggestedStrips, withKeyPages } from '../../application/commander-profile-edits';
import {
  packProfile,
  PROFILE_FILE_ENDING,
  profileFileName,
  unpackProfile,
} from '../../application/commander-profile-file';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { saveTextFile } from '../../infrastructure/text-file';
import type { CommanderProfile, CommanderResult } from '../../models/commander-profile.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderPicturesStore } from '../../store/commander-pictures.store';
import { useCommanderProfileStore } from '../../store/commander-profile.store';

const MAX_KEY_PAGES = 4;

const { t } = useI18n();
const commander = useCommanderStore();
const profiles = useCommanderProfileStore();
const library = useCommanderPicturesStore();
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

const note = ref<string | null>(null);

async function exportProfile() {
  const profile = profiles.draft;
  if (profile) {
    note.value = null;
    const pictures = await profiles.picturesOf(profile);
    const missing = pictureIds(profile).length - pictures.length;
    saveTextFile(packProfile(profile, commander.device?.modules ?? [], pictures), profileFileName(profile.name));
    note.value = missing > 0 ? t('commander.profile.exportMissing', { n: missing }) : null;
  }
}

const input = useTemplateRef<HTMLInputElement>('input');

async function onFile() {
  const file = input.value?.files?.[0];
  if (!file || !input.value) {
    return;
  }
  const text = await file.text();
  // The same file can be chosen again.
  input.value.value = '';
  note.value = null;
  refused.value = null;
  const read = await unpackProfile(text, commander.device?.modules ?? []);
  if (!read) {
    refused.value = t('commander.profile.importUnreadable');
    return;
  }
  await editor.guard(async () => {
    const taken = commander.device?.profiles ?? [];
    const { name: wanted } = read.profile;
    const name = taken.some((item) => item.name === wanted) ? t('commander.profile.copyOf', { name: wanted }) : wanted;
    const empty = newProfile(taken, fitText(name, LIMITS.profileName));
    if (!empty) {
      refused.value = t('commander.profile.full', { n: LIMITS.profiles });
      return;
    }
    read.pictures.forEach(library.add);
    const result = await profiles.create({ ...read.profile, id: empty.id, name: empty.name });
    report(result);
    if (result.ok && read.leftOut > 0) {
      note.value = t('commander.profile.importLeftOut', { n: read.leftOut });
    }
  });
}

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
        :class="planButtonClass"
        data-commander-export
        @click="exportProfile"
      >
        {{ t('commander.profile.export') }}
      </button>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-import
        @click="input?.click()"
      >
        {{ t('commander.profile.import') }}
      </button>
      <input
        ref="input"
        type="file"
        :accept="`${PROFILE_FILE_ENDING},application/json`"
        class="hidden"
        :aria-label="t('commander.profile.import')"
        @change="onFile"
      />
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
      v-if="note"
      :class="planCaptionClass"
      role="status"
    >
      {{ note }}
    </p>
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
