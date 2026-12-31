<script setup lang="ts">
import { planCaptionClass, planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import type { CommanderText } from '../../models/commander-update.domain';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** What the chosen file brings, before the update: the same as on the screen of the device. */
const { t, locale } = useI18n();
const update = useCommanderUpdateStore();

const textOf = (text: CommanderText) => (locale.value === 'pl' ? text.pl : text.en);
const facts = computed(() => [
  ...(update.chosen.size > 0
    ? [
        {
          label: t('commander.update.news.takes'),
          text: t('commander.update.news.minutes', { n: Math.max(1, Math.ceil(update.seconds / 60)) }),
        },
      ]
    : []),
  ...(update.release ? [{ label: t('commander.update.news.oldest'), text: update.release.oldest }] : []),
]);
</script>

<template>
  <section
    class="gap-x-lg grid items-start lg:grid-cols-2"
    data-commander-update-news
  >
    <div class="gap-x-sm flex flex-col">
      <dl class="border-line border-t">
        <div
          v-for="{ label, text } in facts"
          :key="label"
          class="border-line gap-x-sm h-row flex items-center justify-between border-b"
        >
          <dt class="text-body-sm text-on-surface-dim">{{ label }}</dt>
          <dd class="text-body-md text-on-surface tabular-nums">{{ text }}</dd>
        </div>
      </dl>
      <p :class="planCaptionClass">{{ t('commander.update.news.pause') }}</p>
      <p
        v-if="update.offered"
        :class="planCaptionClass"
        role="status"
        data-commander-update-offered
      >
        {{ t(`commander.update.offered.${update.offered}`) }}
      </p>
    </div>
    <div v-if="update.release && update.release.notes.length > 0">
      <h3
        :class="planLabelClass"
        class="border-line pb-xxx-sm border-b"
      >
        {{ t('commander.update.news.title', { version: update.release.version }) }}
      </h3>
      <ul>
        <li
          v-for="({ title, text }, index) in update.release.notes"
          :key="index"
          class="border-line py-x-sm border-b"
        >
          <p class="text-body-md text-on-surface">{{ textOf(title) }}</p>
          <p class="text-body-sm text-on-surface-dim">{{ textOf(text) }}</p>
        </li>
      </ul>
    </div>
  </section>
</template>
