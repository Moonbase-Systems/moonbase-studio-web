<script setup lang="ts">
import {
  planCaptionClass,
  planLabelClass,
  planRowClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { optionBoxClass } from '../../../../studio/app/components/studio-top-bar/studio-option-classes';
import { type ActionGroup, ACTIONS } from '../../application/commander-actions';
import { actionFits, gesturesOf } from '../../application/commander-profile-edits';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type { CommanderActionKind } from '../../models/commander-profile.domain';
import { ACTION_DRAG_TYPE } from './action-drag';

const { t } = useI18n();
const editor = useCommanderEditor();
const search = ref('');
const searchId = useId();

const GROUPS: readonly ActionGroup[] = ['scenes', 'director', 'output', 'audio', 'media', 'commander'];
const kinds = Object.keys(ACTIONS) as CommanderActionKind[];

/** Without accents, so "glosnosc" finds "Głośność". `ł` has no accent to take off. */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l');

const groups = computed(() => {
  const words = plain(search.value).split(/\s+/).filter(Boolean);
  return GROUPS.map((group) => {
    const title = t(`commander.group.${group}`);
    const items = kinds
      .filter((kind) => ACTIONS[kind].group === group && !ACTIONS[kind].hidden)
      .map((kind) => ({ kind, name: t(`commander.action.${kind}`) }))
      .filter(({ name }) => words.every((word) => plain(`${title} ${name}`).includes(word)));
    return { group, title, items };
  }).filter(({ items }) => items.length > 0);
});

const fits = (kind: CommanderActionKind) => {
  const control = editor.selected.value;
  return control !== null && gesturesOf(control.kind).some((gesture) => actionFits(kind, gesture));
};

function onDragStart(event: DragEvent, kind: CommanderActionKind) {
  event.dataTransfer?.setData(ACTION_DRAG_TYPE, kind);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy';
  }
}
</script>

<template>
  <aside
    class="gap-x-sm p-md flex min-h-0 flex-col overflow-hidden"
    :aria-label="t('commander.actions.title')"
    data-tour="commander-actions"
  >
    <label
      :for="searchId"
      :class="planLabelClass"
    >
      {{ t('commander.actions.title') }}
    </label>
    <input
      :id="searchId"
      v-model="search"
      type="search"
      autocomplete="off"
      :class="[optionBoxClass, 'flex-none']"
      :placeholder="t('commander.actions.search')"
    />
    <p :class="planCaptionClass">
      {{ editor.selected.value ? t('commander.actions.hintAssign') : t('commander.actions.hintSelect') }}
    </p>
    <div class="gap-md flex min-h-0 flex-1 flex-col overflow-y-auto">
      <section
        v-for="{ group, title, items } in groups"
        :key="group"
        class="flex flex-col"
      >
        <h3 :class="[planLabelClass, 'mb-tiny']">{{ title }}</h3>
        <ul>
          <li
            v-for="{ kind, name } in items"
            :key="kind"
          >
            <button
              type="button"
              draggable="true"
              :class="[
                planRowClass(editor.mapping.value?.action.kind === kind),
                editor.selected.value && !fits(kind) && 'text-on-surface-dim',
              ]"
              :aria-disabled="!fits(kind)"
              :data-commander-action="kind"
              @click="fits(kind) && editor.assign(kind)"
              @dragstart="onDragStart($event, kind)"
            >
              <span class="truncate">{{ name }}</span>
              <span
                v-if="ACTIONS[kind].input !== 'button'"
                class="text-label text-on-surface-dim font-mono uppercase"
              >
                {{ t('commander.actions.value') }}
              </span>
            </button>
          </li>
        </ul>
      </section>
      <p
        v-if="groups.length === 0"
        :class="planCaptionClass"
        role="status"
      >
        {{ t('commander.actions.none') }}
      </p>
    </div>
  </aside>
</template>
