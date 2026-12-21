<script setup lang="ts">
import { cn } from '~/utils/index';

import { applyAnimationFile } from '../../../application/animation-file';
import { bridgeLacksVisualAudio, soundRowState } from '../../../application/visual-sound';
import { useFilmControl } from '../../../composables/useFilmControl';
import { assetAudioTrack, rememberAssetAudioTrack } from '../../../infrastructure/assets/asset-audio-track';
import { sha256Hex } from '../../../infrastructure/assets/asset-digest';
import { holdAssetBlob } from '../../../infrastructure/assets/asset-session';
import { type AudioTrackPresence, FADER_DB_MAX, FADER_DB_MIN } from '../../../models/audio.domain';
import type { SceneId } from '../../../models/ids.domain';
import type { AnimationElement } from '../../../models/scene-elements';
import type { AnimationEndBehavior, AnimationPlaybackTrigger } from '../../../models/source.domain';
import { capabilitiesForMediaKind } from '../../../playback/animation-player';
import { peekAnimationControls } from '../../../playback/animation-player-registry';
import { detectAnimationFile } from '../../../playback/detect-animation-file';
import { detectAudioTrack } from '../../../playback/detect-audio-track';
import { type FilmAction, filmTransport } from '../../../playback/film-transport';
import { readMediaPixelSize } from '../../../playback/read-media-pixel-size';
import { useBridgeConnectionStore } from '../../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../../store/studio-session.store';
import AudioVolumeSlider from '../AudioVolumeSlider.vue';
import {
  inspectorControlTextClass,
  inspectorFieldShellClass,
  inspectorLabelClass,
  inspectorMenuItemClass,
  inspectorMenuPanelClass,
  inspectorRowClass,
  inspectorToggleClass,
} from '../inspector-control-classes';

const props = defineProps<{
  sceneId: SceneId;
  element: AnimationElement;
}>();

const { t } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();

const textControlClass = inspectorControlTextClass;
const labelClass = inspectorLabelClass;
const rowClass = inspectorRowClass;
const fieldShellClass = inspectorFieldShellClass;

const fileRef = ref<HTMLInputElement | null>(null);
const fileError = ref<'unsupported' | 'static' | 'unreadable' | null>(null);
const menu = ref<'trigger' | 'end' | null>(null);
const triggerRef = ref<HTMLButtonElement | null>(null);
const endRef = ref<HTMLButtonElement | null>(null);
const panelStyle = ref<Record<string, string>>({ left: '0px', bottom: '0px' });

const triggerOptions = ['after-delay', 'interval', 'manual'] as const;
const endOptions = ['hold', 'reset', 'hide', 'stop'] as const satisfies readonly AnimationEndBehavior[];

const source = computed(() => {
  const linked = store.project?.sources.find((item) => item.id === props.element.sourceId);
  return linked?.type === 'animation' ? linked : null;
});

const channel = computed(() =>
  source.value
    ? store.project?.audioMixer.channels.find((item) => item.sourceIds.includes(source.value!.id))
    : undefined,
);

/** Whether the file has a sound track, worked out from the bytes this session holds. */
const track = ref<AudioTrackPresence>('unknown');
watch(
  () => source.value?.assetId,
  async (assetId) => {
    track.value = 'unknown';
    if (assetId) {
      const found = await assetAudioTrack(assetId);
      if (source.value?.assetId === assetId) {
        track.value = found;
      }
    }
  },
  { immediate: true },
);

const soundState = computed(() =>
  soundRowState({
    isVideo: source.value?.mediaKind === 'video',
    hasFile: Boolean(source.value?.assetId),
    hasChannel: channel.value !== undefined,
    track: track.value,
  }),
);
const oldBridge = computed(() =>
  bridgeLacksVisualAudio({ online: bridge.isOnline, playsVisualAudio: bridge.playsVisualAudio }),
);

function patchChannel(changes: Parameters<typeof store.updateAudioChannel>[1]) {
  if (channel.value) {
    store.updateAudioChannel(channel.value.id, changes);
  }
}

