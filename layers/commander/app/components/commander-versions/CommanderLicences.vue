<script setup lang="ts">
import {
  planButtonClass,
  planLabelClass,
  planRowClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { loadLicences } from '../../application/commander-licences';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type { CommanderLicencePart } from '../../models/commander-licences.domain';

/** What others made for the Commander, with the full text of each licence. */
const { t } = useI18n();
const editor = useCommanderEditor();

const parts = shallowRef<CommanderLicencePart[]>([]);
const failed = ref(false);
onMounted(async () => {
  try {
    parts.value = await loadLicences();
  } catch {
    failed.value = true;
  }
});

const selected = ref(0);
const current = computed(() => parts.value[selected.value] ?? null);
const nameOf = ({ name, version }: CommanderLicencePart) => (version ? `${name} ${version}` : name);
const placeOf = ({ modules }: CommanderLicencePart) =>
  modules.map((module) => t(`commander.licences.place.${module}`)).join(', ');

const text = useTemplateRef<HTMLElement>('text');
watch(selected, () => text.value?.scrollTo({ top: 0 }), { flush: 'post' });
</script>

<template>
  <section
    class="gap-x-lg p-x-lg mx-auto flex min-h-0 w-full max-w-[128rem] flex-1 flex-col"
    :aria-label="t('commander.licences.title')"
    data-commander-licences
  >
    <header class="gap-x-sm flex flex-wrap items-end">
      <div class="mr-auto">
        <p :class="planLabelClass">{{ t('commander.versions.caption') }}</p>
        <h2 class="text-title text-on-surface font-light">{{ t('commander.licences.title') }}</h2>
      </div>
      <button
        type="button"
        :class="planButtonClass"
        data-commander-licences-close
        @click="editor.page.value = 'versions'"
      >
        {{ `‹ ${t('commander.versions.title')}` }}
      </button>
    </header>

    <p
      v-if="failed"
      class="text-body-sm text-error"
      role="alert"
    >
      {{ t('commander.licences.failed') }}
    </p>
    <div
      v-else-if="current"
      class="gap-xxxx-lg grid min-h-0 flex-1 grid-rows-2 lg:grid-cols-2 lg:grid-rows-1"
    >
      <div class="flex min-h-0 flex-col">
        <h3
          :class="planLabelClass"
          class="border-line pb-xxx-sm border-b tabular-nums"
        >
          {{ t('commander.licences.count', { n: parts.length }) }}
        </h3>
        <ul class="min-h-0 flex-1 overflow-y-auto">
          <li
            v-for="(part, index) in parts"
            :key="part.name"
            class="border-line border-b"
          >
            <button
              type="button"
              :class="planRowClass(index === selected)"
              :aria-pressed="index === selected"
              data-commander-licence
              @click="selected = index"
            >
              <span class="shrink-0">{{ nameOf(part) }}</span>
              <span class="text-body-x-sm text-on-surface-dim mr-auto truncate">{{ placeOf(part) }}</span>
              <span class="text-body-x-sm shrink-0">{{ part.licence }}</span>
            </button>
          </li>
        </ul>
      </div>
      <div class="flex min-h-0 min-w-0 flex-col">
        <h3
          :class="planLabelClass"
          class="border-line pb-xxx-sm border-b"
        >
          {{ `${nameOf(current)} · ${current.licence}` }}
        </h3>
        <pre
          ref="text"
          class="text-body-x-sm text-on-surface py-x-sm focus-visible:ring-accent min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap font-mono outline-none focus-visible:ring-2 focus-visible:ring-inset"
          tabindex="0"
          data-commander-licence-text
          >{{ current.text }}</pre
        >
      </div>
    </div>
  </section>
</template>
