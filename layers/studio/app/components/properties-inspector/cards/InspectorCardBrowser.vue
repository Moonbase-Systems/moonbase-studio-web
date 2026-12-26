<script setup lang="ts">
import { cn } from '~/utils/index';

import { browserSourceNote } from '../../../application/bridge-browser-source';
import { BROWSER_PACKAGE_ID, browserPackageView, packageMegabytes } from '../../../application/director-modules-view';
import { useBridgePackageCommands } from '../../../composables/useBridgePackageCommands';
import { useStudioAudioDevices } from '../../../composables/useStudioAudioDevices';
import { visualSoundChannel } from '../../../models/audio.domain';
import type { BrowserElement } from '../../../models/scene-elements';
import { BROWSER_TAB_AUDIO_DEVICE_ID } from '../../../models/source.domain';
import { useBridgeConnectionStore } from '../../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../../store/studio-session.store';
import {
  inspectorControlTextClass,
  inspectorFieldShellClass,
  inspectorLabelClass,
  inspectorRowClass,
  inspectorToggleClass,
} from '../inspector-control-classes';
import LayerSoundControls from '../LayerSoundControls.vue';

const props = defineProps<{
  element: BrowserElement;
}>();

const { t, locale } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const devices = useStudioAudioDevices();

const textControlClass = inspectorControlTextClass;
const labelClass = inspectorLabelClass;
const rowClass = inspectorRowClass;
const fieldShellClass = cn(inspectorFieldShellClass, 'flex-1');

const source = computed(() => {
  const linked = store.project?.sources.find((item) => item.id === props.element.sourceId);
  return linked?.type === 'browser' ? linked : null;
});

/** The page's own channel, which Bridge puts on Program. */
const channel = computed(() =>
  source.value ? visualSoundChannel(store.project?.audioMixer.channels ?? [], source.value) : undefined,
);
const showsChannel = computed(() => bridge.playsBrowserAudio || channel.value !== undefined);
/** The sound of this browser tab: the way without Bridge, and a project that already uses it. */
const pageAudio = computed(() => source.value?.audio === true);
const showsTabAudio = computed(() => pageAudio.value || !showsChannel.value);
const engine = computed(() => browserPackageView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules));
const {
  installing: engineInstalling,
  refused: engineRefused,
  install: installEngine,
} = useBridgePackageCommands(BROWSER_PACKAGE_ID);
const engineSize = computed(() => packageMegabytes(engine.value?.sizeBytes ?? 0, locale.value));
const note = computed(() =>
  source.value
    ? browserSourceNote({
        sessionUsable: bridge.isSessionUsable,
        drawsBrowserSources: bridge.drawsBrowserSources,
        playsBrowserAudio: bridge.playsBrowserAudio,
        onLinux: bridge.hello?.os === 'linux',
        engine: engine.value,
        error: bridge.sourceErrors[source.value.id],
      })
    : null,
);
const hintId = computed(() => (source.value ? `browser-audio-${source.value.id}` : undefined));

function tabAudioSource() {
  return store.project?.sources.find((item) => item.type === 'audio' && item.deviceId === BROWSER_TAB_AUDIO_DEVICE_ID);
}

