<script setup lang="ts">
import { useStudioSessionStore } from '../../../../studio/app/store/studio-session.store';
import { ACTIONS, targetMissing } from '../../application/commander-actions';
import { gesturesOf } from '../../application/commander-profile-edits';
import { targetName } from '../../application/commander-targets';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import { type CommanderControl, controlKey } from '../../models/commander-device.domain';
import type { CommanderActionKind, CommanderMapping } from '../../models/commander-profile.domain';
import { useCommanderStore } from '../../store/commander.store';
import { ACTION_DRAG_TYPE } from './action-drag';
import { controlClass } from './commander-classes';
import CommanderKeyPicture from './CommanderKeyPicture.vue';

const props = defineProps<{ control: CommanderControl }>();

const { t } = useI18n();
const commander = useCommanderStore();
const studio = useStudioSessionStore();
const editor = useCommanderEditor();

const key = computed(() => controlKey(props.control));
const mappings = computed(() =>
  gesturesOf(props.control.kind)
    .map((gesture) => editor.mappingOf(props.control, gesture))
    .filter((mapping): mapping is CommanderMapping => mapping !== null),
);
const first = computed(() => mappings.value[0] ?? null);
const missing = computed(() => mappings.value.some(({ action }) => targetMissing(action, studio.project)));
/** The device plays a demo by itself: the picture follows it, and says nothing about the profile. */
const inDemo = computed(() => commander.demoShown !== null);
const shown = computed(() => (commander.demoShown ?? commander.shown).get(key.value) ?? null);
const selected = computed(() => editor.selected.value !== null && controlKey(editor.selected.value) === key.value);
/** Lit under an action dragged from the list. */
const over = ref(false);

/** The deck shows a picture on this key. */
const face = computed(() => {
  const found = editor.faceOf(props.control);
  return !inDemo.value && found && found.kind !== 'text' ? found : null;
});

const label = computed(() => editor.labelOf(first.value));
const name = computed(() => t(`commander.control.${props.control.kind}`, { n: props.control.index + 1 }));
const description = computed(() => {
  const words = mappings.value.map((mapping) => {
    const target = targetName(mapping.action, studio.project);
    return `${t(`commander.gesture.${mapping.gesture}`)}: ${t(`commander.action.${mapping.action.kind}`)}${target ? ` · ${target}` : ''}`;
  });
  return [name.value, ...(words.length > 0 ? words : [t('commander.control.empty')])].join('\n');
});
const isLocal = computed(() => first.value !== null && ACTIONS[first.value.action.kind].local === true);

const classes = computed(() =>
  controlClass({
    selected: selected.value,
    touched: over.value || editor.touched.has(key.value),
    onProgram: shown.value?.onProgram ?? false,
    active: shown.value?.state === 'active',
    disabled: !inDemo.value && (first.value === null || (shown.value?.state === 'disabled' && !isLocal.value)),
    warning: (missing.value && !inDemo.value) || shown.value?.state === 'warning',
  }),
);
const level = computed(() => (props.control.kind === 'key' ? null : (shown.value?.value ?? null)));

function onDrop(event: DragEvent) {
  over.value = false;
  const kind = event.dataTransfer?.getData(ACTION_DRAG_TYPE);
  if (kind) {
    editor.assign(kind as CommanderActionKind, props.control);
  }
}
function onDragOver(event: DragEvent) {
  if (event.dataTransfer?.types.includes(ACTION_DRAG_TYPE)) {
    event.preventDefault();
    over.value = true;
  }
}
</script>

<template>
  <button
    type="button"
    :class="classes"
    :aria-pressed="selected"
    :aria-label="description"
    :title="description"
    :data-commander-control="key"
    @click="editor.select(control)"
    @dragover="onDragOver"
    @dragleave="over = false"
    @drop.prevent="onDrop"
  >
    <BaseFrameBrackets
      v-if="selected"
      corners="all"
    />
    <span
      v-if="control.kind === 'fader'"
      class="bg-surface-container-high w-tiny relative min-h-0 flex-1"
      aria-hidden="true"
    >
      <span
        class="absolute inset-x-0 bottom-0"
        :class="shown?.muted ? 'bg-on-surface-dim' : 'bg-accent'"
        :style="{ height: `${(level ?? 0) * 100}%` }"
      />
    </span>
    <CommanderKeyPicture
      v-if="face"
      class="absolute inset-0"
      :face="face"
      :label="first ? label : ''"
      :active="shown?.state === 'active'"
    />
    <span
      v-else
      class="text-body-x-sm line-clamp-2 w-full hyphens-auto break-words"
      >{{ inDemo ? '' : label || '–' }}</span
    >
    <span
      v-if="shown?.text"
      class="text-label w-full truncate font-mono uppercase tabular-nums"
    >
      {{ shown.text }}
    </span>
    <span
      v-if="control.kind === 'encoder'"
      class="bg-surface-container-high h-x-tiny relative w-full"
      aria-hidden="true"
    >
      <span
        class="absolute inset-y-0 left-0"
        :class="shown?.muted ? 'bg-on-surface-dim' : 'bg-accent'"
        :style="{ width: `${(level ?? 0) * 100}%` }"
      />
    </span>
  </button>
</template>
