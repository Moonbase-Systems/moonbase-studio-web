<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';

import { tourPlace } from '../application/tour-card-view';
import type { Tour } from '../models/tour.domain';
import { useTourStore } from '../store/tour.store';
import { useTourProgressStore } from '../store/tour-progress.store';

const { t } = useI18n();
const tours = useTourStore();
const progress = useTourProgressStore();

const open = ref(false);
/** Another device leads a tour, or something is on air. */
const startable = computed(() => tours.mode === 'none' && !tours.blocked);
/** Why no tour starts now. */
const notice = computed(() => {
  if (tours.mode === 'external') {
    return t('tour.blocked.external');
  }
  return tours.blocked ? t('tour.blocked.onAir') : null;
});

/** Why the tour on the demo project does not start, while the others do. */
function demoNotice(tour: Tour): string | null {
  if (tour.project !== 'demo' || !startable.value) {
    return null;
  }
  if (tours.demoTaken) {
    return t('tour.blocked.demoTaken');
  }
  return tours.demoFailed === tour.id ? t('tour.blocked.demoFailed') : null;
}

const noticeId = useId();
const rows = computed(() =>
  tours.available.map((tour) => ({
    id: tour.id,
    name: t(tour.nameKey),
    status: progress.statusOf(tour.id),
    place: tourPlace(tours.stepsOf(tour.id)),
    needsDemo: tour.project === 'demo',
    notice: demoNotice(tour),
    startable: startable.value && !(tour.project === 'demo' && tours.demoTaken),
  })),
);

// The menu is closed by then. It comes back with the reason, at the tour that did not start.
watch(
  () => tours.demoFailed,
  (failed) => {
    if (failed !== null) {
      open.value = true;
    }
  },
);
watch(open, (shown) => {
  if (!shown) {
    tours.closeDemoFailure();
  }
});

/** What to run once the menu is gone. */
let chosen: (() => void) | null = null;

function choose(run: () => void) {
  chosen = run;
  open.value = false;
}

/** The focus goes back to the button first: a step may open a list that closes when the focus moves away. */
function onCloseAutoFocus() {
  const run = chosen;
  chosen = null;
  if (run) {
    void nextTick(run);
  }
}

const actionClass =
  'text-body-sm h-control focus-visible:ring-accent focus-visible:ring-offset-surface-container shrink-0 whitespace-nowrap font-sans outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:text-on-surface-dim disabled:cursor-not-allowed';
const primaryClass = 'text-accent hover:text-accent-dim';
const secondaryClass = 'text-on-surface hover:text-accent';
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <BaseIconButton
        :label="t('tour.help.button')"
        :title="t('tour.help.button')"
        :class="['size-row', open && 'text-accent']"
        data-tour="help-menu"
      >
        <Icon
          name="mdi:help-circle-outline"
          class="size-x-lg"
          aria-hidden="true"
        />
      </BaseIconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        side="bottom"
        align="end"
        :side-offset="18"
        :collision-padding="{ bottom: 16, left: 16 }"
        :aria-label="t('tour.help.button')"
        class="border-line bg-surface-container relative z-50 flex max-h-[calc(100dvh-7.2rem)] w-[44rem] max-w-[calc(100vw-3.2rem)] flex-col border outline-none"
        data-tour-help
        @close-auto-focus="onCloseAutoFocus"
      >
        <BaseFrameBrackets corners="all" />
        <div class="p-md flex min-h-0 flex-col overflow-y-auto">
          <h2 class="text-label text-on-surface-dim font-mono uppercase">
            {{ t('tour.help.tours') }}
          </h2>
          <div role="status">
            <p
              v-if="notice"
              class="border-warning gap-xxx-sm px-x-sm py-xxx-sm mt-x-sm text-body-sm text-on-surface flex items-start border font-sans"
            >
              <span
                class="bg-warning size-xxx-sm mt-xxxx-sm shrink-0 rounded-full"
                aria-hidden="true"
              />
              {{ notice }}
            </p>
          </div>
          <ul class="mt-tiny flex flex-col">
            <li
              v-for="row in rows"
              :key="row.id"
              class="border-line py-x-sm gap-md flex items-center border-b"
              :data-tour-row="row.id"
            >
              <div class="gap-tiny flex min-w-0 flex-1 flex-col">
                <span :class="['text-body-md font-sans', row.startable ? 'text-on-surface' : 'text-on-surface-dim']">
                  {{ row.name }}
                </span>
                <span
                  v-if="row.notice"
                  :id="`${noticeId}-${row.id}`"
                  class="text-body-x-sm text-on-surface gap-tiny flex items-start font-sans"
                  role="status"
                >
                  <span
                    class="bg-warning size-xxx-sm mt-xxxx-sm shrink-0 rounded-full"
                    aria-hidden="true"
                  />
                  {{ row.notice }}
                </span>
                <span
                  v-else-if="row.status !== 'not-started' || row.needsDemo"
                  class="text-body-x-sm text-on-surface-dim gap-tiny flex items-center font-sans"
                >
                  <template v-if="row.status === 'in-progress'">{{ t('tour.help.inProgress', row.place) }}</template>
                  <template v-else-if="row.status === 'completed'">
                    <Icon
                      name="mdi:check"
                      class="text-accent size-md shrink-0"
                      aria-hidden="true"
                    />
                    {{ t('tour.help.completed') }}
                  </template>
                  <template v-else>{{ t('tour.help.needsDemo') }}</template>
                </span>
              </div>
              <button
                v-if="row.status === 'in-progress'"
                type="button"
                :class="[actionClass, primaryClass]"
                :aria-label="`${t('tour.help.resume')}: ${row.name}`"
                :aria-describedby="row.notice ? `${noticeId}-${row.id}` : undefined"
                :disabled="!row.startable"
                @click="choose(() => tours.resume(row.id))"
              >
                {{ t('tour.help.resume') }}
              </button>
              <button
                type="button"
                :class="[actionClass, row.status === 'not-started' ? primaryClass : secondaryClass]"
                :aria-label="`${t(row.status === 'not-started' ? 'tour.help.start' : 'tour.help.restart')}: ${row.name}`"
                :aria-describedby="row.notice ? `${noticeId}-${row.id}` : undefined"
                :disabled="!row.startable"
                @click="choose(() => tours.start(row.id))"
              >
                {{ t(row.status === 'not-started' ? 'tour.help.start' : 'tour.help.restart') }}
              </button>
            </li>
          </ul>
          <BaseToggleDot
            :label="t('tour.help.hints')"
            :model-value="!progress.hintsOff"
            label-typography="inspector"
            class="pt-x-sm justify-between"
            @update:model-value="progress.setHintsOff(!$event)"
          />
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