function commitVolume(raw: string) {
  const value = Number(raw);
  if (Number.isFinite(value)) {
    patchChannel({ faderDb: Math.min(FADER_DB_MAX, Math.max(FADER_DB_MIN, value)) });
  }
}

function toggleMonitor() {
  patchChannel({ monitoring: channel.value?.monitoring === 'off' ? 'monitor-and-output' : 'off' });
}

const capabilities = computed(() => capabilitiesForMediaKind(source.value?.mediaKind ?? 'gif'));

const shownTrigger = computed(() => {
  const trigger = source.value?.trigger;
  if (trigger === 'on-activate') {
    return 'on-scene-start';
  }
  return trigger ?? 'manual';
});

function placePanel(trigger: HTMLButtonElement | null) {
  if (!trigger) {
    return;
  }
  const rect = trigger.getBoundingClientRect();
  panelStyle.value = {
    left: `${Math.max(8, Math.min(rect.left, window.innerWidth - 180))}px`,
    bottom: `${window.innerHeight - rect.top + 4}px`,
    width: '172px',
  };
}

function toggleMenu(next: 'trigger' | 'end') {
  if (menu.value === next) {
    menu.value = null;
    return;
  }
  placePanel(next === 'trigger' ? triggerRef.value : endRef.value);
  menu.value = next;
}

function patch(changes: Parameters<typeof store.updateAnimationSource>[1]) {
  const current = source.value;
  if (!current) {
    return;
  }
  store.updateAnimationSource(current.id, changes);
}

function sourceNameFromFile(file: File) {
  const withoutExtension = file.name.replace(/\.[^.]+$/, '').trim();
  return (withoutExtension || file.name.trim() || 'animation').slice(0, 128);
}

async function onFile(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) {
    return;
  }
  const file = input.files?.[0];
  input.value = '';
  const current = source.value;
  if (!file || !current) {
    return;
  }
  const detected = await detectAnimationFile(file);
  if (!detected.ok) {
    fileError.value = detected.reason;
    return;
  }
  fileError.value = null;
  const preview = URL.createObjectURL(file);
  const size = await readMediaPixelSize(preview, detected.mediaKind);
  URL.revokeObjectURL(preview);
  const oldTrack = current.assetId ? await assetAudioTrack(current.assetId) : 'unknown';
  const newTrack = await detectAudioTrack(file);
  // A file too large to read at once has no digest: it plays in the browser only.
  const sha256 = await sha256Hex(file).catch(() => undefined);
  const createdAssetId = applyAnimationFile(
    {
      runTransaction: store.runTransaction,
      addAsset: store.addAsset,
      updateAnimationSource: store.updateAnimationSource,
      renameSource: store.renameSource,
      settleVisualSoundAfterFile: store.settleVisualSoundAfterFile,
      updateLayer: store.updateLayer,
      getProject: () => store.project,
    },
    { sceneId: props.sceneId, layerId: props.element.id, sourceId: current.id },
    {
      name: file.name,
      sourceName: sourceNameFromFile(file),
      mimeType: file.type,
      byteSize: file.size,
      width: size.width,
      height: size.height,
      sha256,
      mediaKind: detected.mediaKind,
      format: detected.format,
      oldTrack,
      newTrack,
    },
  );
  if (!createdAssetId) {
    return;
  }
  rememberAssetAudioTrack(createdAssetId, newTrack);
  holdAssetBlob(createdAssetId, file, file.type);
}

function commitNumber(
  key: 'startOffsetMs' | 'startPositionMs' | 'intervalMs' | 'repeatCount' | 'playbackRate',
  raw: string,
) {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return;
  }
  if (key === 'playbackRate') {
    patch({ playbackRate: Math.min(8, Math.max(0.25, value)) });
    return;
  }
  if (key === 'intervalMs') {
    patch({ intervalMs: value <= 0 ? null : Math.round(value) });
    return;
  }
  if (key === 'repeatCount') {
    patch({ repeatCount: value <= 0 ? 1 : Math.round(value) });
    return;
  }
  patch({ [key]: Math.max(0, Math.round(value)) });
}

