<script setup lang="ts">
import LandingContainer from '../landing-container/LandingContainer.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingSceneAnchor from '../landing-scene-anchor/LandingSceneAnchor.vue';
import LandingSectionIntro from '../landing-section-intro/LandingSectionIntro.vue';

const { t } = useI18n();

const MODULES = ['core', 'deck', 'strip'] as const;
</script>

<template>
  <section
    id="commander"
    aria-labelledby="commander-title"
  >
    <LandingContainer class="gap-xx-lg lg:gap-xxx-huge flex flex-col py-[5.6rem] lg:py-[9.6rem]">
      <div class="gap-xx-lg flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:gap-[6.4rem]">
        <LandingSectionIntro
          class="lg:flex-[1_1_38rem]"
          heading-id="commander-title"
          :label="t('landing.commander.label')"
          :state="t('landing.common.comingSoon')"
          :title="t('landing.commander.title')"
          :text="t('landing.commander.text')"
        />
        <div class="border-line relative min-w-0 border lg:flex-[999_1_52rem]">
          <BaseFrameBrackets tone="warning" />
          <LandingSceneAnchor scene="commander-dock">
            <div class="bg-surface-container flex aspect-[16/10] w-full items-center justify-center">
              <LandingLabel>{{ t('landing.commander.slot') }}</LandingLabel>
            </div>
          </LandingSceneAnchor>
        </div>
      </div>
      <ul class="border-line lg:gap-xx-lg border-b lg:flex lg:flex-wrap lg:border-b-0">
        <li
          v-for="module in MODULES"
          :key="module"
          class="border-line py-md lg:gap-xxx-sm lg:bg-surface lg:p-md flex justify-between gap-[1.2rem] border-t lg:flex-[1_1_26rem] lg:flex-col lg:justify-start lg:border"
        >
          <LandingLabel>{{ t(`landing.commander.modules.${module}.label`) }}</LandingLabel>
          <p class="text-body-md text-on-surface lg:text-numeric-md text-right lg:text-left">
            {{ t(`landing.commander.modules.${module}.title`) }}
          </p>
        </li>
      </ul>
    </LandingContainer>
  </section>
</template>
