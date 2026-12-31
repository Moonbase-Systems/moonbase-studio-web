<script setup lang="ts">
import { AlertDialogCancel, AlertDialogRoot } from 'reka-ui';

import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import StudioDialog from '../../../../studio/app/components/studio-dialog/StudioDialog.vue';
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
  planSegmentClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { useBridgeRecording } from '../../../../studio/app/composables/useBridgeRecording';
import { useBridgeStream } from '../../../../studio/app/composables/useBridgeStream';
import { FIRMWARE_FILE_ENDING, readFirmwareFile } from '../../application/commander-firmware-file';
import { isRecoveryCode } from '../../application/commander-recovery-code';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { createVirtualFirmware } from '../../infrastructure/virtual-firmware';
import type { CommanderCodeKind } from '../../models/commander-access.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderAccessStore } from '../../store/commander-access.store';
import { useCommanderRepairStore } from '../../store/commander-repair.store';
import { useCommanderUpdateStore } from '../../store/commander-update.store';
import CommanderRecoveryCode from './CommanderRecoveryCode.vue';

/** The way back for a set whose code is lost, or whose program does not work as it should. */
const { t, te } = useI18n();
const commander = useCommanderStore();
const access = useCommanderAccessStore();
const repair = useCommanderRepairStore();
const update = useCommanderUpdateStore();
const editor = useCommanderEditor();
const { virtualDevice } = useCommanderConnection();
const { stream } = useBridgeStream();
const { controls: recording } = useBridgeRecording();

const codeId = useId();
const hintId = useId();
const KINDS = ['recovery', 'service'] as const;
const kind = ref<CommanderCodeKind>('recovery');
const code = ref('');
const checking = ref(false);
const outcome = ref<{ good: boolean; text: string } | null>(null);

const locked = computed(() => access.shopMode || (access.lock?.locked ?? false));
/** An open lock takes the code too: it is in the way of a Studio without a pairing, see `barred`. */
const takesCode = computed(() => locked.value || repair.barred);
const reason = computed(() => {
  if (access.shopMode) {
    return 'commander.access.closedShop';
  }
  return locked.value ? 'commander.access.closedLock' : 'commander.repair.lockCloses';
});
const compact = computed(() => code.value.replace(/\s/g, ''));
const complete = computed(() =>
  kind.value === 'recovery' ? isRecoveryCode(code.value) : /^[A-Za-z0-9_-]{86}$/.test(compact.value),
);

function pick(next: CommanderCodeKind) {
  kind.value = next;
  code.value = '';
  outcome.value = null;
}

async function unlock() {
  checking.value = true;
  outcome.value = null;
  const result = await access.open(code.value, kind.value);
  checking.value = false;
  if (result.ok) {
    code.value = '';
    outcome.value = { good: true, text: t('commander.repair.unlocked') };
    return;
  }
  const keys = [
    `commander.repair.refusal.${kind.value}.${result.reason}`,
    `commander.access.refusal.${result.reason}`,
    `commander.refusal.${result.reason}`,
  ];
  outcome.value = { good: false, text: t(keys.find((key) => te(key)) ?? keys[2]!, { n: result.seconds ?? 0 }) };
}

const input = useTemplateRef<HTMLInputElement>('input');
const unreadable = ref(false);
async function onFile() {
  const file = input.value?.files?.[0];
  if (!file || !input.value) {
    return;
  }
  const read = readFirmwareFile(new Uint8Array(await file.arrayBuffer()));
  // The same file can be chosen again.
  input.value.value = '';
  unreadable.value = !read?.firmwares.some(({ type }) => type === 'core');
  if (read && !unreadable.value) {
    update.choose(read);
  }
}

const onAir = computed(() => stream.value.active || recording.value.active);
/** Why the repair cannot start now. */
const blocker = computed(() => {
  if (onAir.value) {
    return t('commander.repair.onAir');
  }
  if (repair.barred) {
    return t(access.closed ? 'commander.repair.first' : 'commander.repair.lockSet');
  }
  return repair.program ? null : t('commander.repair.needsFile');
});
const asking = ref(false);
/** Unsaved changes of a profile would come back with the next save, so they are settled first. */
const ask = () => editor.guard(() => (asking.value = true));
function confirm() {
  asking.value = false;
  // It said that the settings stayed.
  outcome.value = null;
  void repair.start();
}

const facts = computed(() => [
  {
    name: t('commander.repair.program'),
    value: repair.program
      ? t('commander.repair.again', { version: repair.program.version })
      : t('commander.repair.noFile'),
    lost: false,
  },
  { name: t('commander.repair.data'), value: t('commander.repair.erased'), lost: true },
  { name: t('commander.repair.modules'), value: t('commander.repair.same'), lost: false },
]);
const course = computed(() => {
  switch (repair.phase) {
    case 'program':
      return t('commander.repair.writing', { percent: Math.floor(update.progress * 100) });
    case 'reset':
      return t('commander.repair.resetting');
    case 'done':
      return t('commander.repair.done');
    default:
      return null;
  }
});
const failure = computed(() => {
  const { failure: stopped } = repair;
  if (!stopped) {
    return null;
  }
  const own = `commander.update.reason.${stopped.reason}`;
  const reason = te(own) ? t(own) : t(`commander.refusal.${stopped.reason}`);
  return t(`commander.repair.failed.${stopped.at}`, { reason });
});
</script>

