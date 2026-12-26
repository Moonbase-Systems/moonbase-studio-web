<script setup lang="ts">
import { cn } from '~/utils/index';

import type { ElementEffect, ElementEffectState } from '../../../../models/effects';
import { inspectorChevronClass, inspectorFocusRingClass } from '../../inspector-control-classes';

const props = defineProps<{
  effect: ElementEffect;
  state: ElementEffectState;
  expanded: boolean;
  summary?: string;
  /** Something the effect needs is missing. It is said instead of the state. */
  problem?: string;
  menuOpen: boolean;
  /** The layer is locked: the row can be opened and read, not changed. */
  locked?: boolean;
}>();

const emit = defineEmits<{
  'toggle-expanded': [];
  'toggle-enabled': [];
  menu: [anchor: HTMLElement];
}>();

const { t } = useI18n();

const bodyId = useId();
const name = computed(() => t(`studio.properties.appearance.types.${props.effect.type}`));
</script>

<template>
  <div class="border-line w-full min-w-0 border">
    <div class="h-huge pr-tiny flex items-center">
      <button
        type="button"
        :class="
          cn('gap-xxx-sm pl-xxx-sm pr-tiny flex h-full min-w-0 flex-1 items-center text-left', inspectorFocusRingClass)
        "
        :aria-expanded="expanded"
        :aria-controls="expanded ? bodyId : undefined"
        @click="emit('toggle-expanded')"
      >
        <span
          :class="cn(inspectorChevronClass, 'w-xx-sm shrink-0 text-center', expanded && 'rotate-90')"
          aria-hidden="true"
          >&gt;</span
        >
        <span
          class="text-body-sm min-w-0 truncate font-sans"
          :class="state === 'disabled' ? 'text-on-surface-dim' : 'text-on-surface'"
          >{{ name }}</span
        >
        <span
          v-if="problem"
          class="text-label text-warning ml-auto shrink-0 font-mono uppercase"
          >{{ problem }}</span
        >
        <span
          v-else-if="state === 'preview-only'"
          class="text-label text-warning ml-auto shrink-0 font-mono uppercase"
          >{{ t('studio.properties.appearance.state.previewOnly') }}</span
        >
        <span
          v-else-if="state === 'not-drawn'"
          class="text-label text-on-surface-dim ml-auto shrink-0 font-mono uppercase"
          >{{ t('studio.properties.appearance.state.notDrawn') }}</span
        >
        <span
          v-else-if="!expanded && summary"
          class="text-label text-on-surface-dim min-w-0 flex-1 truncate text-right font-mono uppercase"
          >{{ summary }}</span
        >
      </button>
      <button
        type="button"
        role="switch"
        :aria-checked="effect.enabled"
        :aria-label="t('studio.properties.appearance.enable', { name })"
        :class="
          cn(
            'h-row w-xx-lg flex shrink-0 items-center justify-center disabled:cursor-not-allowed',
            inspectorFocusRingClass,
          )
        "
        :disabled="locked"
        @click="emit('toggle-enabled')"
      >
        <span
          class="size-sm border"
          :class="[
            effect.enabled ? 'border-accent bg-accent' : 'border-on-surface-dim',
            locked && 'border-on-surface-dim border-dashed',
            locked && effect.enabled && 'bg-on-surface-dim',
          ]"
        />
      </button>
      <button
        type="button"
        :class="
          cn(
            'h-row w-xx-lg text-on-surface-dim hover:text-on-surface flex shrink-0 items-center justify-center',
            'disabled:hover:text-on-surface-dim disabled:cursor-not-allowed disabled:opacity-50',
            inspectorFocusRingClass,
          )
        "
        :aria-label="t('studio.properties.appearance.actions', { name })"
        :aria-expanded="menuOpen"
        :disabled="locked"
        @click="emit('menu', $event.currentTarget as HTMLElement)"
      >
        <Icon
          name="mdi:dots-horizontal"
          class="size-lg"
          aria-hidden="true"
        />
      </button>
    </div>
    <div
      v-if="expanded"
      :id="bodyId"
      class="border-line p-xxx-sm border-t"
    >
      <slot />
    </div>
  </div>
</template>
