<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <p
    class="text-body-sm text-on-surface-dim"
    data-studio-plan-packages-tab
  >
    {{ t('studio.plan.panel.packages.empty') }}
  </p>
</template>
