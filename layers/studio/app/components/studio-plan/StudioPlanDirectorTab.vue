<script setup lang="ts">
import { cn } from '~/utils/index';

import { directorFormView, directorTabView, findPlugin } from '../../application/director-plugins-view';
import { pathSegments } from '../../application/path-segments';
import { useDirector } from '../../composables/useDirector';
import { directorSettingsOf, type DirectorValue } from '../../models/studio.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import DirectorPluginList from './DirectorPluginList.vue';
import DirectorPluginSettings from './DirectorPluginSettings.vue';
import { planButtonClass, planCaptionClass } from './studio-plan-classes';

const { t, locale } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const { availability, plugins, restart, restartFailed, isPreview } = useDirector();

const settings = computed(() => (store.project ? directorSettingsOf(store.project) : null));
const view = computed(() =>
  settings.value
    ? directorTabView({
        availability: availability.value,
        plugins: plugins.value,
        chosenId: settings.value.plugin,
        locale: locale.value,
      })
    : null,
);
const plugin = computed(() =>
  view.value?.connection === 'ready' ? findPlugin(plugins.value, view.value.chosenId) : null,
);
const groups = computed(() =>
  plugin.value?.id ? directorFormView(plugin.value, settings.value?.values[plugin.value.id], locale.value) : [],
);

const change = (key: string, value: DirectorValue | null) => {
  if (plugin.value?.id) {
    store.setDirectorValue(plugin.value.id, key, value);
  }
};

const commandFailed = ref(false);
const command = async (run: () => Promise<{ ok: boolean }>) => {
  commandFailed.value = false;
  if (!isPreview) {
    commandFailed.value = !(await run()).ok;
  }
};
</script>

<template>
  <p
    v-if="!view"
    class="text-body-sm text-on-surface-dim"
    data-studio-plan-director-tab
  >
    {{ t('studio.plan.panel.director.noProject') }}
  </p>
  <div
    v-else
    class="gap-md flex flex-col"
    data-studio-plan-director-tab
  >
    <h2 class="text-title text-on-surface font-light">{{ t('studio.plan.panel.director.title') }}</h2>
    <p :class="planCaptionClass">{{ t('studio.plan.panel.director.intro') }}</p>

    <template v-if="view.connection !== 'ready'">
      <p
        class="text-body-sm"
        :class="view.connection === 'old-bridge' ? 'text-warning' : 'text-on-surface-dim'"
        data-director-connection
      >
        {{ t(`studio.plan.panel.director.connection.${view.connection}`, { version: bridge.bridgeVersion ?? '?' }) }}
      </p>
      <template v-if="view.chosenId">
        <p class="text-body-sm text-on-surface break-words">
          {{ t('studio.plan.panel.director.connection.chosen', { id: view.chosenId }) }}
        </p>
        <button
          type="button"
          :class="cn(planButtonClass, 'self-start')"
          @click="store.setDirectorPlugin(null)"
        >
          {{ t('studio.plan.panel.director.list.clear') }}
        </button>
      </template>
    </template>

    <template v-else>
      <div
        v-if="view.missingId"
        role="alert"
        class="border-warning p-x-sm gap-tiny flex flex-col border"
        data-director-missing
      >
        <p class="text-body-sm text-warning break-words">
          {{ t('studio.plan.panel.director.missing.title', { id: view.missingId }) }}
        </p>
        <p :class="planCaptionClass">{{ t('studio.plan.panel.director.missing.fix') }}</p>
      </div>

      <p
        v-if="view.empty"
        class="text-body-sm text-on-surface-dim"
        data-director-empty
      >
        {{ t('studio.plan.panel.director.empty') }}
      </p>

      <DirectorPluginList
        :choices="view.choices"
        :chosen-id="view.chosenId"
        @choose="store.setDirectorPlugin($event)"
      />

      <section
        v-if="view.invalid.length > 0"
        class="gap-tiny flex flex-col"
        data-director-invalid
      >
        <h3 class="text-body-sm text-on-surface">{{ t('studio.plan.panel.director.invalid') }}</h3>
        <ul class="gap-xxx-sm flex flex-col">
          <li
            v-for="entry in view.invalid"
            :key="entry.folder"
            class="text-body-x-sm break-words"
          >
            <span class="text-on-surface">{{ entry.folder }}: </span>
            <span class="text-error">{{ t(`studio.plan.panel.director.errors.${entry.problem.key}`) }}</span>
            <span class="text-on-surface-dim block font-mono">{{ entry.problem.message }}</span>
          </li>
        </ul>
      </section>

      <div class="gap-tiny flex flex-col">
        <p :class="planCaptionClass">{{ t('studio.plan.panel.director.folder') }}</p>
        <p class="text-body-x-sm text-on-surface select-all break-words font-mono">
          <template
            v-for="(part, index) in pathSegments(view.dir ?? '')"
            :key="index"
          >
            <span>{{ part }}</span>
            <wbr />
          </template>
        </p>
        <div class="gap-xxx-sm flex flex-wrap">
          <button
            v-if="view.canOpenFolder"
            type="button"
            :class="planButtonClass"
            data-director-open-folder
            @click="command(bridge.openDirectorFolder)"
          >
            {{ t('studio.plan.panel.director.openFolder') }}
          </button>
          <button
            type="button"
            :class="planButtonClass"
            data-director-rescan
            @click="command(bridge.rescanDirectorPlugins)"
          >
            {{ t('studio.plan.panel.director.rescan') }}
          </button>
          <button
            v-if="view.canRestart"
            type="button"
            :class="planButtonClass"
            data-director-restart
            @click="restart"
          >
            {{ t('studio.plan.panel.director.restart') }}
          </button>
        </div>
        <p
          v-if="commandFailed || restartFailed"
          role="alert"
          class="text-body-x-sm text-error"
        >
          {{ t('studio.plan.panel.director.refused') }}
        </p>
      </div>

      <DirectorPluginSettings
        v-if="groups.length > 0"
        :groups="groups"
        @change="change"
      />
    </template>
  </div>
</template>
