<script setup lang="ts">
const { t } = useI18n();

// The contract for part K3: "Download" of the face analysis opens the Packages tab.
defineEmits<{ openPackages: [] }>();
</script>

<template>
  <p
    class="text-body-sm text-on-surface-dim"
    data-studio-plan-director-tab
  >
    {{ t('studio.plan.panel.director.empty') }}
  </p>
</template>