function pickTrigger(trigger: AnimationPlaybackTrigger) {
  patch({ trigger });
  menu.value = null;
}

function pickEnd(endBehavior: AnimationEndBehavior) {
  patch({ endBehavior });
  menu.value = null;
}

/**
 * One click acts on the film in the canvas (picture and the browser's sound) and on the small
 * preview together. Nothing is written to the document.
 */
function control(action: FilmAction) {
  peekAnimationControls(props.element.id)?.[action]();
  if (source.value) {
    film.control(source.value.id, action);
  }
}

const film = useFilmControl();
/** Pause and Stop are off while Bridge plays the film and cannot follow them. */
const pauseStopOff = computed(() => (source.value ? film.pauseStopDisabled(source.value.id) : false));
/** Why the stream does not follow the buttons, if it does not. */
const streamNotice = computed(() => (source.value && isFilm.value ? film.notice(source.value.id) : null));

/** The state of the canvas film, or null while no scene draws it. */
const filmState = computed(() => (source.value ? (filmTransport.states[source.value.id] ?? null) : null));

/** Only an MP4 or WebM is a film. A GIF, WebP or APNG shows its first frame in the scene and on Program. */
const isFilm = computed(() => source.value?.mediaKind === 'video');

function toggleClass(active: boolean, disabled = false) {
  return inspectorToggleClass(active, disabled);
}
</script>

