<script setup lang="ts">
import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
  planSegmentClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioPlanNumberField from '../../../../studio/app/components/studio-plan/StudioPlanNumberField.vue';
import {
  freePlace,
  SCREEN_GRID,
  SCREEN_LAYOUTS,
  shownWidgets,
  smallestOf,
  WIDGET_KINDS,
  withLayout,
  withNewWidget,
  withoutWidget,
  withWidgetAt,
} from '../../application/commander-screen';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type { CommanderProfile, CommanderWidget } from '../../models/commander-profile.domain';
import { useCommanderStore } from '../../store/commander.store';
import { useCommanderProfileStore } from '../../store/commander-profile.store';

/** The session view of the 7 inch screen: a ready layout, or widgets the person puts on the grid. */
const { t } = useI18n();
const commander = useCommanderStore();
const profiles = useCommanderProfileStore();
const editor = useCommanderEditor();

/** Keys in the row over the screen. Their labels stand at its upper edge. */
const CORE_ROW = 6;
const keyLabels = computed(() => {
  const core = commander.device?.modules.find(({ type }) => type === 'core');
  return Array.from({ length: CORE_ROW }, (_, index) => {
    const key = core && ({ moduleUid: core.uid, kind: 'key', index } as const);
    return key ? editor.labelOf(editor.mappingOf(key, 'press') ?? editor.mappingOf(key, 'hold')) : '';
  });
});

const chosen = ref<number | null>(null);
const refused = ref(false);
/** The profile as it will be when the hand lets go. One drag is one step of undo. */
const dragged = shallowRef<CommanderProfile | null>(null);
const shown = computed(() => dragged.value ?? profiles.draft);
const own = computed(() => shown.value?.layout === 'custom');
const widgets = computed(() =>
  own.value ? (shown.value?.widgets ?? []) : shown.value ? shownWidgets(shown.value) : [],
);
const widget = computed(() => (own.value && chosen.value !== null ? (widgets.value[chosen.value] ?? null) : null));
const canAdd = (kind: CommanderWidget['kind']) => freePlace(widgets.value, kind) !== null;

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;
const place = ({ column, row, columns, rows }: CommanderWidget) => ({
  left: percent(column, SCREEN_GRID.columns),
  top: percent(row, SCREEN_GRID.rows),
  width: percent(columns, SCREEN_GRID.columns),
  height: percent(rows, SCREEN_GRID.rows),
});

const chooseLayout = (layout: CommanderProfile['layout']) => {
  chosen.value = null;
  profiles.edit((profile) => withLayout(profile, layout));
};

function change(index: number, next: Partial<Omit<CommanderWidget, 'kind'>>) {
  const before = profiles.draft;
  profiles.edit((profile) => withWidgetAt(profile, index, next));
  refused.value = profiles.draft === before;
}

function add(kind: CommanderWidget['kind']) {
  profiles.edit((profile) => withNewWidget(profile, kind));
  chosen.value = (profiles.draft?.widgets.length ?? 0) - 1;
}

function remove(index: number) {
  profiles.edit((profile) => withoutWidget(profile, index));
  chosen.value = null;
}

const grid = useTemplateRef<HTMLElement>('grid');
let grab: { index: number; x: number; y: number; from: CommanderWidget; resize: boolean } | null = null;