function stopStream(stream: MediaStream | null) {
  if (!stream) {
    return;
  }
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function selectTabChannel() {
  const audio = tabAudioSource();
  const channel = store.project?.audioMixer.channels.find((item) => audio && item.sourceIds.includes(audio.id));
  if (channel) {
    store.selectGlobalChannel(channel.id);
  }
}

async function togglePageAudio() {
  const linked = source.value;
  if (!linked) {
    return;
  }
  if (linked.audio === true) {
    store.setBrowserPageAudio(linked.id, false);
    return;
  }
  const stream = devices.browserTabLive ? null : await devices.captureBrowserTab();
  if (!devices.browserTabLive && !stream) {
    return;
  }
  const result = store.setBrowserPageAudio(linked.id, true);
  if (!result.ok) {
    stopStream(stream);
    return;
  }
  const audio = tabAudioSource();
  if (stream && audio) {
    devices.attachBrowserTab(audio.id, stream);
  } else {
    stopStream(stream);
  }
  selectTabChannel();
}

async function connectPageAudio() {
  const linked = source.value;
  if (!linked) {
    return;
  }
  const stream = await devices.captureBrowserTab();
  if (!stream) {
    return;
  }
  if (!tabAudioSource()) {
    const healed = store.setBrowserPageAudio(linked.id, true);
    if (!healed.ok) {
      stopStream(stream);
      return;
    }
  }
  const audio = tabAudioSource();
  if (!audio) {
    stopStream(stream);
    return;
  }
  devices.attachBrowserTab(audio.id, stream);
  selectTabChannel();
}

const urlDraft = ref('');
const urlFocused = ref(false);

watch(
  () => source.value?.url,
  (url) => {
    if (!urlFocused.value) {
      urlDraft.value = url ?? '';
    }
  },
  { immediate: true },
);

function commitUrl() {
  const linked = source.value;
  const url = urlDraft.value.trim();
  if (!linked || url === linked.url) {
    return;
  }
  const result = store.updateBrowserSource(linked.id, { url });
  if (!result.ok) {
    urlDraft.value = linked.url;
  }
}

function commitInterval(raw: string) {
  const linked = source.value;
  const value = Number(raw);
  if (!linked || !Number.isFinite(value)) {
    return;
  }
  store.updateBrowserSource(linked.id, {
    refreshSettings: { intervalMs: value <= 0 ? null : value },
  });
}

function toggleRefreshOnActivate() {
  const linked = source.value;
  if (!linked) {
    return;
  }
  store.updateBrowserSource(linked.id, {
    refreshSettings: { refreshOnActivate: !linked.refreshSettings.refreshOnActivate },
  });
}

function toggleBypassCache() {
  const linked = source.value;
  if (!linked) {
    return;
  }
  store.updateBrowserSource(linked.id, {
    refreshSettings: { bypassCache: !linked.refreshSettings.bypassCache },
  });
}

function toggleClass(active: boolean) {
  return inspectorToggleClass(active);
}
</script>

<template>
  <div
    v-if="source"
    class="gap-xxx-sm flex w-full min-w-0 flex-col items-stretch"
  >
    <div :class="cn(rowClass, 'flex-nowrap')">
      <span :class="labelClass">{{ t('studio.properties.labels.browserUrl') }}</span>
      <label :class="fieldShellClass">
        <input
          v-model="urlDraft"
          type="text"
          inputmode="url"
          spellcheck="false"
          :placeholder="t('studio.properties.labels.browserUrlPlaceholder')"
          :class="
            cn(
              textControlClass,
              'placeholder:text-on-surface-dim min-w-0 flex-1 border-0 bg-transparent p-0 outline-none',
            )
          "
          @focus="urlFocused = true"
          @blur="
            urlFocused = false;
            commitUrl();
          "
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
      </label>
    </div>

    <LayerSoundControls
      v-if="showsChannel"
      :source-id="source.id"
      :channel="channel"
    />
    <div
      v-if="showsTabAudio"
      :class="rowClass"
    >
      <button
        type="button"
        :class="toggleClass(pageAudio)"
        :aria-pressed="pageAudio"
        :aria-describedby="pageAudio ? hintId : undefined"
        @click="togglePageAudio"
      >
        {{ t(showsChannel ? 'studio.properties.labels.browserTabAudio' : 'studio.properties.labels.browserAudio') }}
      </button>
      <button
        v-if="pageAudio && !devices.browserTabLive"
        type="button"
        :class="toggleClass(false)"
        @click="connectPageAudio"
      >
        {{ t('studio.properties.labels.browserAudioConnect') }}
      </button>
    </div>
    <p
      v-if="pageAudio"
      :id="hintId"
      class="text-label text-on-surface-dim"
    >
      {{ t('studio.properties.labels.browserAudioHint') }}
    </p>

    <div :class="rowClass">
      <BaseScrubField
        compact
        :label="t('studio.properties.labels.refreshInterval')"
        field-suffix="horizontal"
        suffix="ms"
        field-class="w-[72px]"
        :model-value="source.refreshSettings.intervalMs ?? 0"
        :min="0"
        @change="commitInterval"
      />
      <button
        type="button"
        :class="toggleClass(source.refreshSettings.refreshOnActivate)"
        :aria-pressed="source.refreshSettings.refreshOnActivate"
        @click="toggleRefreshOnActivate"
      >
        {{ t('studio.properties.labels.refreshOnActivate') }}
      </button>
      <button
        type="button"
        :class="toggleClass(source.refreshSettings.bypassCache)"
        :aria-pressed="source.refreshSettings.bypassCache"
        @click="toggleBypassCache"
      >
        {{ t('studio.properties.labels.bypassCache') }}
      </button>
    </div>
    <p
      v-if="note"
      class="text-label text-on-surface-dim"
      role="status"
    >
      {{ t(`studio.properties.browserNotes.${note}`, { percent: engine?.percent ?? 0, size: engineSize }) }}
    </p>
    <p
      v-if="engineRefused"
      class="text-label text-error"
      role="alert"
    >
      {{ t('studio.plan.panel.packages.refused') }}
    </p>
    <div
      v-if="engine?.canInstall"
      :class="rowClass"
    >
      <button
        type="button"
        :class="toggleClass(false)"
        :disabled="engineInstalling"
        @click="installEngine"
      >
        {{
          t(
            engine.status === 'failed'
              ? 'studio.plan.panel.packages.retry'
              : 'studio.properties.labels.browserEngineDownload',
          )
        }}
      </button>
    </div>
  </div>
</template>
