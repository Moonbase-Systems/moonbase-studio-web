<script setup lang="ts">
import type { ProposalRow, ProposalRowId } from '../../application/auto-setup';
import { formatMeasuredAt } from '../../application/auto-setup-measure';
import type { RecommendationWarning } from '../../application/stream-recommendation';

const props = defineProps<{
  rows: ProposalRow[];
  warnings: RecommendationWarning[];
  /** A target was really picked, so "the highest level that fits" is true. */
  fits: boolean;
  encoderLabel: (id: string) => string;
  /** The result rests on a measurement Bridge made: when, and on which card. `null` for an estimate. */
  measured: { at: string; adapter: string } | null;
}>();

const { t, locale } = useI18n();

/** `estimate` and `upload_unknown` have their own texts from the plan. */
const WARNING_KEY: Record<RecommendationWarning, string> = {
  estimate: 'studio.autoSetup.estimate',
  upload_unknown: 'studio.autoSetup.uploadWarning',
  link_too_slow: 'studio.autoSetup.warnings.link_too_slow',
  computer_too_slow: 'studio.autoSetup.warnings.computer_too_slow',
  software_encoder: 'studio.autoSetup.warnings.software_encoder',
  software_renderer: 'studio.autoSetup.warnings.software_renderer',
};

function formatValue(id: ProposalRowId, value: string): string {
  switch (id) {
    case 'frameRate':
    case 'capture':
      return t('studio.autoSetup.units.fps', { value });
    case 'bitrate':
    case 'audio':
      return t('studio.autoSetup.units.kbps', { value });
    case 'encoder':
      return props.encoderLabel(value);
    default:
      return value;
  }
}

const measuredText = computed(() => {
  if (!props.measured) {
    return null;
  }
  const time = formatMeasuredAt(props.measured.at, locale.value);
  return t('studio.autoSetup.measured', { time, adapter: props.measured.adapter });
});

/** The capture row only matters when it changes. */
const visibleRows = computed(() => props.rows.filter((row) => row.id !== 'capture' || row.current !== row.proposed));
const sizeChanges = computed(() => props.rows.some((row) => row.id === 'frame' && row.current !== row.proposed));
</script>

<template>
  <div class="gap-sm flex flex-col">
    <p
      v-if="measuredText"
      class="text-body-sm text-on-surface font-sans"
    >
      {{ measuredText }}
    </p>
    <p
      v-if="fits"
      class="text-body-sm text-on-surface-dim font-sans"
    >
      {{ t('studio.autoSetup.reason') }}
    </p>

    <table class="max-w-[56rem] border-collapse text-left">
      <thead>
        <tr class="border-line border-b">
          <th
            scope="col"
            class="text-label text-on-surface-dim py-tiny pr-md font-mono font-normal uppercase"
          >
            {{ t('studio.autoSetup.columns.setting') }}
          </th>
          <th
            scope="col"
            class="text-label text-on-surface-dim py-tiny pr-md font-mono font-normal uppercase"
          >
            {{ t('studio.autoSetup.columns.current') }}
          </th>
          <th
            scope="col"
            class="text-label text-on-surface-dim py-tiny font-mono font-normal uppercase"
          >
            {{ t('studio.autoSetup.columns.proposed') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in visibleRows"
          :key="row.id"
          class="border-line border-b"
        >
          <th
            scope="row"
            class="text-body-sm text-on-surface-dim py-tiny pr-md font-sans font-normal"
          >
            {{ t(`studio.autoSetup.rows.${row.id}`) }}
          </th>
          <td class="text-body-sm text-on-surface py-tiny pr-md font-sans tabular-nums">
            {{ formatValue(row.id, row.current) }}
          </td>
          <td
            class="text-body-sm py-tiny font-sans tabular-nums"
            :class="row.current === row.proposed ? 'text-on-surface' : 'text-accent'"
          >
            {{ formatValue(row.id, row.proposed) }}
          </td>
        </tr>
      </tbody>
    </table>

    <p
      v-if="sizeChanges"
      class="text-body-sm text-on-surface font-sans"
    >
      {{ t('studio.autoSetup.scaleNote') }}
    </p>

    <ul
      v-if="warnings.length > 0"
      class="gap-tiny flex flex-col"
    >
      <li
        v-for="warning in warnings"
        :key="warning"
        class="text-body-sm text-warning font-sans"
      >
        {{ t(WARNING_KEY[warning]) }}
      </li>
    </ul>
  </div>
</template>
