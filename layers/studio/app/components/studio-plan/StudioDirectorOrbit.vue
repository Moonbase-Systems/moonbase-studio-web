<script setup lang="ts">
import { cn } from '~/utils/index';

import type { DeckSatellite } from '../../application/director-deck-view';
import { deckLaneClass } from './director-deck-classes';
import { deckSatelliteLabel } from './director-deck-text';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';
import { useSceneShortcutLabels } from './useSceneShortcutLabels';

const props = defineProps<{ satellites: DeckSatellite[]; canPick: boolean; picking: string | null }>();
const emit = defineEmits<{ pick: [sceneId: string] }>();

const { t } = useI18n();
const keys = useSceneShortcutLabels();

const enabled = (satellite: DeckSatellite) => props.canPick && !satellite.onProgram && props.picking === null;
const pick = (satellite: DeckSatellite) => {
  if (enabled(satellite)) {
    emit('pick', satellite.sceneId);
  }
};
</script>

<template>
  <div class="border-line pl-md flex flex-col border-l border-dashed">
    <span :class="[planLabelClass, 'flex min-h-[2rem] items-center']">{{ t('studio.director.deck.orbit.title') }}</span>
    <p
      v-if="satellites.length === 0"
      :class="planCaptionClass"
    >
      {{ t('studio.director.deck.orbit.empty') }}
    </p>
    <ul
      v-else
      :aria-label="t('studio.director.deck.orbit.title')"
    >
      <li
        v-for="satellite in satellites"
        :key="satellite.sceneId"
      >
        <button
          type="button"
          :class="[deckLaneClass(enabled(satellite)), 'gap-x-sm px-tiny']"
          :aria-label="deckSatelliteLabel(t, satellite)"
          :aria-disabled="!enabled(satellite)"
          :aria-keyshortcuts="keys.aria(true, satellite.key)"
          :title="t(`studio.director.deck.effect.${satellite.effect}`)"
          @click="pick(satellite)"
        >
          <svg
            aria-hidden="true"
            width="40"
            height="24"
            viewBox="0 0 40 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            :class="satellite.onProgram ? 'text-warning' : 'text-on-surface-dim'"
          >
            <rect
              x="15"
              y="7"
              width="10"
              height="10"
            />
            <path d="M2 9h10v6H2zM28 9h10v6H28zM12 12h3M25 12h3M20 7V2" />
          </svg>
          <span
            v-if="keys.label(true, satellite.key)"
            :class="[planLabelClass, 'whitespace-nowrap']"
          >
            {{ keys.label(true, satellite.key) }}
          </span>
          <!-- "On Program" stands under the name, so it never takes the name's place in a narrow orbit. -->
          <span class="flex min-w-0 flex-1 flex-col items-start">
            <span
              class="max-w-full truncate"
              :class="satellite.onProgram ? 'text-warning' : 'text-on-surface-dim'"
            >
              {{ satellite.name }}
            </span>
            <span
              v-if="satellite.onProgram"
              :class="cn(planLabelClass, 'text-warning whitespace-nowrap')"
            >
              {{ t('studio.director.program.onProgram') }}
            </span>
          </span>
        </button>
      </li>
    </ul>
    <p :class="[planCaptionClass, 'border-line pt-xxx-sm mt-xxx-sm border-t']">
      {{ t('studio.director.deck.orbit.hint') }}
    </p>
  </div>
</template>
