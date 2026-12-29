<script setup lang="ts">
import { textPreviewGround } from '../../../application/text-preview-ground';
import type { SceneId } from '../../../models/ids.domain';
import type { TextElement } from '../../../models/scene-elements';
import InspectorCardText from '../cards/InspectorCardText.vue';
import InspectorLayerFrame from '../InspectorLayerFrame.vue';
import InspectorTextPreview from '../InspectorTextPreview.vue';

const props = defineProps<{
  sceneId: SceneId;
  element: TextElement;
}>();

const previewGround = computed(() => textPreviewGround(props.element.settings));
</script>

<template>
  <InspectorLayerFrame
    :scene-id="sceneId"
    :element="element"
    :preview-ground="previewGround"
  >
    <template #preview>
      <InspectorTextPreview
        class="h-full w-full"
        :scene-id="sceneId"
        :element="element"
      />
    </template>
    <template #options>
      <InspectorCardText
        :scene-id="sceneId"
        :element="element"
      />
    </template>
  </InspectorLayerFrame>
</template>
