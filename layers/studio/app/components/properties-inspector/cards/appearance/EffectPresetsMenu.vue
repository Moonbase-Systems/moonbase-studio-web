<script setup lang="ts">
import { cn } from '~/utils/index';

import { presetMenu, type PresetMenuItem } from '../../../../application/effect-presets-menu';
import type { SceneId } from '../../../../models/ids.domain';
import type { SceneElement } from '../../../../models/scene-element.domain';
import { useStudioSessionStore } from '../../../../store/studio-session.store';
import {
  inspectorFieldShellClass,
  inspectorFocusRingClass,
  inspectorLabelClass,
  inspectorMenuItemClass,
  inspectorToggleClass,
} from '../../inspector-control-classes';
import InspectorFloatingMenu from './InspectorFloatingMenu.vue';

const props = defineProps<{
  sceneId: SceneId;
  element: SceneElement;
  anchor: HTMLElement;
}>();

const emit = defineEmits<{
  close: [];
  /** A preset replaced the effects of the layer. */
  applied: [];
}>();

const { t } = useI18n();
const store = useStudioSessionStore();

const menu = computed(() => presetMenu(props.element.type, props.element.effects, store.project?.effectPresets));
const nameOf = (item: PresetMenuItem) => (item.nameKey ? t(item.nameKey) : item.name);

const naming = ref(false);
const name = ref('');
const nameError = ref(false);
const nameField = ref<HTMLInputElement | null>(null);
/** The saved preset whose removal waits for a confirmation. */
const removing = ref<string | null>(null);
const confirmButton = ref<HTMLButtonElement[] | null>(null);

function apply(id: string) {
  if (store.applyElementEffectPreset(props.sceneId, props.element.id, id).ok) {
    emit('applied');
  }
  emit('close');
}

async function startNaming() {
  naming.value = true;
  removing.value = null;
  name.value = '';
  nameError.value = false;
  await nextTick();
  nameField.value?.focus();
}

function save() {
  const trimmed = name.value.trim();
  if (!trimmed || !store.saveElementEffectPreset(props.sceneId, props.element.id, trimmed).ok) {
    nameError.value = true;
    nameField.value?.focus();
    return;
  }
  naming.value = false;
}

async function askToRemove(id: string) {
  removing.value = id;
  await nextTick();
  confirmButton.value?.[0]?.focus();
}

function confirmRemove(id: string) {
  store.removeElementEffectPreset(id);
  removing.value = null;
}

const headingClass = cn(inspectorLabelClass, 'px-xxx-sm pt-xxx-sm pb-x-tiny');
const itemClass = (disabled: boolean) =>
  cn(inspectorMenuItemClass(), disabled && 'text-on-surface-dim cursor-not-allowed hover:bg-transparent');
</script>

<template>
  <InspectorFloatingMenu
    :anchor="anchor"
    :width="260"
    :label="t('studio.properties.appearance.presetsButton')"
    keep-on-tab
    @close="emit('close')"
  >
    <p :class="headingClass">{{ t('studio.properties.appearance.presetsBuiltIn') }}</p>
    <button
      v-for="item in menu.builtIn"
      :key="item.id"
      type="button"
      :class="itemClass(item.disabled)"
      :disabled="item.disabled"
      @click="apply(item.id)"
    >
      {{ nameOf(item) }}
    </button>

    <template v-if="menu.saved.length > 0">
      <p :class="headingClass">{{ t('studio.properties.appearance.presetsSaved') }}</p>
      <template
        v-for="item in menu.saved"
        :key="item.id"
      >
        <div
          v-if="removing === item.id"
          class="border-line gap-xxx-sm p-xxx-sm flex shrink-0 flex-col border"
          role="group"
          :aria-label="t('studio.properties.appearance.confirmRemovePreset', { name: item.name })"
        >
          <p class="text-body-sm text-on-surface break-words font-sans">
            {{ t('studio.properties.appearance.confirmRemovePreset', { name: item.name }) }}
          </p>
          <div class="gap-xxx-sm grid grid-cols-2">
            <button
              ref="confirmButton"
              type="button"
              :class="inspectorToggleClass(true)"
              @click="confirmRemove(item.id)"
            >
              {{ t('studio.properties.appearance.remove') }}
            </button>
            <button
              type="button"
              :class="inspectorToggleClass(false)"
              @click="removing = null"
            >
              {{ t('studio.document.cancel') }}
            </button>
          </div>
        </div>
        <div
          v-else
          class="flex shrink-0 items-center"
        >
          <button
            type="button"
            :class="cn(itemClass(item.disabled), 'min-w-0 flex-1')"
            :disabled="item.disabled"
            :title="item.name"
            @click="apply(item.id)"
          >
            <span class="truncate">{{ item.name }}</span>
          </button>
          <button
            type="button"
            :class="
              cn(
                'size-row text-on-surface-dim hover:text-on-surface hover:bg-surface-container-high flex shrink-0 items-center justify-center',
                inspectorFocusRingClass,
              )
            "
            :aria-label="t('studio.properties.appearance.removePreset', { name: item.name })"
            :title="t('studio.properties.appearance.removePreset', { name: item.name })"
            @click="askToRemove(item.id)"
          >
            <Icon
              name="mdi:close"
              class="size-md"
              aria-hidden="true"
            />
          </button>
        </div>
      </template>
    </template>

    <div class="border-line mt-tiny pt-tiny flex shrink-0 flex-col border-t">
      <form
        v-if="naming"
        class="gap-xxx-sm p-xxx-sm flex flex-col"
        @submit.prevent="save"
      >
        <div class="gap-xxx-sm flex min-w-0">
          <input
            ref="nameField"
            v-model="name"
            type="text"
            maxlength="64"
            autocomplete="off"
            :class="cn(inspectorFieldShellClass, 'aria-[invalid=true]:border-error w-full flex-1')"
            :placeholder="t('studio.properties.appearance.presetName')"
            :aria-label="t('studio.properties.appearance.presetName')"
            :aria-invalid="nameError"
            @input="nameError = false"
          />
          <button
            type="submit"
            :class="inspectorToggleClass(true)"
          >
            {{ t('studio.properties.appearance.savePresetConfirm') }}
          </button>
        </div>
        <p
          v-if="nameError"
          class="text-body-x-sm text-error font-sans"
          role="alert"
        >
          {{ t('studio.properties.appearance.presetNameRequired') }}
        </p>
      </form>
      <button
        v-else
        type="button"
        :class="cn(itemClass(!menu.canSave), !menu.canSave && 'py-tiny !h-auto flex-col items-start justify-center')"
        :disabled="!menu.canSave"
        @click="startNaming"
      >
        <span>{{ t('studio.properties.appearance.savePreset') }}</span>
        <span
          v-if="!menu.canSave"
          class="text-body-x-sm"
          >{{ t('studio.properties.appearance.nothingToSave') }}</span
        >
      </button>
    </div>
  </InspectorFloatingMenu>
</template>
