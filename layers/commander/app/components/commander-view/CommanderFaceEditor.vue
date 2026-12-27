<script setup lang="ts">
import {
  planCaptionClass,
  planLabelClass,
  planSegmentClass,
  planSwitchClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import StudioPlanSelectField from '../../../../studio/app/components/studio-plan/StudioPlanSelectField.vue';
import { useStudioSessionStore } from '../../../../studio/app/store/studio-session.store';
import { iconOfAction, iconOfFile, KEY_ICONS, type KeyIconId } from '../../application/commander-icons';
import { newFace } from '../../application/commander-profile-edits';
import { STILL_CHOICES_MS, STILL_EVERY_MS } from '../../application/commander-stills';
import { useCommanderEditor } from '../../composables/useCommanderEditor';
import type { CommanderKeyFace } from '../../models/commander-profile.domain';
import { useCommanderPicturesStore } from '../../store/commander-pictures.store';
import CommanderKeyPicture from './CommanderKeyPicture.vue';
import CommanderPictureField from './CommanderPictureField.vue';

/** What the screen of a deck key shows. */
const { t } = useI18n();
const editor = useCommanderEditor();
const pictures = useCommanderPicturesStore();
const studio = useStudioSessionStore();

const KINDS = ['text', 'icon', 'image', 'camera'] as const;
type Kind = (typeof KINDS)[number];
const segmentOffClass =
  'disabled:cursor-not-allowed disabled:border-dashed disabled:hover:border-line disabled:hover:text-on-surface-dim';
const ICONS = Object.keys(KEY_ICONS) as KeyIconId[];

const face = computed(() => editor.face.value);
/** `image` was chosen, but there is no file yet, so the profile has nothing to keep. */
const wantsImage = ref(false);
const iconFailed = ref(false);
const kind = computed<Kind>(() => {
  switch (face.value?.kind) {
    case 'icon':
    case 'animated-icon':
      return 'icon';
    case 'gif':
      return 'image';
    case 'camera':
      return 'camera';
    default:
      return wantsImage.value ? 'image' : 'text';
  }
});
const icon = computed(() => iconOfFile(pictures.about(face.value?.fileOff ?? '')));
const label = computed(() => face.value?.label || editor.keyLabel.value);
const cameras = computed(() =>
  (studio.project?.sources ?? [])
    .filter(({ type }) => type === 'camera')
    .map(({ id, name }) => ({ value: id as string, label: name })),
);
const cameraChoices = computed(() =>
  face.value?.kind === 'camera' && !cameras.value.some(({ value }) => value === face.value?.sourceId)
    ? [{ value: face.value.sourceId, label: t('commander.inspector.targetGone'), disabled: true }, ...cameras.value]
    : cameras.value,
);
const refreshChoices = computed(() =>
  STILL_CHOICES_MS.map((ms) => ({ value: String(ms), label: t('commander.face.every', { n: ms / 1000 }) })),
);

const change = (changes: Partial<CommanderKeyFace>) => {
  if (face.value) {
    editor.setFace({ ...face.value, ...changes });
  }
};

async function setIcon(id: KeyIconId, animated = face.value?.kind !== 'icon') {
  // The person can go to another key while the icon is drawn.
  const put = editor.faceSetter();
  iconFailed.value = false;
  try {
    const { off, on } = await pictures.icon(id);
    put?.((place) => newFace(place, { kind: animated ? 'animated-icon' : 'icon', fileOff: off.id, fileOn: on.id }));
  } catch {
    iconFailed.value = true;
  }
}

function setKind(next: Kind) {
  if (next === kind.value) {
    return;
  }
  wantsImage.value = next === 'image';
  const put = editor.faceSetter();
  const action = editor.keyAction.value;
  if (next === 'icon') {
    void setIcon((action && iconOfAction(action.kind)) ?? 'star', true);
  } else if (next === 'camera') {
    const own = cameras.value.find(({ value }) => action?.kind === 'camera-to-program' && value === action.targetId);
    const camera = own ?? cameras.value[0];
    if (camera) {
      put?.((place) => newFace(place, { kind: 'camera', sourceId: camera.value, refreshMs: STILL_EVERY_MS }));
    }
  } else {
    editor.setFace(null);
  }
}

const imageSetter = shallowRef(editor.faceSetter());
const setImage = (id: string) =>
  imageSetter.value?.((place, before) =>
    before?.kind === 'gif' ? { ...before, fileOff: id } : newFace(place, { kind: 'gif', fileOff: id }),
  );

watch(editor.facePlace, () => {
  wantsImage.value = false;
  iconFailed.value = false;
  imageSetter.value = editor.faceSetter();
});
</script>

<template>
  <section
    class="border-line gap-x-sm pt-md flex flex-col border-t"
    :aria-label="t('commander.face.title')"
    data-commander-face
  >
    <h3 :class="planLabelClass">{{ t('commander.face.title') }}</h3>
    <div
      class="flex"
      role="group"
      :aria-label="t('commander.face.title')"
    >
      <button
        v-for="item in KINDS"
        :key="item"
        type="button"
        :class="[planSegmentClass(kind === item), segmentOffClass]"
        :aria-pressed="kind === item"
        :disabled="item === 'camera' && cameras.length === 0"
        :title="item === 'camera' && cameras.length === 0 ? t('commander.face.noCamera') : undefined"
        @click="setKind(item)"
      >
        {{ t(`commander.face.kind.${item}`) }}
      </button>
    </div>

    <div
      v-if="face"
      class="gap-x-sm grid grid-cols-2"
    >
      <figure
        v-for="active in face.fileOn ? [false, true] : [false]"
        :key="String(active)"
        class="gap-tiny flex flex-col"
      >
        <span class="border-line relative block aspect-square border">
          <CommanderKeyPicture
            class="absolute inset-0"
            :face="face"
            :label="label"
            :active="active"
          />
        </span>
        <figcaption :class="planCaptionClass">
          {{ t(active ? 'commander.face.active' : 'commander.face.idle') }}
        </figcaption>
      </figure>
    </div>

    <p
      v-if="iconFailed"
      class="text-body-x-sm text-error"
      role="alert"
    >
      {{ t('commander.face.iconFailed') }}
    </p>

    <template v-if="kind === 'icon' && face">
      <div>
        <button
          type="button"
          :class="planSwitchClass(face.kind === 'animated-icon')"
          :aria-pressed="face.kind === 'animated-icon'"
          :title="t('commander.face.animatedTitle')"
          @click="change({ kind: face.kind === 'icon' ? 'animated-icon' : 'icon' })"
        >
          {{ t('commander.face.animated') }}
        </button>
      </div>
      <div
        class="gap-tiny grid grid-cols-7"
        role="group"
        :aria-label="t('commander.face.kind.icon')"
      >
        <button
          v-for="id in ICONS"
          :key="id"
          type="button"
          class="h-control duration-short focus-visible:ring-accent flex items-center justify-center border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset"
          :class="icon === id ? 'border-accent text-accent' : 'border-line text-on-surface hover:border-on-surface-dim'"
          :aria-pressed="icon === id"
          :aria-label="t(`commander.icon.${id}`)"
          :title="t(`commander.icon.${id}`)"
          :data-commander-icon="id"
          @click="setIcon(id)"
        >
          <Icon
            :name="`mdi:${KEY_ICONS[id][1]}`"
            class="text-title"
          />
        </button>
      </div>
    </template>

    <template v-else-if="kind === 'image'">
      <CommanderPictureField
        :key="`off-${editor.facePlace.value}`"
        :label="t('commander.face.picture')"
        :model-value="face?.fileOff ?? ''"
        @commit="setImage"
      />
      <template v-if="face">
        <CommanderPictureField
          :key="`on-${editor.facePlace.value}`"
          :label="t('commander.face.pictureActive')"
          :model-value="face.fileOn"
          optional
          @commit="change({ fileOn: $event })"
        />
        <StudioPlanSelectField
          :label="t('commander.face.playback')"
          :model-value="face.playback"
          :choices="[
            { value: 'loop', label: t('commander.face.loop') },
            { value: 'on-press', label: t('commander.face.onPress') },
          ]"
          @commit="change({ playback: $event === 'loop' ? 'loop' : 'on-press' })"
        />
      </template>
    </template>

    <template v-else-if="kind === 'camera' && face">
      <StudioPlanSelectField
        :label="t('commander.target.camera')"
        :model-value="face.sourceId"
        :choices="cameraChoices"
        @commit="change({ sourceId: $event })"
      />
      <StudioPlanSelectField
        :label="t('commander.face.refresh')"
        :model-value="String(face.refreshMs || STILL_EVERY_MS)"
        :choices="refreshChoices"
        @commit="change({ refreshMs: Number($event) })"
      />
      <p :class="planCaptionClass">{{ t('commander.face.cameraHint') }}</p>
    </template>
  </section>
</template>