function onDown(event: PointerEvent, index: number, resize: boolean) {
  const from = widgets.value[index];
  if (!own.value || event.button !== 0 || !from) {
    return;
  }
  chosen.value = index;
  refused.value = false;
  grab = { index, x: event.clientX, y: event.clientY, from, resize };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function onMove(event: PointerEvent) {
  const { draft } = profiles;
  if (!grab || !grid.value || !draft) {
    return;
  }
  const { index, x, y, from, resize } = grab;
  const box = grid.value.getBoundingClientRect();
  const across = Math.round(((event.clientX - x) / box.width) * SCREEN_GRID.columns);
  const down = Math.round(((event.clientY - y) / box.height) * SCREEN_GRID.rows);
  const smallest = smallestOf(from.kind);
  const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  const next = resize
    ? {
        columns: between(from.columns + across, smallest.columns, SCREEN_GRID.columns - from.column),
        rows: between(from.rows + down, smallest.rows, SCREEN_GRID.rows - from.row),
      }
    : {
        column: between(from.column + across, 0, SCREEN_GRID.columns - from.columns),
        row: between(from.row + down, 0, SCREEN_GRID.rows - from.rows),
      };
  // Over another widget the last free place stays.
  const same = Object.entries(next).every(([side, value]) => from[side as keyof typeof next] === value);
  const moved = withWidgetAt(draft, index, next);
  if (same) {
    dragged.value = null;
  } else if (moved !== draft) {
    dragged.value = moved;
  }
}

function onUp() {
  const done = dragged.value;
  grab = null;
  dragged.value = null;
  if (done) {
    profiles.edit((profile) => ({ ...profile, widgets: done.widgets }));
  }
}

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function onKey(event: KeyboardEvent, index: number) {
  const now = widgets.value[index];
  const step = STEPS[event.key];
  if (!own.value || !now || event.ctrlKey || event.altKey || event.metaKey) {
    return;
  }
  if (step) {
    event.preventDefault();
    const [across, down] = step;
    chosen.value = index;
    change(
      index,
      event.shiftKey
        ? { columns: now.columns + across, rows: now.rows + down }
        : { column: now.column + across, row: now.row + down },
    );
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    remove(index);
  }
}

const fields = computed(() => {
  const now = widget.value;
  if (!now) {
    return [];
  }
  const smallest = smallestOf(now.kind);
  return [
    { side: 'column', value: now.column + 1, min: 1, max: SCREEN_GRID.columns },
    { side: 'row', value: now.row + 1, min: 1, max: SCREEN_GRID.rows },
    { side: 'columns', value: now.columns, min: smallest.columns, max: SCREEN_GRID.columns },
    { side: 'rows', value: now.rows, min: smallest.rows, max: SCREEN_GRID.rows },
  ] as const;
});
const onField = (side: 'column' | 'row' | 'columns' | 'rows', value: number) => {
  if (chosen.value !== null) {
    const whole = Math.round(value);
    change(chosen.value, { [side]: side === 'column' || side === 'row' ? whole - 1 : whole });
  }
};

// The next change of any kind answers the last refusal.
watch(
  () => profiles.draft,
  () => {
    refused.value = false;
  },
  { flush: 'sync' },
);

// Undo can take the chosen widget away.
watch(
  () => widgets.value.length,
  (count) => {
    if (chosen.value !== null && chosen.value >= count) {
      chosen.value = null;
    }
  },
);
</script>

<template>
  <section
    class="gap-md p-md mx-auto flex min-h-0 w-full max-w-[96rem] flex-1 flex-col overflow-y-auto"
    :aria-label="t('commander.module.screen')"
    data-commander-screen
  >
    <div
      class="flex"
      role="group"
      :aria-label="t('commander.screen.layout')"
    >
      <button
        v-for="layout in SCREEN_LAYOUTS"
        :key="layout"
        type="button"
        :class="planSegmentClass(shown?.layout === layout)"
        :aria-pressed="shown?.layout === layout"
        :data-commander-layout="layout"
        @click="chooseLayout(layout)"
      >
        {{ t(`commander.layout.${layout}`) }}
      </button>
    </div>

    <div class="border-line bg-surface flex aspect-[1024/600] w-full shrink-0 flex-col border">
      <div class="border-line text-label text-on-surface-dim grid h-[6%] grid-cols-6 items-center border-b font-mono">
        <span
          v-for="(label, index) in keyLabels"
          :key="index"
          class="truncate text-center uppercase tracking-normal"
        >
          {{ label }}
        </span>
      </div>
      <div class="border-line text-body-sm text-on-surface flex h-[8%] items-center justify-center border-b">
        {{ shown?.name }}
      </div>
      <div class="p-x-sm min-h-0 flex-1">
        <div
          ref="grid"
          class="relative size-full"
        >
          <div
            v-for="(item, index) in widgets"
            :key="index"
            class="p-x-tiny absolute [container-type:size]"
            :style="place(item)"
          >
            <div
              class="relative size-full border"
              :class="own && chosen === index ? 'border-accent' : 'border-line'"
            >
              <button
                type="button"
                class="gap-xxx-sm p-x-sm flex size-full select-none flex-col items-start justify-start overflow-hidden text-left"
                :class="[
                  inspectorFocusRingClass,
                  own ? 'cursor-grab touch-none active:cursor-grabbing' : 'cursor-default',
                  own && chosen === index ? 'text-accent' : 'text-on-surface-dim',
                ]"
                :disabled="!own"
                :aria-label="
                  t('commander.screen.widgetAt', {
                    name: t(`commander.widget.${item.kind}`),
                    column: item.column + 1,
                    row: item.row + 1,
                    columns: item.columns,
                    rows: item.rows,
                  })
                "
                :aria-pressed="own ? chosen === index : undefined"
                :data-commander-widget="item.kind"
                @click="chosen = index"
                @pointerdown="onDown($event, index, false)"
                @pointermove="onMove"
                @lostpointercapture="onUp"
                @keydown="onKey($event, index)"
              >
                <span class="text-label font-mono uppercase">{{ t(`commander.widget.${item.kind}`) }}</span>
                <span
                  :class="planCaptionClass"
                  class="[@container(max-height:8rem)]:hidden"
                >
                  {{ t(`commander.widgetAbout.${item.kind}`) }}
                </span>
              </button>
              <span
                v-if="own"
                class="border-on-surface-dim hover:border-accent size-md absolute bottom-0 right-0 cursor-nwse-resize touch-none border-b-2 border-r-2"
                aria-hidden="true"
                data-commander-resize
                @pointerdown="onDown($event, index, true)"
                @pointermove="onMove"
                @lostpointercapture="onUp"
              />
            </div>
          </div>
          <p
            v-if="own && widgets.length === 0"
            class="text-body-sm text-on-surface-dim absolute inset-0 flex items-center justify-center"
          >
            {{ t('commander.screen.empty') }}
          </p>
        </div>
      </div>
    </div>

    <p
      v-if="!own"
      :class="planCaptionClass"
    >
      {{ t('commander.screen.readyHint') }}
    </p>
    <template v-else>
      <div
        class="gap-xxx-sm flex flex-col"
        role="group"
        :aria-label="t('commander.screen.add')"
      >
        <span :class="planLabelClass">{{ t('commander.screen.add') }}</span>
        <div class="gap-xxx-sm flex flex-wrap">
          <button
            v-for="kind in WIDGET_KINDS"
            :key="kind"
            type="button"
            :class="planButtonClass"
            :disabled="!canAdd(kind)"
            :data-commander-add-widget="kind"
            @click="add(kind)"
          >
            {{ t(`commander.widget.${kind}`) }}
          </button>
        </div>
      </div>
      <div
        v-if="widget && chosen !== null"
        class="gap-x-sm grid grid-cols-5 items-end"
      >
        <StudioPlanNumberField
          v-for="{ side, value, min, max } in fields"
          :key="side"
          :label="t(`commander.screen.${side}`)"
          :model-value="value"
          :step="1"
          :min="min"
          :max="max"
          @commit="onField(side, $event)"
        />
        <button
          type="button"
          :class="planButtonClass"
          data-commander-remove-widget
          @click="remove(chosen)"
        >
          {{ t('commander.screen.remove') }}
        </button>
      </div>
      <p
        :class="refused ? 'text-body-x-sm text-warning' : planCaptionClass"
        role="status"
      >
        {{ refused ? t('commander.screen.taken') : t('commander.screen.hint') }}
      </p>
    </template>
  </section>
</template>