<template>
  <div
    v-if="source"
    class="gap-xxx-sm flex w-full min-w-0 flex-col items-stretch"
  >
    <div :class="rowClass">
      <span :class="labelClass">{{ t('studio.properties.labels.file') }}</span>
      <button
        type="button"
        :class="cn(fieldShellClass, 'max-w-[220px]')"
        @click="fileRef?.click()"
      >
        <span class="truncate">{{ source.assetId ? source.name : t('studio.properties.animation.noFile') }}</span>
      </button>
      <span
        v-if="source.assetId"
        :class="labelClass"
        >{{ source.format }}</span
      >
      <input
        ref="fileRef"
        type="file"
        accept=".gif,.webp,.png,.apng,.webm,.mp4,image/gif,image/webp,image/png,image/apng,video/webm,video/mp4"
        class="hidden"
        @change="onFile"
      />
    </div>
    <p
      v-if="fileError"
      :class="cn(textControlClass, 'text-error text-center')"
    >
      {{ t(`studio.properties.animation.${fileError}`) }}
    </p>
    <template v-if="soundState !== 'hidden'">
      <div :class="rowClass">
        <span :class="labelClass">{{ t('studio.properties.animation.sound.label') }}</span>
        <span
          v-if="soundState === 'none'"
          :class="labelClass"
          >{{ t('studio.properties.animation.sound.none') }}</span
        >
        <button
          v-else-if="soundState === 'off'"
          type="button"
          :class="toggleClass(false)"
          @click="source && store.turnOnVisualSound(source.id)"
        >
          {{ t('studio.properties.animation.sound.turnOn') }}
        </button>
        <template v-else>
          <BaseScrubField
            compact
            label=" "
            field-suffix="horizontal"
            suffix="dB"
            field-class="w-[72px]"
            :model-value="channel?.faderDb ?? 0"
            :min="FADER_DB_MIN"
            :max="FADER_DB_MAX"
            :step="0.5"
            @change="commitVolume"
          />
          <AudioVolumeSlider
            :model-value="channel?.faderDb ?? 0"
            @change="patchChannel({ faderDb: $event })"
          />
        </template>
      </div>
      <div
        v-if="soundState === 'on'"
        :class="rowClass"
      >
        <button
          type="button"
          :class="toggleClass(channel?.muted === true)"
          :aria-pressed="channel?.muted === true"
          @click="patchChannel({ muted: !(channel?.muted ?? false) })"
        >
          {{ t('studio.properties.labels.mute') }}
        </button>
        <button
          type="button"
          :class="toggleClass(channel?.monitoring !== 'off')"
          :aria-pressed="channel?.monitoring !== 'off'"
          @click="toggleMonitor"
        >
          {{ t('studio.properties.labels.monitor') }}
        </button>
        <button
          type="button"
          :class="toggleClass(false)"
          @click="source && store.turnOffVisualSound(source.id)"
        >
          {{ t('studio.properties.animation.sound.turnOff') }}
        </button>
      </div>
      <p
        v-if="soundState === 'on' && oldBridge"
        role="status"
        aria-atomic="true"
        class="text-body-sm text-on-surface font-sans"
      >
        {{ t('studio.audio.bridge.visual') }}
      </p>
    </template>

    <div :class="rowClass">
      <span :class="labelClass">{{ t('studio.properties.animation.playback') }}</span>
      <button
        type="button"
        :class="toggleClass(source.playbackMode === 'once', !capabilities.loopCount)"
        :disabled="!capabilities.loopCount"
        @click="patch({ playbackMode: 'once' })"
      >
        {{ t('studio.properties.animation.once') }}
      </button>
      <button
        type="button"
        :class="toggleClass(source.playbackMode === 'loop', !capabilities.loopCount)"
        :disabled="!capabilities.loopCount"
        @click="patch({ playbackMode: 'loop', repeatCount: null })"
      >
        {{ t('studio.properties.animation.loop') }}
      </button>
      <BaseScrubField
        v-if="source.playbackMode === 'once'"
        compact
        disabled
        :label="t('studio.properties.animation.repeats')"
        field-suffix="horizontal"
        field-class="w-[64px]"
        :model-value="source.repeatCount ?? 1"
        :min="1"
        @change="commitNumber('repeatCount', $event)"
      />
      <BaseScrubField
        compact
        disabled
        :label="t('studio.properties.animation.speed')"
        field-suffix="horizontal"
        suffix="x"
        field-class="w-[64px]"
        :step="0.25"
        :model-value="source.playbackRate"
        :min="0.25"
        :max="8"
        @change="commitNumber('playbackRate', $event)"
      />
    </div>

    <div :class="rowClass">
      <InspectorHintText
        :text-class="labelClass"
        :hint="t('studio.properties.animation.startHint')"
      >
        {{ t('studio.properties.animation.start') }}
      </InspectorHintText>
      <BaseScrubField
        compact
        label=""
        disabled
        field-suffix="horizontal"
        suffix="ms"
        field-class="w-[72px]"
        :model-value="source.startPositionMs"
        :min="0"
        @change="commitNumber('startPositionMs', $event)"
      />
    </div>

    <div :class="rowClass">
      <span :class="labelClass">{{ t('studio.properties.animation.trigger') }}</span>
      <button
        ref="triggerRef"
        type="button"
        :class="cn(fieldShellClass, 'text-on-surface-dim cursor-not-allowed border-dashed')"
        disabled
        @click="toggleMenu('trigger')"
      >
        {{ t(`studio.properties.animation.triggers.${shownTrigger}`) }}
      </button>
      <InspectorHintText
        :text-class="labelClass"
        :hint="t('studio.properties.animation.delayHint')"
      >
        {{ t('studio.properties.animation.delay') }}
      </InspectorHintText>
      <BaseScrubField
        compact
        label=""
        disabled
        field-suffix="horizontal"
        suffix="ms"
        field-class="w-[72px]"
        :model-value="source.startOffsetMs"
        :min="0"
        @change="commitNumber('startOffsetMs', $event)"
      />
      <BaseScrubField
        v-if="source.trigger === 'interval'"
        compact
        disabled
        :label="t('studio.properties.animation.interval')"
        field-suffix="horizontal"
        suffix="ms"
        field-class="w-[72px]"
        :model-value="source.intervalMs ?? 0"
        :min="0"
        @change="commitNumber('intervalMs', $event)"
      />
    </div>

    <div :class="rowClass">
      <span :class="labelClass">{{ t('studio.properties.animation.after') }}</span>
      <button
        ref="endRef"
        type="button"
        :class="fieldShellClass"
        :disabled="!capabilities.ended"
        @click="toggleMenu('end')"
      >
        {{ t(`studio.properties.animation.ends.${source.endBehavior}`) }}
      </button>
      <button
        type="button"
        :class="toggleClass(source.pauseOnHide, true)"
        disabled
        :aria-pressed="source.pauseOnHide"
      >
        {{ t('studio.properties.animation.pauseOnHide') }}
      </button>
      <button
        type="button"
        :class="toggleClass(source.resetOnSceneStart, true)"
        disabled
        :aria-pressed="source.resetOnSceneStart"
      >
        {{ t('studio.properties.animation.resetOnScene') }}
      </button>
    </div>

    <p
      :class="cn(textControlClass, 'text-on-surface-dim')"
      data-testid="animation-thumbnail-only"
    >
      {{ t('studio.properties.animation.thumbnailOnly') }}
    </p>
    <p
      v-if="!isFilm"
      :class="cn(textControlClass, 'text-on-surface-dim')"
      data-testid="animation-first-frame-only"
    >
      {{ t('studio.properties.animation.firstFrameOnly') }}
    </p>

    <div :class="rowClass">
      <button
        type="button"
        :class="toggleClass(filmState === 'playing', !isFilm)"
        :disabled="!isFilm"
        :aria-pressed="filmState === 'playing'"
        @click="control('play')"
      >
        {{ t('studio.properties.animation.play') }}
      </button>
      <button
        type="button"
        :class="toggleClass(filmState === 'paused', !isFilm || filmState === 'ended' || pauseStopOff)"
        :disabled="!isFilm || filmState === 'ended' || pauseStopOff"
        :aria-pressed="filmState === 'paused'"
        @click="control('pause')"
      >
        {{ t('studio.properties.animation.pause') }}
      </button>
      <button
        type="button"
        :class="toggleClass(filmState === 'stopped', !isFilm || pauseStopOff)"
        :disabled="!isFilm || pauseStopOff"
        :aria-pressed="filmState === 'stopped'"
        @click="control('stop')"
      >
        {{ t('studio.properties.animation.stop') }}
      </button>
      <button
        type="button"
        :class="toggleClass(false, !isFilm)"
        :disabled="!isFilm"
        @click="control('restart')"
      >
        {{ t('studio.properties.animation.restart') }}
      </button>
    </div>

    <p
      v-if="streamNotice"
      role="status"
      aria-atomic="true"
      :class="cn(textControlClass, 'text-on-surface-dim')"
      data-testid="animation-stream-notice"
    >
      {{ t(`studio.properties.animation.stream.${streamNotice}`) }}
    </p>

    <Teleport to="body">
      <button
        v-if="menu"
        type="button"
        class="fixed inset-0 z-40 cursor-default bg-transparent"
        aria-label="close"
        @click="menu = null"
      />
      <div
        v-if="menu === 'trigger'"
        :class="inspectorMenuPanelClass"
        :style="panelStyle"
      >
        <button
          v-for="trigger in triggerOptions"
          :key="trigger"
          type="button"
          :class="inspectorMenuItemClass(shownTrigger === trigger)"
          @click="pickTrigger(trigger)"
        >
          {{ t(`studio.properties.animation.triggers.${trigger}`) }}
        </button>
      </div>
      <div
        v-if="menu === 'end'"
        :class="inspectorMenuPanelClass"
        :style="panelStyle"
      >
        <button
          v-for="end in endOptions"
          :key="end"
          type="button"
          :class="
            cn(
              inspectorMenuItemClass(source.endBehavior === end),
              end !== 'hold' && 'text-on-surface-dim cursor-not-allowed',
            )
          "
          :disabled="end !== 'hold'"
          @click="pickEnd(end)"
        >
          {{ t(`studio.properties.animation.ends.${end}`) }}
        </button>
      </div>
    </Teleport>
  </div>
</template>
