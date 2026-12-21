<script setup lang="ts">
import { STUDIO_APP_URL } from '../../constants/links';
import LandingButton from '../landing-button/LandingButton.vue';
import LandingContainer from '../landing-container/LandingContainer.vue';
import LandingStudioMock from '../landing-drawings/LandingStudioMock.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingNumberedList from '../landing-numbered-list/LandingNumberedList.vue';
import LandingSceneAnchor from '../landing-scene-anchor/LandingSceneAnchor.vue';
import LandingSectionIntro from '../landing-section-intro/LandingSectionIntro.vue';

const { t } = useI18n();

const ROWS = ['scenes', 'mixer', 'preview', 'standalone'] as const;

const rows = computed(() =>
  ROWS.map((key) => ({ title: t(`landing.studio.rows.${key}.title`), text: t(`landing.studio.rows.${key}.text`) })),
);
</script>

<template>
  <section
    id="studio"
    aria-labelledby="studio-title"
    class="border-line border-t"
  >
    <LandingContainer
      class="gap-xx-lg flex flex-col py-[5.6rem] lg:flex-row lg:flex-wrap lg:items-center lg:gap-[6.4rem] lg:py-[9.6rem]"
    >
      <!-- On the phone the column dissolves, so the mock can sit between the intro and the list. -->
      <div class="lg:gap-xx-lg contents lg:flex lg:flex-[1_1_38rem] lg:flex-col">
        <LandingSectionIntro
          class="order-1 lg:order-none"
          heading-id="studio-title"
          :label="t('landing.studio.label')"
          :title="t('landing.studio.title')"
          :text="t('landing.studio.text')"
        />
        <LandingNumberedList
          class="order-3 lg:order-none"
          :items="rows"
        />
        <div class="order-4 lg:order-none">
          <LandingButton
            :href="STUDIO_APP_URL"
            variant="primary"
            full-width-on-mobile
          >
            {{ t('landing.common.openStudio') }}
          </LandingButton>
        </div>
      </div>
      <div class="gap-md order-2 flex min-w-0 flex-col lg:order-none lg:flex-[999_1_52rem]">
        <div class="lg:pb-xxx-huge lg:pr-xxx-huge relative">
          <div
            class="left-xxx-huge top-xxx-huge border-line absolute bottom-0 right-0 hidden border lg:block"
            aria-hidden="true"
          />
          <div
            class="inset-xx-lg border-line bg-surface absolute hidden border lg:block"
            aria-hidden="true"
          />
          <div class="border-line bg-surface relative border">
            <BaseFrameBrackets corners="all" />
            <LandingSceneAnchor scene="studio-layers">
              <LandingStudioMock />
            </LandingSceneAnchor>
          </div>
        </div>
        <div class="lg:gap-x-xx-lg lg:gap-y-xxx-sm hidden lg:flex lg:flex-wrap lg:justify-between">
          <LandingLabel tone="bright">{{ t('landing.studio.caption.layer') }}</LandingLabel>
          <LandingLabel>{{ t('landing.studio.caption.layers') }}</LandingLabel>
        </div>
      </div>
    </LandingContainer>
  </section>
</template>
