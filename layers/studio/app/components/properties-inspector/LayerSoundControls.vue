<script setup lang="ts">
import { type AudioChannel, FADER_DB_MAX, FADER_DB_MIN } from '../../models/audio.domain';
import type { SourceId } from '../../models/ids.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import AudioVolumeSlider from './AudioVolumeSlider.vue';
import { inspectorLabelClass, inspectorRowClass, inspectorToggleClass } from './inspector-control-classes';

/** The sound of a layer whose source has a mixer channel of its own: a film or a web page. */
const props = defineProps<{
  sourceId: SourceId;
  channel: AudioChannel | undefined;
}>();

const { t } = useI18n();
const store = useStudioSessionStore();

function patch(changes: Parameters<typeof store.updateAudioChannel>[1]) {
  if (props.channel) {
    store.updateAudioChannel(props.channel.id, changes);
  }
}

function commitVolume(raw: string) {
  const value = Number(raw);
  if (Number.isFinite(value)) {
    patch({ faderDb: Math.min(FADER_DB_MAX, Math.max(FADER_DB_MIN, value)) });
  }
}
</script>

<template>
  <div :class="inspectorRowClass">
    <span :class="inspectorLabelClass">{{ t('studio.properties.animation.sound.label') }}</span>
    <button
      v-if="!channel"
      type="button"
      :class="inspectorToggleClass(false)"
      @click="store.turnOnVisualSound(sourceId)"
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
        :model-value="channel.faderDb"
        :min="FADER_DB_MIN"
        :max="FADER_DB_MAX"
        :step="0.5"
        @change="commitVolume"
      />
      <AudioVolumeSlider
        :model-value="channel.faderDb"
        @change="patch({ faderDb: $event })"
      />
    </template>
  </div>
  <div
    v-if="channel"
    :class="inspectorRowClass"
  >
    <button
      type="button"
      :class="inspectorToggleClass(channel.muted)"
      :aria-pressed="channel.muted"
      @click="patch({ muted: !channel.muted })"
    >
      {{ t('studio.properties.labels.mute') }}
    </button>
    <button
      type="button"
      :class="inspectorToggleClass(channel.monitoring !== 'off')"
      :aria-pressed="channel.monitoring !== 'off'"
      @click="patch({ monitoring: channel.monitoring === 'off' ? 'monitor-and-output' : 'off' })"
    >
      {{ t('studio.properties.labels.monitor') }}
    </button>
    <button
      type="button"
      :class="inspectorToggleClass(false)"
      @click="store.turnOffVisualSound(sourceId)"
    >
      {{ t('studio.properties.animation.sound.turnOff') }}
    </button>
  </div>
</template>
