<script setup lang="ts">
import type { DirectorLogReason } from '../../application/director-log';
import { pluginReasonLabel } from '../../application/director-reason';
import { useDirector } from '../../composables/useDirector';
import { useDirectorLog } from '../../composables/useDirectorLog';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';

const { t, locale } = useI18n();
const log = useDirectorLog();
const { availability } = useDirector();
const id = useId();

const clockFormat = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }),
);

const clock = (at: string) => {
  const time = Date.parse(at);
  return Number.isNaN(time) ? '—' : clockFormat.value.format(time);
};

const reasonText = (reason: DirectorLogReason) =>
  reason.key === 'operator' ? t('studio.plan.log.operator') : pluginReasonLabel(reason, locale.value);
</script>

<template>
  <section
    :aria-labelledby="id"
    class="gap-tiny flex min-w-0 flex-col"
    data-studio-director-log
  >
    <span
      :id="id"
      :class="planLabelClass"
    >
      {{ t('studio.plan.log.label') }}
    </span>
    <p
      v-if="log.entries.length === 0"
      :class="planCaptionClass"
    >
      {{ availability === 'ready' ? t('studio.plan.log.empty') : t('studio.plan.log.unavailable') }}
    </p>
    <ol
      v-else
      class="flex min-w-0 flex-col"
    >
      <li
        v-for="entry in log.entries"
        :key="`${entry.sceneId}@${entry.at}`"
        class="h-row gap-x-sm flex min-w-0 items-center whitespace-nowrap"
      >
        <time
          :datetime="entry.at"
          :class="planLabelClass"
          class="tabular-nums"
        >
          {{ clock(entry.at) }}
        </time>
        <span class="text-body-sm text-on-surface shrink-0">
          {{ entry.sceneName ?? t('studio.plan.log.unknownScene') }}
        </span>
        <span
          :class="planCaptionClass"
          class="min-w-0 truncate"
        >
          {{ reasonText(entry.reason) }}
        </span>
      </li>
    </ol>
  </section>
</template>