<template>
  <section
    class="gap-x-lg p-x-lg mx-auto flex min-h-0 w-full max-w-[110rem] flex-1 flex-col overflow-y-auto"
    :aria-label="t('commander.repair.title')"
    data-commander-repair
    :data-phase="repair.phase"
  >
    <header class="gap-x-sm flex flex-wrap items-end">
      <div class="mr-auto">
        <p :class="planLabelClass">{{ t('commander.versions.caption') }}</p>
        <h2 class="text-title text-on-surface font-light">{{ t('commander.repair.title') }}</h2>
      </div>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-repair-close
        @click="repair.open = false"
      >
        {{ t('commander.versions.close') }}
      </button>
    </header>

    <div class="gap-xxxx-lg grid items-start lg:grid-cols-2">
      <section
        v-if="commander.device"
        data-commander-proof
      >
        <h3
          :class="planLabelClass"
          class="border-line pb-xxx-sm border-b"
        >
          {{ t('commander.repair.proof') }}
        </h3>
        <form
          v-if="takesCode"
          class="gap-x-sm pt-x-sm flex flex-col"
          @submit.prevent="unlock"
        >
          <p class="text-body-sm text-warning">
            {{ t(reason) }}
          </p>
          <div class="flex">
            <button
              v-for="name in KINDS"
              :key="name"
              type="button"
              :class="planSegmentClass(kind === name)"
              :aria-pressed="kind === name"
              :data-commander-code-kind="name"
              @click="pick(name)"
            >
              {{ t(`commander.repair.kind.${name}`) }}
            </button>
          </div>
          <label
            :for="codeId"
            class="sr-only"
          >
            {{ t(`commander.repair.kind.${kind}`) }}
          </label>
          <CommanderRecoveryCode
            v-if="kind === 'recovery'"
            :id="codeId"
            v-model="code"
            :described-by="hintId"
          />
          <textarea
            v-else
            :id="codeId"
            v-model="code"
            rows="3"
            :class="
              cn(
                'border-line bg-surface text-body-sm text-on-surface px-x-sm py-xxx-sm w-full resize-none break-all border font-mono',
                inspectorFocusRingClass,
              )
            "
            :aria-describedby="hintId"
            autocomplete="off"
            spellcheck="false"
            data-commander-code
            @keydown.enter.prevent="complete && !checking && unlock()"
          />
          <p
            :id="hintId"
            :class="planCaptionClass"
          >
            {{ t(`commander.repair.hint.${kind}`) }}
          </p>
          <div>
            <button
              type="submit"
              :class="cn(planButtonClass, complete && 'border-accent text-accent')"
              :disabled="!complete || checking"
              data-commander-unlock
            >
              {{ t(locked ? 'commander.access.show' : 'commander.access.takeOff') }}
            </button>
          </div>
        </form>
        <p
          v-else-if="!outcome"
          :class="planCaptionClass"
          class="pt-x-sm"
        >
          {{ t('commander.repair.notNeeded') }}
        </p>
        <p
          v-if="outcome"
          class="text-body-sm pt-x-sm"
          :class="outcome.good ? 'text-on-surface' : 'text-error'"
          :role="outcome.good ? 'status' : 'alert'"
        >
          {{ outcome.text }}
        </p>
      </section>

      <section data-commander-repair-program>
        <h3
          :class="planLabelClass"
          class="border-line pb-xxx-sm border-b"
        >
          {{ t('commander.repair.does') }}
        </h3>
        <dl>
          <div
            v-for="{ name, value, lost } in facts"
            :key="name"
            class="border-line gap-x-sm py-x-sm text-body-md flex items-center justify-between border-b"
          >
            <dt class="text-on-surface">{{ name }}</dt>
            <dd :class="lost ? 'text-warning' : 'text-on-surface-dim'">{{ value }}</dd>
          </div>
        </dl>
        <div
          v-if="!repair.running"
          class="gap-x-sm pt-x-sm flex flex-wrap items-center"
        >
          <button
            type="button"
            :class="planButtonClass"
            @click="input?.click()"
          >
            {{ t('commander.update.file') }}
          </button>
          <button
            v-if="virtualDevice"
            type="button"
            :class="planButtonClass"
            data-commander-repair-trial
            @click="update.choose(createVirtualFirmware(update.modules))"
          >
            {{ t('commander.update.trial') }}
          </button>
          <input
            ref="input"
            type="file"
            class="hidden"
            :accept="FIRMWARE_FILE_ENDING"
            @change="onFile"
          />
          <button
            type="button"
            :class="planButtonClass"
            :disabled="!repair.canStart || onAir"
            data-commander-repair-ask
            @click="ask"
          >
            {{ t('commander.repair.start') }}
          </button>
        </div>
        <p
          v-if="blocker && !repair.running"
          :class="planCaptionClass"
          class="pt-x-sm"
        >
          {{ blocker }}
        </p>
        <p
          v-if="unreadable"
          class="text-body-sm text-error pt-x-sm"
          role="alert"
        >
          {{ t('commander.update.unreadable') }}
        </p>
        <p
          v-if="course"
          class="text-body-md text-on-surface pt-x-sm"
          role="status"
        >
          {{ course }}
        </p>
        <p
          v-if="repair.running"
          :class="planCaptionClass"
        >
          {{ t('commander.repair.keep') }}
        </p>
        <p
          v-if="failure"
          class="text-body-sm text-error pt-x-sm"
          role="alert"
        >
          {{ failure }}
        </p>
      </section>
    </div>

    <AlertDialogRoot v-model:open="asking">
      <StudioDialog
        tone="error"
        :title="t('commander.repair.question')"
        :description="t('commander.repair.warning')"
      >
        <template #actions>
          <BaseTextButton
            :text="t('commander.repair.confirm')"
            tone="signal"
            data-commander-repair-confirm
            @click="confirm"
          />
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('commander.cancel')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>
  </section>
</template>
