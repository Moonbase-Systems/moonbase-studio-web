<script setup lang="ts">
import { AlertDialogCancel, AlertDialogRoot } from 'reka-ui';

import StudioDialog from '../../../../studio/app/components/studio-dialog/StudioDialog.vue';
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useBridgeRecording } from '../../../../studio/app/composables/useBridgeRecording';
import { useBridgeStream } from '../../../../studio/app/composables/useBridgeStream';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type { CommanderResetScope } from '../../models/commander-device.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** The device on the cable back to its factory state, by parts. A core restarts afterwards, a deck stays connected. */
const { t } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const update = useCommanderUpdateStore();
const editor = useCommanderEditor();
const { stream } = useBridgeStream();
const { controls: recording } = useBridgeRecording();

const SCOPES = ['settings', 'profiles', 'pairings'] as const;
const scope = reactive<CommanderResetScope>({ settings: false, profiles: false, pairings: false });
const chosen = computed(() => SCOPES.filter((name) => scope[name]));

const texts = computed(() => (access.resets === 'deck' ? 'commander.reset.deck' : 'commander.reset'));
/** A core on the cable with a deck in its set: the data of the deck stay. */
const keepsDeck = computed(
  () => access.resets === 'core' && (commander.device?.modules.some(({ type }) => type === 'deck') ?? false),
);
const onAir = computed(() => stream.value.active || recording.value.active);
const asking = ref(false);
const busy = ref(false);
const outcome = ref<{ good: boolean; text: string } | null>(null);
const canReset = computed(
  () => chosen.value.length > 0 && !busy.value && !onAir.value && !update.running && !access.closed,
);

/** Unsaved changes of a profile would come back with the next save, so they are settled first. */
const ask = () => (scope.profiles ? editor.guard(() => (asking.value = true)) : (asking.value = true));

async function reset() {
  asking.value = false;
  busy.value = true;
  outcome.value = null;
  const refused = await access.reset({ ...scope });
  busy.value = false;
  if (!refused) {
    Object.assign(scope, { settings: false, profiles: false, pairings: false });
  }
  outcome.value = refused
    ? { good: false, text: t(`commander.refusal.${refused}`) }
    : { good: true, text: t(`${texts.value}.done`) };
}
</script>

<template>
  <section
    v-if="access.resets"
    data-commander-reset
  >
    <h3
      :class="planLabelClass"
      class="border-line pb-xxx-sm border-b"
    >
      {{ t('commander.reset.title') }}
    </h3>
    <label
      v-for="name in SCOPES"
      :key="name"
      class="border-line gap-x-sm py-x-sm flex items-center border-b"
    >
      <input
        v-model="scope[name]"
        type="checkbox"
        class="accent-accent focus-visible:ring-accent outline-none focus-visible:ring-2"
        :disabled="busy || access.closed"
        :data-commander-reset-scope="name"
      />
      <span class="min-w-0">
        <span class="text-body-md text-on-surface block">{{ t(`commander.reset.scope.${name}`) }}</span>
        <span
          :class="planCaptionClass"
          class="block"
        >
          {{ t(`${texts}.about.${name}`) }}
        </span>
      </span>
    </label>
    <div class="gap-x-sm pt-x-sm flex flex-wrap items-center">
      <button
        type="button"
        :class="planButtonClass"
        :disabled="!canReset"
        data-commander-reset-ask
        @click="ask"
      >
        {{ t('commander.reset.start') }}
      </button>
      <p :class="planCaptionClass">{{ t(onAir ? 'commander.reset.onAir' : `${texts}.stays`) }}</p>
    </div>
    <p
      v-if="keepsDeck"
      :class="planCaptionClass"
      class="pt-x-sm"
      data-commander-reset-keeps-deck
    >
      {{ t('commander.reset.keepsDeck') }}
    </p>
    <p
      v-if="outcome"
      class="text-body-sm pt-x-sm"
      :class="outcome.good ? 'text-on-surface' : 'text-error'"
      :role="outcome.good ? 'status' : 'alert'"
    >
      {{ outcome.text }}
    </p>

    <AlertDialogRoot v-model:open="asking">
      <StudioDialog
        tone="error"
        :title="t(`${texts}.question`)"
        :description="t(`${texts}.warning`)"
      >
        <ul class="text-body-md text-on-surface">
          <li
            v-for="name in chosen"
            :key="name"
          >
            {{ t(`commander.reset.scope.${name}`) }}
          </li>
        </ul>
        <template #actions>
          <BaseTextButton
            :text="t('commander.reset.confirm')"
            tone="signal"
            data-commander-reset-confirm
            @click="reset"
          />
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('commander.cancel')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>
  </section>
</template>
