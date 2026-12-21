<script setup lang="ts">
import { useScrollScene } from '../../composables/useScrollScene';
import { LAUNCH_PIN_VIEWPORTS, LAUNCH_REVEAL_VIEWPORTS } from '../../constants/motion';
import { setSceneProgress } from '../../motion/scene-progress';
import LandingHologramLaunch from '../landing-drawings/LandingHologramLaunch.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingSceneAnchor from '../landing-scene-anchor/LandingSceneAnchor.vue';

const { t } = useI18n();

const SEGMENTS = 28;
const LIT_SEGMENTS = 9;

const figure = useTemplateRef<HTMLElement>('figure');

useScrollScene(figure, {
  desktop: ({ ScrollTrigger, root }) => {
    if (root.offsetHeight > window.innerHeight) return; // too low to pin: the static drawing stays

    const pin = ScrollTrigger.create({
      trigger: root,
      start: 'top top',
      end: () => `+=${window.innerHeight * LAUNCH_PIN_VIEWPORTS}`,
      pin: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => setSceneProgress('launch', self.progress),
      onRefresh: (self) => setSceneProgress('launch', self.progress),
    });
    ScrollTrigger.create({
      start: () => pin.end,
      end: () => pin.end + window.innerHeight * LAUNCH_REVEAL_VIEWPORTS,
      onUpdate: (self) => setSceneProgress('launch-reveal', self.progress),
      onRefresh: (self) => setSceneProgress('launch-reveal', self.progress),
    });

    return () => {
      setSceneProgress('launch', 0);
      setSceneProgress('launch-reveal', 0);
    };
  },
});
</script>

<template>
  <figure
    ref="figure"
    class="border-line relative overflow-hidden border-y lg:z-20 lg:overflow-visible lg:border-b-0"
  >
    <LandingSceneAnchor scene="launch">
      <LandingHologramLaunch />
    </LandingSceneAnchor>
    <figcaption
      class="p-xx-lg lg:gap-x-xxx-huge lg:gap-y-md lg:border-line lg:px-xxxx-lg lg:py-xx-lg flex flex-col gap-[1.2rem] lg:flex-row lg:flex-wrap lg:items-center lg:border-t"
    >
      <LandingLabel
        class="lg:left-xxxx-lg lg:top-xxxx-lg lg:bg-surface lg:px-x-sm lg:py-xxx-sm lg:text-on-surface lg:absolute"
      >
        {{ t('landing.launch.label') }}
      </LandingLabel>
      <p class="text-numeric-lg text-on-surface hidden tabular-nums lg:block">
        {{ t('landing.launch.countdown') }}
      </p>
      <p class="text-landing-statement text-on-surface lg:text-title">{{ t('landing.launch.line') }}</p>
      <div class="lg:gap-xxx-sm hidden lg:flex lg:flex-[1_1_32rem] lg:flex-col">
        <LandingLabel>{{ t('landing.launch.progress') }}</LandingLabel>
        <div
          class="gap-tiny flex"
          aria-hidden="true"
        >
          <span
            v-for="segment in SEGMENTS"
            :key="segment"
            class="h-xxx-sm flex-1"
            :class="segment <= LIT_SEGMENTS ? 'bg-accent' : 'bg-surface-container-high'"
          />
        </div>
      </div>
    </figcaption>
  </figure>
</template>
