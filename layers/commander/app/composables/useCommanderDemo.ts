import { computed, ref } from 'vue';

import { useBridgeRecording } from '../../../studio/app/composables/useBridgeRecording';
import { useBridgeStream } from '../../../studio/app/composables/useBridgeStream';
import { useStudioRecording } from '../../../studio/app/composables/useStudioRecording';
import { shownRecording } from '../application/commander-recording';
import type { CommanderDemoControl, CommanderDemoStart } from '../models/commander-device.domain';
import type { CommanderRefusal, CommanderResult } from '../models/commander-profile.domain';
import { useCommanderStore } from '../store/commander.store';

/** The demo of the connected Commander, for the start page and for the bar over the set. */
export function useCommanderDemo() {
  const { t } = useI18n();
  const commander = useCommanderStore();
  const { stream } = useBridgeStream();
  const { controls: recording } = useBridgeRecording();
  const local = useStudioRecording();

  /** The same recording the device is told about: it refuses a demo during it. */
  const recorded = computed(() => ({
    state: recording.value.active ? ('live' as const) : ('idle' as const),
    canStart: false,
    canStop: false,
    since: null,
  }));

  const demo = computed(() => commander.device?.demo ?? null);
  const onAir = computed(
    () => stream.value.active || shownRecording(recorded.value, local.state.value).state !== 'idle',
  );
  /** What plays now, with the scene of the show or the step of the guide. */
  const playing = computed(() => {
    const { content, scene, step } = demo.value ?? {};
    if (!content) {
      return null;
    }
    const detail =
      content === 'show' && scene
        ? t(`commander.demo.scenes.${scene}`)
        : content === 'guide' && step
          ? t('commander.demo.step', { n: step })
          : null;
    return [t(`commander.start.contents.${content}`), detail].filter(Boolean).join(' · ');
  });

  const busy = ref(false);
  const refused = ref<string | null>(null);
  /** The device answers "not found" when it has no module to play on. */
  const refusalText = (reason: CommanderRefusal) =>
    t(reason === 'not-found' ? 'commander.demo.needsModule' : `commander.refusal.${reason}`);
  async function run(work: () => Promise<CommanderResult>) {
    busy.value = true;
    const result = await work();
    busy.value = false;
    refused.value = result.ok ? null : refusalText(result.reason);
  }

  return {
    demo,
    onAir,
    playing,
    busy,
    refused,
    start: (wanted: CommanderDemoStart) => run(() => commander.startDemo(wanted)),
    stop: () => run(() => commander.stopDemo()),
    control: (wanted: CommanderDemoControl) => run(() => commander.controlDemo(wanted)),
  };
}
