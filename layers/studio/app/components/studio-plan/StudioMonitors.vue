<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <!-- Part K4 fills the two frames: the next scene and Program. -->
  <section
    :aria-label="t('studio.plan.monitors.label')"
    class="gap-md grid grid-cols-2"
    data-studio-monitors
  >
    <BaseFrame
      :label="t('studio.plan.monitors.next')"
      class="p-md"
    />
    <BaseFrame
      :label="t('studio.plan.monitors.program')"
      class="p-md"
    />
  </section>
</template>
