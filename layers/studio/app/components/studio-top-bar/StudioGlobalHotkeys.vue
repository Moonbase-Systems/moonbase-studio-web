<script setup lang="ts">
import { cn } from '~/utils/index';

import {
  duplicateOf,
  GLOBAL_HOTKEY_GROUPS,
  globalHotkeyRows,
  hotkeyBindingsOf,
  hotkeyKeysFromBinding,
  hotkeyParts,
  hotkeyProblem,
  hotkeysChanged,
  withDefaultHotkeys,
  withHotkey,
} from '../../application/global-hotkeys-view';
import type { HotkeyBinding } from '../../models/bridge/contract.generated';
import type { ShortcutKeyBinding } from '../../models/shortcut.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import { optionGroupClass, optionReadoutRowClass, optionTextActionClass } from './studio-option-classes';
import StudioShortcutCapture from './StudioShortcutCapture.vue';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();

/** A command is on its way, and no `hotkeys.state` has answered it yet. */
const pending = ref(false);
const failed = ref(false);
/** Why the keys last captured in a row were not sent. */
const problems = ref<Record<string, string | undefined>>({});

watch(
  () => bridge.hotkeys,
  () => {
    pending.value = false;
  },
);

const bindings = computed(() => (bridge.hotkeys ? hotkeyBindingsOf(bridge.hotkeys) : []));
const enabled = computed(() => bridge.hotkeys?.enabled ?? false);

function actionName(action: string): string {
  const [group, n] = action.split('.');
  return t(`studio.options.shortcuts.scenes.${group === 'orbit' ? 'satellite' : 'lane'}`, { n });
}

const groups = computed(() => {
  const state = bridge.hotkeys;
  if (!state) {
    return [];
  }
  return GLOBAL_HOTKEY_GROUPS.map((group) => ({
    title: `studio.options.shortcuts.scenes.${group.orbit ? 'orbit' : 'lanes'}`,
    actions: group.actions,
    changed: hotkeysChanged(bindings.value, group.actions),
    rows: globalHotkeyRows(state, group.actions, bridge.hello?.os === 'linux').map((row) => ({
      ...row,
      name: actionName(row.action),
      text: row.systemKeys ?? (row.keys ? hotkeyParts(row.keys).join('+') : t('studio.options.shortcuts.scenes.none')),
    })),
  }));
});

/** Sends the whole list: Bridge keeps it, Studio shows what comes back. */
async function send(nextEnabled: boolean, next: HotkeyBinding[]) {
  if (pending.value) {
    return;
  }
  const before = bridge.hotkeys;
  pending.value = true;
  failed.value = false;
  const result = await bridge.setHotkeys(nextEnabled, next);
  failed.value = !result.ok;
  // The state may arrive on either side of the answer.
  if (!result.ok || bridge.hotkeys !== before) {
    pending.value = false;
  }
}

function problemOf(action: string, keys: ReturnType<typeof hotkeyKeysFromBinding>): string | undefined {
  const problem = hotkeyProblem(keys);
  if (problem) {
    return t(`studio.options.shortcuts.global.${problem === 'needs_modifier' ? 'needsModifier' : 'unknownKey'}`);
  }
  const other = duplicateOf(bindings.value, keys, action);
  return other ? t('studio.options.shortcuts.scenes.taken', { action: actionName(other) }) : undefined;
}

function capture(action: string, binding: ShortcutKeyBinding | null) {
  if (pending.value) {
    return;
  }
  const keys = binding?.code === undefined ? null : hotkeyKeysFromBinding(binding);
  const problem = keys ? problemOf(action, keys) : undefined;
  problems.value = { ...problems.value, [action]: problem };
  if (!problem) {
    void send(enabled.value, withHotkey(bindings.value, action, keys));
  }
}

