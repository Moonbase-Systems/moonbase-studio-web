<script setup lang="ts">
import { useScrollScene } from '../../composables/useScrollScene';
import { setSceneProgress } from '../../motion/scene-progress';
import type { LandingSceneAnchorProps } from '.';

const props = withDefaults(defineProps<LandingSceneAnchorProps>(), { as: 'div' });

/* These scenes follow their own anchor through the window; the launch publishes its pin itself. */
const SCROLLED_SCENES = ['system-rocket', 'separation', 'translunar'] as const;

const root = useTemplateRef<HTMLElement>('root');
const scrolled = SCROLLED_SCENES.find((scene) => scene === props.scene);

if (scrolled) {
  useScrollScene(root, {
    desktop: ({ ScrollTrigger, root: trigger }) => {
      ScrollTrigger.create({
        trigger,
        start: 'top bottom',
        end: 'bottom top',
        onUpdate: (self) => setSceneProgress(scrolled, self.progress),
        onRefresh: (self) => setSceneProgress(scrolled, self.progress),
      });
      return () => setSceneProgress(scrolled, 0);
    },
  });
}
</script>

<template>
  <!--
    Parts F to I mount one canvas over the page, follow the rectangles of these anchors
    and hide the static drawing in the slot.
  -->
  <component
    :is="props.as"
    ref="root"
    :data-landing-scene="props.scene"
  >
    <slot />
  </component>
</template>
