<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuItemIndicator,
  ContextMenuPortal,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from 'reka-ui';

import { cn } from '~/utils/index';

import type { SceneEntryTransition, sceneEntryTransition } from '../../application/commands/scene-commands';
import { sceneTransitionChoices } from '../../application/scene-transition-choices';
import { SceneContextMenuControl, type SceneContextMenuControlHandle } from './scene-context-menu-control';

const props = defineProps<{
  canDelete: boolean;
  canRename: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Bridge has a loaded project and can switch Program to this scene. */
  canSetProgram?: boolean;
  /** How the scene enters Program now. */
  entryTransition: ReturnType<typeof sceneEntryTransition>;
  /** A Bridge is connected and does not fade (no `scene_transitions`). */
  bridgeCuts?: boolean;
}>();

const emit = defineEmits<{
  delete: [];
  rename: [];
  moveUp: [];
  moveDown: [];
  setProgram: [];
  setTransition: [choice: SceneEntryTransition];
}>();

const { t } = useI18n();

const choices = computed(() => sceneTransitionChoices(props.entryTransition));
const checkedKey = computed(() => choices.value.find((item) => item.checked)?.key ?? '');

function choiceLabel(choice: SceneEntryTransition): string {
  return choice.kind === 'cut'
    ? t('studio.contextMenu.transitionCut')
    : t('studio.contextMenu.transitionFade', { ms: choice.durationMs });
}

const control = ref<SceneContextMenuControlHandle | null>(null);
/** The menu was opened by `show`, so the rest of the page has to stay usable beside it. */
const besidePage = ref(false);

async function show(at: { x: number; y: number }) {
  besidePage.value = true;
  await nextTick();
  control.value?.open(at);
}

function hide() {
  control.value?.close();
}

function onUpdateOpen(open: boolean) {
  if (!open) {
    besidePage.value = false;
  }
}

defineExpose({ show, hide });

const itemClass =
  'flex h-control cursor-pointer items-center px-x-sm font-sans text-body-sm text-on-surface outline-none data-[highlighted]:bg-surface-container-high data-[disabled]:pointer-events-none data-[disabled]:text-on-surface-dim';
</script>

<template>
  <ContextMenuRoot
    :modal="!besidePage"
    @update:open="onUpdateOpen"
  >
    <SceneContextMenuControl ref="control" />
    <ContextMenuTrigger as-child>
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent
        data-scene-context-menu
        data-tour="scene-menu"
        :class="cn('border-line bg-surface-container p-tiny z-50 min-w-[20.8rem] border outline-none')"
      >
        <ContextMenuItem
          :class="itemClass"
          :disabled="!canSetProgram"
          @select="emit('setProgram')"
        >
          {{ t('studio.contextMenu.setProgram') }}
        </ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger
            data-scene-transition-trigger
            :class="cn(itemClass, 'gap-x-md justify-between')"
          >
            {{ t('studio.contextMenu.transition') }}
            <IconChevronRight class="size-4" />
          </ContextMenuSubTrigger>
          <ContextMenuPortal>
            <ContextMenuSubContent
              data-scene-transition-menu
              :class="cn('border-line bg-surface-container p-tiny z-50 min-w-[20.8rem] border outline-none')"
            >
              <ContextMenuRadioGroup :model-value="checkedKey">
                <ContextMenuRadioItem
                  v-for="item in choices"
                  :key="item.key"
                  :value="item.key"
                  :class="cn(itemClass, 'gap-x-sm')"
                  @select="emit('setTransition', item.choice)"
                >
                  <span class="flex size-4 items-center justify-center">
                    <ContextMenuItemIndicator class="size-1.5 rounded-full bg-current" />
                  </span>
                  {{ choiceLabel(item.choice) }}
                </ContextMenuRadioItem>
              </ContextMenuRadioGroup>
              <p
                v-if="entryTransition.kind === 'other'"
                class="px-x-sm py-tiny text-body-sm text-on-surface-dim font-sans"
              >
                {{ t('studio.contextMenu.transitionOther', { type: entryTransition.type }) }}
              </p>
              <p
                v-if="bridgeCuts"
                data-scene-transition-note
                class="px-x-sm py-tiny text-body-sm text-on-surface-dim font-sans"
              >
                {{ t('studio.contextMenu.transitionNoBridge') }}
              </p>
            </ContextMenuSubContent>
          </ContextMenuPortal>
        </ContextMenuSub>
        <ContextMenuSeparator class="my-tiny bg-line h-px" />
        <ContextMenuItem
          :class="itemClass"
          :disabled="!canRename"
          @select="emit('rename')"
        >
          {{ t('studio.contextMenu.rename') }}
        </ContextMenuItem>
        <ContextMenuItem
          :class="itemClass"
          :disabled="!canDelete"
          @select="emit('delete')"
        >
          {{ t('studio.sceneList.delete') }}
        </ContextMenuItem>
        <ContextMenuSeparator class="my-tiny bg-line h-px" />
        <ContextMenuItem
          :class="itemClass"
          :disabled="!canMoveUp"
          @select="emit('moveUp')"
        >
          {{ t('studio.contextMenu.moveUp') }}
        </ContextMenuItem>
        <ContextMenuItem
          :class="itemClass"
          :disabled="!canMoveDown"
          @select="emit('moveDown')"
        >
          {{ t('studio.contextMenu.moveDown') }}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
