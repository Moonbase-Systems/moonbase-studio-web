<script setup lang="ts">
import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { browserName } from '../../infrastructure/browser-name';
import { useCommanderStore } from '../../store/commander.store';
import { type CommanderAccessRefusal, useCommanderAccessStore } from '../../store/commander-access.store';
import CommanderLockChange from './CommanderLockChange.vue';

/** The pairing of this browser, and the ways out of the shop mode and of the lock without their codes. */
const { t, te } = useI18n();
const access = useCommanderAccessStore();
const commander = useCommanderStore();
const codeId = useId();
/** A deck on its own cable has pairings, but no shop mode and no lock. */
const isDeck = computed(() => access.resets === 'deck');

const busy = ref(false);
const code = ref('');
const refused = ref<string | null>(null);
/** The pairing that is being removed, or the last one that was not. Its row says what goes on. */
const removing = ref<string | null>(null);
const asksForCode = computed(() => busy.value && commander.codeAsked);

const textOf = (reason: CommanderAccessRefusal, seconds = 0) => {
  const own = `commander.access.refusal.${reason}`;
  return te(own) ? t(own, { n: seconds }) : t(`commander.refusal.${reason}`);
};

onScopeDispose(() => busy.value && commander.leaveCode());

async function run(work: () => Promise<string | null>, pairing: string | null = null) {
  busy.value = true;
  removing.value = pairing;
  refused.value = null;
  refused.value = await work();
  busy.value = false;
}

const pair = () =>
  run(async () => {
    const result = await access.pair(browserName());
    return result.ok ? null : textOf(result.reason);
  });

const unpair = (id: string) =>
  run(async () => {
    const reason = await access.unpair(id);
    return reason && textOf(reason);
  }, id);

const open = (recoveryCode?: string) =>
  run(async () => {
    const result = await access.open(recoveryCode);
    if (result.ok) {
      code.value = '';
      return null;
    }
    return textOf(result.reason, result.seconds);
  });

/** What stands in the way: the shop mode comes before the lock, as on the device. */
const barrier = computed(() => {
  if (access.shopMode) {
    return 'shop' as const;
  }
  return access.lock?.kind ?? null;
});
const canChangeLock = computed(
  () =>
    !access.shopMode &&
    !access.closed &&
    Boolean(access.lock?.kind) &&
    (commander.device?.features.includes('lock-change') ?? false),
);
const digits = computed(() => code.value.replace(/[\s-]/g, ''));
</script>

<template>
  <section
    v-if="access.pairings || barrier"
    data-commander-access
  >
    <h3
      :class="planLabelClass"
      class="border-line pb-xxx-sm border-b"
    >
      {{ t(isDeck ? 'commander.access.deckTitle' : 'commander.access.title') }}
    </h3>

    <div
      v-if="access.pairings"
      class="border-line gap-x-sm py-x-sm flex items-center justify-between border-b"
    >
      <div class="min-w-0">
        <p class="text-body-md text-on-surface">
          {{ t(access.paired ? 'commander.access.paired' : 'commander.access.notPaired') }}
        </p>
        <p :class="planCaptionClass">
          {{
            t(
              access.asked
                ? 'commander.access.asked'
                : asksForCode && removing === access.ownId
                  ? 'commander.codeAsked'
                  : isDeck
                    ? 'commander.access.deckAbout'
                    : 'commander.access.about',
            )
          }}
        </p>
      </div>
      <button
        v-if="access.paired && access.ownId"
        type="button"
        :class="planButtonClass"
        class="shrink-0"
        :disabled="busy || access.closed"
        data-commander-unpair
        @click="unpair(access.ownId)"
      >
        {{ t('commander.access.remove') }}
      </button>
      <button
        v-else
        type="button"
        :class="planButtonClass"
        class="shrink-0"
        :disabled="busy || access.closed"
        data-commander-pair
        @click="pair"
      >
        {{ t(access.pairing ? 'commander.access.pairing' : 'commander.access.pair') }}
      </button>
    </div>

    <div
      v-for="{ id, name } in access.others"
      :key="id"
      class="border-line gap-x-sm py-x-sm flex items-center justify-between border-b"
      data-commander-other-pairing
    >
      <div class="min-w-0">
        <p class="text-body-md text-on-surface truncate">{{ name }}</p>
        <p
          v-if="removing === id && asksForCode"
          class="text-body-sm text-on-surface"
          role="status"
          data-commander-code-asked
        >
          {{ t('commander.codeAsked') }}
        </p>
        <p
          v-else-if="removing === id && refused"
          class="text-body-sm text-error"
          role="alert"
        >
          {{ refused }}
        </p>
      </div>
      <button
        type="button"
        :class="planButtonClass"
        class="shrink-0"
        :disabled="busy || access.closed"
        :aria-label="t('commander.access.removeOther', { name })"
        @click="unpair(id)"
      >
        {{ t('commander.access.remove') }}
      </button>
    </div>

    <div
      v-if="barrier"
      class="border-line gap-x-sm py-x-sm flex flex-wrap items-center justify-between border-b"
      data-commander-barrier
    >
      <div class="min-w-0">
        <p class="text-body-md text-on-surface">{{ t(`commander.access.barrier.${barrier}`) }}</p>
        <p :class="planCaptionClass">
          {{ t(barrier === 'shop' ? 'commander.access.shopAbout' : 'commander.access.lockAbout') }}
        </p>
      </div>
      <button
        v-if="access.paired"
        type="button"
        :class="planButtonClass"
        class="shrink-0"
        :disabled="busy"
        data-commander-open
        @click="open()"
      >
        {{ t(barrier === 'shop' ? 'commander.access.endShop' : 'commander.access.takeOff') }}
      </button>
      <form
        v-else
        class="gap-xxx-sm flex shrink-0 items-end"
        @submit.prevent="open(code)"
      >
        <div class="gap-tiny flex flex-col">
          <label
            :for="codeId"
            :class="planLabelClass"
          >
            {{ t('commander.access.recovery') }}
          </label>
          <input
            :id="codeId"
            v-model="code"
            :class="
              cn(
                'border-line bg-surface text-body-sm text-on-surface h-control px-x-sm w-[16rem] border font-mono',
                inspectorFocusRingClass,
              )
            "
            inputmode="numeric"
            autocomplete="off"
            maxlength="11"
            placeholder="0000-0000"
          />
        </div>
        <button
          type="submit"
          :class="planButtonClass"
          :disabled="busy || digits.length !== 8"
          data-commander-recover
        >
          {{ t(barrier === 'shop' ? 'commander.access.endShop' : 'commander.access.takeOff') }}
        </button>
      </form>
    </div>

    <CommanderLockChange v-if="canChangeLock" />

    <p
      v-if="refused && !access.others.some(({ id }) => id === removing)"
      class="text-body-sm text-error pt-x-sm"
      role="alert"
    >
      {{ refused }}
    </p>
  </section>
</template>
