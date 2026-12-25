<script setup lang="ts">
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioPlanNumberField from '../../../../studio/app/components/studio-plan/StudioPlanNumberField.vue';
import { fitGif } from '../../application/commander-gif';
import { type KeyMedia, readMedia } from '../../infrastructure/key-picture-renderer';
import { PICTURE_BYTES, pictureOf, sendSeconds } from '../../models/commander-picture.domain';
import { useCommanderPicturesStore } from '../../store/commander-pictures.store';
import { textActionClass } from './commander-classes';

/** Takes a picture, an animation or a film of the person and makes a file for a key of it. */
const props = defineProps<{ label: string; modelValue: string; optional?: boolean }>();
const emit = defineEmits<{ commit: [id: string] }>();

const { t } = useI18n();
const pictures = useCommanderPicturesStore();

/** Longer parts lose so many frames that they stop looking like a film. */
const LONGEST_MS = 10_000;
const FIRST_MS = 4000;

const input = useTemplateRef('input');
const state = ref<'ready' | 'busy' | 'unreadable' | 'too-big'>('ready');
/** The film the person chose here, for another cut of it. */
const film = shallowRef<{ name: string; media: Extract<KeyMedia, { kind: 'moving' }> } | null>(null);
const startMs = ref(0);
const lengthMs = ref(FIRST_MS);
/** Only the newest work may give its picture to the key. */
let turn = 0;

const about = computed(() => pictures.about(props.modelValue));
const facts = computed(() =>
  about.value
    ? t('commander.face.facts', {
        size: Math.max(1, Math.round(about.value.length / 1024)),
        seconds: sendSeconds(about.value.length),
      })
    : '',
);

async function make(work: (mine: () => boolean) => Promise<void>) {
  turn += 1;
  const now = turn;
  state.value = 'busy';
  try {
    await work(() => now === turn);
  } catch {
    if (now === turn) {
      state.value = 'unreadable';
    }
  }
}

const cut = () =>
  make(async (mine) => {
    if (!film.value) {
      return;
    }
    const { name, media } = film.value;
    const gif = await fitGif(await media.frames(startMs.value, lengthMs.value), PICTURE_BYTES);
    const picture = gif && (await pictureOf('gif', name, gif));
    if (!mine()) {
      return;
    }
    state.value = picture ? 'ready' : 'too-big';
    if (picture) {
      pictures.add(picture);
      emit('commit', picture.id);
    }
  });

async function onFile(event: Event) {
  const field = event.target as HTMLInputElement;
  const file = field.files?.[0];
  // The same file can be chosen again.
  field.value = '';
  if (!file) {
    return;
  }
  film.value = null;
  await make(async (mine) => {
    const media = await readMedia(file);
    if (!mine()) {
      return;
    }
    if (media.kind === 'moving') {
      film.value = { name: file.name, media };
      startMs.value = 0;
      lengthMs.value = Math.min(FIRST_MS, media.durationMs);
      await cut();
      return;
    }
    const picture = await pictureOf('jpeg', file.name, media.jpeg);
    if (mine()) {
      state.value = 'ready';
      pictures.add(picture);
      emit('commit', picture.id);
    }
  });
}

const setStart = (seconds: number) => {
  const durationMs = film.value?.media.durationMs ?? 0;
  startMs.value = Math.min(Math.round(seconds * 1000), Math.max(0, durationMs - 100));
  lengthMs.value = Math.min(lengthMs.value, durationMs - startMs.value);
  void cut();
};
const setLength = (seconds: number) => {
  const durationMs = film.value?.media.durationMs ?? 0;
  lengthMs.value = Math.min(Math.round(seconds * 1000), durationMs - startMs.value);
  void cut();
};
onScopeDispose(() => {
  turn += 1;
});
</script>

<template>
  <div class="gap-xxx-sm flex flex-col">
    <span :class="planLabelClass">{{ label }}</span>
    <div class="gap-x-sm flex items-center">
      <button
        type="button"
        :class="planButtonClass"
        :disabled="state === 'busy'"
        @click="input?.click()"
      >
        {{ t(modelValue ? 'commander.face.change' : 'commander.face.choose') }}
      </button>
      <button
        v-if="optional && modelValue"
        type="button"
        :class="textActionClass"
        @click="emit('commit', '')"
      >
        {{ t('commander.face.remove') }}
      </button>
      <input
        ref="input"
        type="file"
        accept="image/*,video/mp4,video/webm"
        class="hidden"
        :aria-label="label"
        @change="onFile"
      />
    </div>
    <p
      v-if="state === 'busy'"
      :class="planCaptionClass"
      role="status"
    >
      {{ t('commander.face.busy') }}
    </p>
    <p
      v-else-if="state !== 'ready'"
      class="text-body-x-sm text-error"
      role="alert"
    >
      {{ t(`commander.face.${state}`) }}
    </p>
    <p
      v-else-if="about"
      :class="planCaptionClass"
    >
      <span class="block truncate">{{ about.name }}</span>
      {{ facts }}
    </p>
    <div
      v-if="film"
      class="gap-x-sm grid grid-cols-2"
    >
      <StudioPlanNumberField
        :label="t('commander.face.start')"
        :model-value="startMs / 1000"
        suffix="s"
        :step="0.1"
        :min="0"
        :max="film.media.durationMs / 1000"
        @commit="setStart"
      />
      <StudioPlanNumberField
        :label="t('commander.face.length')"
        :model-value="lengthMs / 1000"
        suffix="s"
        :step="0.1"
        :min="0.1"
        :max="Math.min(LONGEST_MS, film.media.durationMs) / 1000"
        @commit="setLength"
      />
    </div>
  </div>
</template>
