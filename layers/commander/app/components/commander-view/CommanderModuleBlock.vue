<script setup lang="ts">
import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import { planLabelClass, planSegmentClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { shownWidgets } from '../../application/commander-screen';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type { CommanderControl as Control, CommanderModule } from '../../models/commander-device.domain';
import { useCommanderProfileStore } from '../../store/commander-profile.store';
import { moduleClass } from './commander-classes';
import CommanderControl from './CommanderControl.vue';
import CommanderScreenPicture from './CommanderScreenPicture.vue';

const props = defineProps<{ module: CommanderModule }>();

const { t } = useI18n();
const profiles = useCommanderProfileStore();
const editor = useCommanderEditor();

/** Keys in the row over the screen of `core`. The rest are beside it. */
const CORE_ROW = 6;

const controls = (kind: Control['kind'], count: number): Control[] =>
  Array.from({ length: count }, (_, index) => ({ moduleUid: props.module.uid, kind, index }));

const keys = computed(() => controls('key', props.module.keys));
const encoders = computed(() => controls('encoder', props.module.encoders));
const faders = computed(() => controls('fader', props.module.faders));
const isStrip = computed(() => props.module.type === 'strip-master' || props.module.type === 'strip-channel');
const title = computed(() => t(`commander.module.${props.module.type}`));
const deckPages = computed(() => (props.module.type === 'deck' ? (profiles.draft?.keyPages ?? 1) : 1));
const warning = computed(() => {
  const { state, fault } = props.module;
  if (fault) {
    return t(`commander.fault.${fault}`);
  }
  return state === 'ready' ? null : t(`commander.moduleState.${state}`);
});
</script>

<template>
  <section
    :class="moduleClass"
    :aria-label="title"
    :data-commander-module="module.type"
  >
    <h3 :class="planLabelClass">{{ title }}</h3>
    <p
      v-if="warning"
      class="text-label text-warning w-0 min-w-full font-mono uppercase"
    >
      {{ warning }}
    </p>

    <template v-if="module.type === 'core'">
      <div class="gap-xxx-sm grid grid-cols-6">
        <CommanderControl
          v-for="control in keys.slice(0, CORE_ROW)"
          :key="control.index"
          :control="control"
          class="h-[6.4rem] w-[7.2rem]"
        />
      </div>
      <div class="gap-xxx-sm flex">
        <button
          type="button"
          class="border-line text-on-surface-dim hover:border-on-surface-dim p-xxx-sm h-[18rem] min-w-0 flex-1 border"
          :class="inspectorFocusRingClass"
          :aria-label="t('commander.screen.edit')"
          :title="t('commander.screen.edit')"
          data-commander-open-screen
          @click="editor.area.value = 'screen'"
        >
          <CommanderScreenPicture
            v-if="profiles.draft"
            :widgets="shownWidgets(profiles.draft)"
          />
        </button>
        <div class="gap-xxx-sm flex flex-col justify-end">
          <CommanderControl
            v-for="control in keys.slice(CORE_ROW)"
            :key="control.index"
            :control="control"
            class="h-[6.4rem] w-[7.2rem]"
          />
        </div>
      </div>
    </template>

    <template v-else-if="isStrip">
      <CommanderControl
        v-for="control in encoders"
        :key="`encoder-${control.index}`"
        :control="control"
        class="h-[7.6rem] w-[7.2rem]"
      />
      <CommanderControl
        v-for="control in faders"
        :key="`fader-${control.index}`"
        :control="control"
        class="h-[18rem] w-[7.2rem]"
      />
    </template>

    <template v-else>
      <div
        v-if="encoders.length > 0"
        class="gap-xxx-sm grid grid-cols-2"
      >
        <CommanderControl
          v-for="control in encoders"
          :key="`encoder-${control.index}`"
          :control="control"
          class="h-[7.6rem] w-full"
        />
      </div>
      <div
        v-if="keys.length > 0"
        class="gap-xxx-sm grid grid-cols-3"
      >
        <CommanderControl
          v-for="control in keys"
          :key="`key-${control.index}`"
          :control="control"
          class="size-[7.6rem]"
        />
      </div>
    </template>

    <div
      v-if="deckPages > 1"
      class="gap-x-tiny flex"
      role="group"
      :aria-label="t('commander.pages.label')"
    >
      <button
        v-for="page in deckPages"
        :key="page"
        type="button"
        :class="planSegmentClass((editor.pages[module.uid] ?? 0) === page - 1)"
        :aria-pressed="(editor.pages[module.uid] ?? 0) === page - 1"
        :aria-label="t('commander.pages.page', { n: page })"
        @click="editor.pages[module.uid] = page - 1"
      >
        {{ page }}
      </button>
    </div>
  </section>
</template>
