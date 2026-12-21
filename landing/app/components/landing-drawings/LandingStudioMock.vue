<script setup lang="ts">
import LandingLabel from '../landing-label/LandingLabel.vue';

const { t } = useI18n();

const CAMERAS = [
  { number: 1, tone: 'text-on-surface' },
  { number: 2, tone: 'text-accent' },
  { number: 3, tone: 'text-on-surface' },
];
const SCENE_WIDTHS = ['w-[80%]', 'w-[60%]', 'w-[70%]'];
const LANES = [
  ['w-[30%]', 'w-[18%]', 'w-[40%]'],
  ['w-[12%]', 'w-[34%]', 'w-[20%]'],
  ['w-[48%]', 'w-[10%]', 'w-[30%]'],
] as const;
const METER_LEVELS = [5, 3, 6, 2];
const METER_CELLS = 7;
</script>

<template>
  <div
    role="img"
    :aria-label="t('landing.studio.mock.label')"
    class="bg-surface flex aspect-[16/10] w-full flex-col overflow-hidden"
  >
    <div class="h-control border-line px-x-sm gap-xxx-sm flex shrink-0 items-center border-b lg:gap-[1.2rem]">
      <!-- The logo has no size this small; the mock needs it so the project name fits on the phone. -->
      <BrandLogo
        size="small"
        class="text-accent !text-[1.4rem] lg:!text-[1.6rem]"
      />
      <span class="text-body-x-sm text-on-surface overflow-hidden whitespace-nowrap">
        {{ t('landing.studio.mock.project') }}
      </span>
      <span class="flex-1" />
      <BaseStatusBadge
        state="live"
        :label="t('landing.studio.mock.live')"
      />
    </div>
    <div class="flex min-h-0 flex-1">
      <div class="gap-tiny lg:gap-xxx-sm border-line p-x-sm flex flex-[0_0_26%] flex-col overflow-hidden border-r">
        <LandingLabel>{{ t('landing.studio.mock.plan') }}</LandingLabel>
        <span
          v-for="camera in CAMERAS"
          :key="camera.number"
          class="text-body-x-sm"
          :class="camera.tone"
        >
          {{ t('landing.studio.mock.camera', { number: camera.number }) }}
        </span>
        <span class="bg-line h-px shrink-0" />
        <LandingLabel>{{ t('landing.studio.mock.scenes') }}</LandingLabel>
        <span
          v-for="width in SCENE_WIDTHS"
          :key="width"
          class="h-xxx-sm bg-surface-container-high shrink-0"
          :class="width"
        />
      </div>
      <div class="gap-xxx-sm p-x-sm flex min-w-0 flex-1 flex-col">
        <LandingLabel>{{ t('landing.studio.mock.program') }}</LandingLabel>
        <div class="border-accent bg-surface-container p-xxx-sm relative min-h-0 flex-1 border">
          <BaseFrameBrackets corners="all" />
          <LandingLabel tone="bright">{{ t('landing.studio.mock.camera', { number: 2 }) }}</LandingLabel>
        </div>
        <div
          v-for="([before, active, after], lane) in LANES"
          :key="lane"
          class="gap-tiny flex"
        >
          <span
            class="h-xxx-sm bg-surface-container-high"
            :class="before"
          />
          <span
            class="h-xxx-sm bg-accent"
            :class="active"
          />
          <span
            class="h-xxx-sm bg-surface-container-high"
            :class="after"
          />
        </div>
      </div>
      <div class="border-line p-x-sm hidden flex-[0_0_20%] flex-col gap-[1.2rem] border-l lg:flex">
        <LandingLabel>{{ t('landing.studio.mock.levels') }}</LandingLabel>
        <div class="gap-xxx-sm flex">
          <div
            v-for="(level, meter) in METER_LEVELS"
            :key="meter"
            class="flex flex-col-reverse gap-[0.3rem]"
          >
            <span
              v-for="cell in METER_CELLS"
              :key="cell"
              class="h-xxx-sm w-[1rem]"
              :class="cell <= level ? 'bg-accent' : 'bg-surface-container-high'"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
