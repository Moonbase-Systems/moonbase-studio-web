<script setup lang="ts">
import { iconOfFile, isIconFace, KEY_ICONS } from '../../application/commander-icons';
import type { CommanderKeyFace } from '../../models/commander-profile.domain';
import { useCommanderPicturesStore } from '../../store/commander-pictures.store';

/** The screen of a deck key as the device draws it: the picture, and the label under it. */
const props = defineProps<{ face: CommanderKeyFace; label: string; active?: boolean }>();

const pictures = useCommanderPicturesStore();

const fileId = computed(() => (props.active && props.face.fileOn ? props.face.fileOn : props.face.fileOff));
const isIcon = computed(() => isIconFace(props.face));
const url = computed(() =>
  props.face.kind === 'camera' ? pictures.stills.get(props.face.sourceId) : pictures.urls.get(fileId.value),
);
/** Stands in for a picture that is not in this browser: the device tells only its name. */
const standIn = computed(() => {
  if (props.face.kind === 'camera') {
    return 'video-outline';
  }
  const icon = iconOfFile(pictures.about(fileId.value));
  return icon ? KEY_ICONS[icon][props.active ? 1 : 0] : 'image-outline';
});
const mask = computed(() => ({
  maskImage: `url("${url.value}")`,
  maskMode: 'luminance',
  maskPosition: 'center',
  maskRepeat: 'no-repeat',
  maskSize: '100% auto',
}));

watch(fileId, pictures.show, { immediate: true });
watch(
  () => (props.face.kind === 'camera' ? props.face.sourceId : ''),
  (sourceId, _, onCleanup) => {
    if (sourceId) {
      onCleanup(pictures.watchCamera(sourceId));
    }
  },
  { immediate: true },
);
</script>

<template>
  <span
    class="bg-surface flex size-full min-h-0 flex-col overflow-hidden"
    :class="active ? 'text-accent' : 'text-on-surface'"
    aria-hidden="true"
    :data-commander-picture="url ? 'ready' : 'missing'"
  >
    <span class="flex min-h-0 flex-1 items-center justify-center">
      <span
        v-if="url && isIcon"
        class="size-full bg-current"
        :style="mask"
      />
      <img
        v-else-if="url"
        :src="url"
        alt=""
        class="size-full object-cover"
        :class="label ? 'object-top' : ''"
      />
      <Icon
        v-else
        :name="`mdi:${standIn}`"
        class="text-on-surface-dim text-title"
      />
    </span>
    <span
      v-if="label"
      class="text-label w-full shrink-0 truncate px-px text-center font-sans tracking-normal"
      :class="active ? 'bg-accent text-on-accent' : ''"
      >{{ label }}</span
    >
  </span>
</template>
