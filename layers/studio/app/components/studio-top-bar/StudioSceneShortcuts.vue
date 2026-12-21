<script setup lang="ts">
import { browserMayTake, sceneActionId, sceneShortcutOf } from '../../application/shortcut-bindings';
import type {
  FixedShortcutActionId,
  SceneShortcutActionId,
  ShortcutActionId,
  ShortcutKeyBinding,
} from '../../models/shortcut.domain';
import { useShortcutStore } from '../../store/shortcut.store';
import { ACTION_LABEL } from './shortcut-action-labels';
import { optionGroupClass, optionReadoutRowClass, optionTextActionClass } from './studio-option-classes';
import StudioShortcutCapture from './StudioShortcutCapture.vue';

const { t } = useI18n();
const shortcuts = useShortcutStore();

const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const GROUPS = [
  { orbit: false, title: 'studio.options.shortcuts.scenes.lanes' },
  { orbit: true, title: 'studio.options.shortcuts.scenes.orbit' },
].map((group) => ({
  ...group,
  actionIds: NUMBERS.map((n) => sceneActionId(group.orbit, n) as SceneShortcutActionId),
}));

/** The action that holds the combination last refused in a row. */
const taken = ref<Partial<Record<ShortcutActionId, ShortcutActionId>>>({});

function actionName(actionId: ShortcutActionId): string {
  const scene = sceneShortcutOf(actionId);
  if (!scene) {
    return t(ACTION_LABEL[actionId as FixedShortcutActionId]);
  }
  return t(`studio.options.shortcuts.scenes.${scene.orbit ? 'satellite' : 'lane'}`, { n: scene.n });
}

function capture(actionId: ShortcutActionId, binding: ShortcutKeyBinding | null) {
  const result = shortcuts.setBinding(actionId, binding);
  taken.value = { ...taken.value, [actionId]: result.ok ? undefined : result.conflict };
}

function reset(actionIds: ShortcutActionId[], event: MouseEvent) {
  // The pressed button turns inactive and would drop the focus on the page.
  const group = (event.currentTarget as HTMLElement).parentElement;
  group?.querySelector<HTMLButtonElement>('ul button')?.focus();
  shortcuts.resetBindings(actionIds);
  taken.value = {};
}

const warns = (actionId: ShortcutActionId) => {
  const binding = shortcuts.bindingOf(actionId);
  return binding !== null && browserMayTake(binding);
};
</script>

<template>
  <div class="gap-xx-lg flex flex-col">
    <p class="text-body-sm text-on-surface-dim max-w-[56rem] font-sans">
      {{ t('studio.options.shortcuts.scenes.intro') }}
    </p>
    <div
      v-for="group in GROUPS"
      :key="group.title"
      class="gap-xxx-sm flex flex-col items-start"
    >
      <p :class="optionGroupClass">{{ t(group.title) }}</p>
      <ul class="flex w-full flex-col">
        <li
          v-for="actionId in group.actionIds"
          :key="actionId"
        >
          <div :class="[optionReadoutRowClass, 'items-center']">
            <span class="text-body-sm text-on-surface min-w-0 truncate font-sans">{{ actionName(actionId) }}</span>
            <StudioShortcutCapture
              :binding="shortcuts.bindingOf(actionId)"
              :label="actionName(actionId)"
              @capture="capture(actionId, $event)"
            />
          </div>
          <p
            v-if="taken[actionId]"
            class="text-body-sm text-error font-sans"
            role="alert"
          >
            {{ t('studio.options.shortcuts.scenes.taken', { action: actionName(taken[actionId]) }) }}
          </p>
          <p
            v-if="warns(actionId)"
            class="text-body-sm text-warning font-sans"
          >
            {{ t('studio.options.shortcuts.scenes.browser') }}
          </p>
        </li>
      </ul>
      <button
        type="button"
        :class="[optionTextActionClass, 'disabled:text-on-surface-dim disabled:cursor-not-allowed']"
        :disabled="!shortcuts.isChanged(group.actionIds)"
        @click="reset(group.actionIds, $event)"
      >
        {{ t('studio.options.shortcuts.scenes.reset') }}
      </button>
    </div>
  </div>
</template>