function reset(actions: string[], event: MouseEvent) {
  if (pending.value) {
    return;
  }
  // The pressed button turns inactive and would drop the focus on the page.
  const group = (event.currentTarget as HTMLElement).parentElement;
  group?.querySelector<HTMLButtonElement>('ul button')?.focus();
  problems.value = {};
  void send(enabled.value, withDefaultHotkeys(bindings.value, actions));
}
</script>

<template>
  <div
    class="gap-xx-lg flex flex-col"
    :aria-busy="pending"
  >
    <div class="gap-xxx-sm flex flex-col">
      <p :class="optionGroupClass">{{ t('studio.options.shortcuts.global.title') }}</p>
      <p
        v-if="!bridge.isOnline"
        class="text-body-sm text-on-surface-dim max-w-[56rem] font-sans"
      >
        {{ t('studio.options.shortcuts.global.offline') }}
      </p>
      <p
        v-else-if="!bridge.hasGlobalHotkeys"
        class="text-body-sm text-on-surface-dim max-w-[56rem] font-sans"
      >
        {{ t('studio.options.shortcuts.global.unsupported') }}
      </p>
      <template v-else-if="bridge.hotkeys">
        <label class="gap-xxx-sm text-body-sm text-on-surface flex items-center font-sans">
          <input
            type="checkbox"
            :class="
              cn(
                'border-line bg-surface checked:border-accent checked:bg-accent size-md shrink-0 cursor-pointer appearance-none border',
                'aria-disabled:cursor-not-allowed aria-disabled:border-dashed',
                inspectorFocusRingClass,
              )
            "
            :checked="enabled"
            :aria-disabled="pending"
            aria-describedby="global-hotkeys-description"
            @click.prevent="send(!enabled, bindings)"
          />
          {{ t('studio.options.shortcuts.global.enable') }}
        </label>
        <p
          id="global-hotkeys-description"
          class="text-body-sm text-on-surface-dim max-w-[56rem] font-sans"
        >
          {{ t('studio.options.shortcuts.global.description') }}
        </p>
      </template>
      <p
        v-if="failed && bridge.hasGlobalHotkeys"
        class="text-body-sm text-error font-sans"
        role="alert"
      >
        {{ t('studio.options.shortcuts.global.failed') }}
      </p>
    </div>
    <template v-if="bridge.hasGlobalHotkeys">
      <div
        v-for="group in groups"
        :key="group.title"
        class="gap-xxx-sm flex flex-col items-start"
      >
        <p :class="optionGroupClass">{{ t(group.title) }}</p>
        <ul class="flex w-full flex-col">
          <li
            v-for="row in group.rows"
            :key="row.action"
          >
            <div :class="[optionReadoutRowClass, 'items-center']">
              <span class="text-body-sm text-on-surface min-w-0 truncate font-sans">{{ row.name }}</span>
              <StudioShortcutCapture
                :keys-text="row.text"
                :label="row.name"
                :disabled="pending"
                @capture="capture(row.action, $event)"
              />
            </div>
            <p
              v-if="problems[row.action]"
              class="text-body-sm text-error font-sans"
              role="alert"
            >
              {{ problems[row.action] }}
            </p>
            <p
              v-if="row.assignedBySystem"
              class="text-body-sm text-on-surface-dim font-sans"
            >
              {{ t('studio.options.shortcuts.global.assignedBySystem') }}
            </p>
            <p
              v-if="row.problem"
              class="text-body-sm text-warning font-sans"
            >
              {{ t(`studio.options.shortcuts.global.${row.problem}`) }}
            </p>
          </li>
        </ul>
        <button
          type="button"
          :class="[
            optionTextActionClass,
            'disabled:text-on-surface-dim disabled:cursor-not-allowed aria-disabled:cursor-not-allowed',
          ]"
          :disabled="!group.changed"
          :aria-disabled="pending"
          @click="reset(group.actions, $event)"
        >
          {{ t('studio.options.shortcuts.scenes.reset') }}
        </button>
      </div>
    </template>
  </div>
</template>
