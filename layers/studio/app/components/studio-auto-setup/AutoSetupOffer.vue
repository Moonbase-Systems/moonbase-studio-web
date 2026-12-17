<script setup lang="ts">
import { useAutoSetup } from '../../composables/useAutoSetup';

const { t } = useI18n();
const autoSetup = useAutoSetup();
const headingId = useId();
</script>

<template>
  <section
    v-if="autoSetup.offerVisible.value"
    class="border-line bg-surface-container gap-sm p-md mx-md mt-md flex shrink-0 flex-col border"
    :aria-labelledby="headingId"
  >
    <h2
      :id="headingId"
      class="text-title text-on-surface font-sans font-light"
    >
      {{ t('studio.autoSetup.title') }}
    </h2>
    <p class="text-body-sm text-on-surface-dim font-sans">
      {{ t('studio.autoSetup.offer') }}
    </p>
    <div class="gap-md flex items-center">
      <button
        type="button"
        class="text-body-sm text-accent hover:text-accent-dim focus-visible:ring-accent focus-visible:ring-offset-surface font-sans outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        :data-auto-setup-offer-open="true"
        @click="autoSetup.open('offer')"
      >
        {{ t('studio.autoSetup.open') }}
      </button>
      <button
        type="button"
        class="text-body-sm text-on-surface hover:text-accent focus-visible:ring-accent focus-visible:ring-offset-surface font-sans outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        @click="autoSetup.dismissOffer()"
      >
        {{ t('studio.autoSetup.later') }}
      </button>
    </div>
  </section>
</template>
