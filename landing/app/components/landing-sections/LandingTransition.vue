<script setup lang="ts">
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingMedia from '../landing-media/LandingMedia.vue';
import LandingSceneAnchor from '../landing-scene-anchor/LandingSceneAnchor.vue';
import type { LandingTransitionProps } from '.';

const props = defineProps<LandingTransitionProps>();
</script>

<template>
  <figure class="border-line relative border-y lg:min-h-[48rem] lg:overflow-hidden">
    <!-- The anchor carries the size, so the later 3D scene can read its rectangle. -->
    <LandingSceneAnchor
      :scene="props.scene"
      class="h-[24rem] w-full lg:absolute lg:inset-0 lg:h-auto"
    >
      <LandingMedia
        :media="props.media"
        :alt="props.alt"
        class="size-full"
      />
    </LandingSceneAnchor>
    <figcaption class="p-xx-lg flex flex-col gap-[1.2rem] lg:p-0">
      <LandingLabel
        class="lg:left-xxxx-lg lg:top-xxxx-lg lg:bg-surface lg:px-x-sm lg:py-xxx-sm lg:text-on-surface lg:absolute lg:z-20"
      >
        {{ props.label }}
      </LandingLabel>
      <p
        class="text-landing-statement text-on-surface lg:bottom-xxxx-lg lg:left-xxxx-lg lg:bg-surface lg:px-xx-lg lg:py-md lg:text-landing-statement-lg lg:absolute lg:z-20 lg:max-w-[80%]"
      >
        {{ props.line }}
      </p>
    </figcaption>
  </figure>
</template>
