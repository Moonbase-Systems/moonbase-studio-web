<script setup lang="ts">
import type { BroadcastLink } from '../../application/broadcast-strip-view';
import { useBroadcastReadout } from '../../composables/useBroadcastReadout';
import { useDirectorLog } from '../../composables/useDirectorLog';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { planCaptionClass, planLabelClass, planUnitClass } from './studio-plan-classes';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();

// The strip is in both layouts, so the change log starts with the Studio view.
useDirectorLog();

const { view, fpsText, bitrateText, lostText } = useBroadcastReadout();

const LINK_CLASS: Record<BroadcastLink, string> = {
  offline: 'text-on-surface-dim',
  idle: 'text-on-surface-dim',
  connecting: 'text-warning',
  paused: 'text-warning',
  lost: 'text-error',
  simulated: 'text-on-surface-dim',
  unstable: 'text-warning',
  stable: 'text-accent',
};
</script>

<template>
  <!-- The parent gives the width: a full row under 1780 px, its own size beside the room label and the layout switch. -->
  <section
    :aria-label="t('studio.plan.broadcast.label')"
    class="gap-x-xx-lg gap-y-xxx-sm flex flex-wrap items-center"
    data-studio-broadcast-strip
  >
    <span
      :class="planLabelClass"
      aria-hidden="true"
    >
      {{ t('studio.plan.broadcast.label') }}
    </span>
    <dl class="contents">
      <div class="gap-xxx-sm flex items-baseline">
        <dt :class="planLabelClass">{{ t('studio.plan.broadcast.fps') }}</dt>
        <dd class="text-label text-on-surface font-mono tabular-nums">{{ fpsText }}</dd>
      </div>
      <div class="gap-xxx-sm flex items-baseline">
        <dt :class="planLabelClass">{{ t('studio.plan.broadcast.bitrate') }}</dt>
        <dd class="text-label text-on-surface font-mono tabular-nums">
          {{ bitrateText }}
          <span
            v-if="view.bitrateMbps !== null"
            :class="planUnitClass"
          >
            {{ t('studio.plan.broadcast.bitrateUnit') }}
          </span>
        </dd>
      </div>
      <div class="gap-xxx-sm flex items-baseline">
        <dt :class="planLabelClass">{{ t('studio.plan.broadcast.lost') }}</dt>
        <dd class="text-label text-on-surface font-mono tabular-nums">
          {{ lostText }}
          <span
            v-if="view.lostPercent !== null"
            :class="planUnitClass"
          >
            {{ t('studio.plan.broadcast.lostUnit') }}
          </span>
        </dd>
      </div>
      <div class="gap-xxx-sm flex items-baseline">
        <dt :class="planLabelClass">{{ t('studio.plan.broadcast.link') }}</dt>
        <dd
          class="text-label font-mono uppercase"
          :class="LINK_CLASS[view.link]"
          role="status"
        >
          {{ t(`studio.plan.broadcast.linkState.${view.link}`) }}
        </dd>
      </div>
    </dl>
    <p
      v-if="bridge.isSimulatedStudio"
      :class="planCaptionClass"
      data-simulated-studio
    >
      {{ t('studio.transport.simulatedStudio') }}
    </p>
  </section>
</template>
