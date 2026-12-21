<script setup lang="ts">
import LandingContainer from '../landing-container/LandingContainer.vue';
import LandingRocketCard from '../landing-drawings/LandingRocketCard.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingModuleBox from '../landing-module-box/LandingModuleBox.vue';
import LandingSectionIntro from '../landing-section-intro/LandingSectionIntro.vue';

const { t } = useI18n();

const SOURCES = ['cameras', 'microphones', 'screens', 'files'] as const;
</script>

<template>
  <section
    id="system"
    aria-labelledby="system-title"
  >
    <LandingContainer class="gap-xx-lg lg:gap-xxx-huge flex flex-col py-[5.6rem] lg:py-[9.6rem]">
      <div class="gap-xx-lg lg:gap-y-xxx-huge flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-[6.4rem]">
        <LandingSectionIntro
          class="lg:flex-[1_1_48rem]"
          heading-id="system-title"
          text-width="wide"
          :label="t('landing.system.label')"
          :title="t('landing.system.title')"
          :text="t('landing.system.text')"
        />
        <LandingRocketCard />
      </div>
      <div class="lg:gap-md hidden lg:flex lg:flex-wrap lg:items-center">
        <div class="flex flex-[1_1_20rem] flex-col gap-[1.2rem]">
          <LandingLabel>{{ t('landing.system.sources.label') }}</LandingLabel>
          <ul class="flex flex-col gap-[1.2rem]">
            <li
              v-for="source in SOURCES"
              :key="source"
              class="border-line px-md py-x-sm text-body-md text-on-surface border"
            >
              {{ t(`landing.system.sources.${source}`) }}
            </li>
          </ul>
        </div>
        <span
          class="bg-accent h-px min-w-[2.4rem] flex-[1_1_3.2rem]"
          aria-hidden="true"
        />
        <div class="flex flex-[2_1_30rem] flex-col">
          <LandingModuleBox
            :label="t('landing.products.studio.label')"
            :title="t('landing.system.nodes.studio')"
          />
          <span
            class="h-xx-lg bg-accent w-px self-center"
            aria-hidden="true"
          />
          <LandingModuleBox
            :label="t('landing.products.bridge.label')"
            :title="t('landing.system.nodes.bridge')"
            active
          />
          <span
            class="h-xx-lg bg-accent w-px self-center"
            aria-hidden="true"
          />
          <LandingModuleBox
            :label="t('landing.products.commander.label')"
            :title="t('landing.system.nodes.commander')"
            :state="t('landing.common.comingSoon')"
            state-tone="warning"
          />
        </div>
        <span
          class="bg-accent h-px min-w-[2.4rem] flex-[1_1_3.2rem]"
          aria-hidden="true"
        />
        <div class="gap-xxx-sm border-accent px-md py-xx-lg relative flex flex-[1_1_20rem] flex-col border">
          <BaseFrameBrackets corners="all" />
          <LandingLabel tone="accent">{{ t('landing.system.output.label') }}</LandingLabel>
          <p class="text-title text-on-surface">{{ t('landing.system.output.title') }}</p>
          <LandingLabel>{{ t('landing.system.output.protocol') }}</LandingLabel>
        </div>
      </div>
    </LandingContainer>
  </section>
</template>
