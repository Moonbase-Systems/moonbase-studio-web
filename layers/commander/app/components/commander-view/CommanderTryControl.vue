<script setup lang="ts">
import { FADER_POSITION_MAX } from '@moonbase/commander-protocol';
import type { VirtualCommander } from '@moonbase/commander-protocol/virtual';

import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import {
  planButtonClass,
  planCaptionClass,
  planLabelClass,
} from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { toRef as toProtocolRef } from '../../application/commander-profile-messages';
import type { CommanderControl } from '../../models/commander-device.domain';
import { useCommanderProfileStore } from '../../store/commander-profile.store';

/** The hand of the person on the virtual set. */
/** `turnOnly`: an encoder without its press, for a place that asks only for a turn. */
const props = defineProps<{ device: VirtualCommander; control: CommanderControl; turnOnly?: boolean }>();

const { t } = useI18n();
const profiles = useCommanderProfileStore();
const place = computed(() => toProtocolRef(props.control));
const position = ref(0);
let down: ReturnType<typeof toProtocolRef> | null = null;

const press = () => {
  if (!down) {
    down = place.value;
    props.device.pressKey(down);
  }
};
const release = () => {
  if (down) {
    props.device.releaseKey(down);
    down = null;
  }
};
/** The fader the hand is on. */
let held: ReturnType<typeof toProtocolRef> | null = null;
const move = () => {
  held = place.value;
  props.device.moveFader(held, position.value);
};
const letGo = () => {
  if (held) {
    props.device.releaseFader(held);
    held = null;
  }
};
const pressEncoder = () => {
  props.device.turn(place.value, 0, true);
  props.device.turn(place.value, 0, false);
};

watch(
  place,
  (now) => {
    release();
    letGo();
    if (props.control.kind === 'fader') {
      position.value = props.device.fader(now).position;
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  release();
  letGo();
});
</script>

<template>
  <section class="border-line gap-x-sm pt-md mt-auto flex flex-col border-t">
    <h3 :class="planLabelClass">{{ t('commander.try.title') }}</h3>
    <p
      v-if="profiles.dirty"
      :class="planCaptionClass"
    >
      {{ t('commander.try.saveFirst') }}
    </p>
    <button
      v-if="control.kind === 'key'"
      type="button"
      :class="planButtonClass"
      data-commander-try
      @pointerdown="press"
      @pointerup="release"
      @pointerleave="release"
      @pointercancel="release"
      @keydown.space.prevent="press"
      @keydown.enter.prevent="press"
      @keyup.space="release"
      @keyup.enter="release"
      @blur="release"
    >
      {{ t('commander.try.press') }}
    </button>
    <div
      v-else-if="control.kind === 'encoder'"
      class="gap-xxx-sm flex"
    >
      <button
        type="button"
        :class="[planButtonClass, turnOnly && 'flex-1']"
        :aria-label="t('commander.try.left')"
        @click="device.turn(place, -1)"
      >
        −
      </button>
      <button
        v-if="!turnOnly"
        type="button"
        :class="[planButtonClass, 'flex-1']"
        @click="pressEncoder"
      >
        {{ t('commander.try.press') }}
      </button>
      <button
        type="button"
        :class="[planButtonClass, turnOnly && 'flex-1']"
        :aria-label="t('commander.try.right')"
        @click="device.turn(place, 1)"
      >
        +
      </button>
    </div>
    <input
      v-else
      v-model.number="position"
      type="range"
      min="0"
      :max="FADER_POSITION_MAX"
      :class="['accent-accent w-full', inspectorFocusRingClass]"
      :aria-label="t('commander.try.fader')"
      data-commander-try
      @input="move"
      @change="letGo"
    />
  </section>
</template>
