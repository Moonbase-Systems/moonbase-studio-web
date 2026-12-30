import { useThrottleFn } from '@vueuse/core';
import { onScopeDispose, watch } from 'vue';

import { normalizeLevelDb } from '../../../studio/app/models/audio.domain';
import type { AudioLevels } from '../../../studio/app/models/bridge/contract.generated';
import { useBridgeConnectionStore } from '../../../studio/app/store/bridge-connection.store';
import { createCommanderLive } from '../application/commander-live';
import type { CommanderCommand } from '../models/commander-live.domain';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';
import { useCommanderStudio } from './useCommanderStudio';

/** A change reaches the device within one frame of its screen, and a moving value does not flood the cable. */
const STATE_EVERY_MS = 33;
const LEVELS_EVERY_MS = 50;

/** Steers Studio from the connected Commander, in every view. Mount once, below `StudioWorkspace`. `onRun` hears every command. */
export function useCommanderLive(onRun: (command: CommanderCommand) => void = () => undefined): void {
  const commander = useCommanderStore();
  const profiles = useCommanderProfileStore();
  const bridge = useBridgeConnectionStore();
  const studio = useCommanderStudio();
  const live = createCommanderLive({
    studio: {
      ...studio,
      run: (command) => {
        studio.run(command);
        onRun(command);
      },
    },
    tell: commander.tell,
    onShown: (controls) => {
      commander.shown = new Map([...controls].map(([key, { shown }]) => [key, shown]));
    },
  });

  const stopEvents = commander.onControlEvent(live.handle);
  watch(() => profiles.steering, live.setProfile, { immediate: true });
  watch(() => commander.device, live.setDevice, { immediate: true });
  // After a demo the device shows what the demo left, so it needs everything again.
  watch(
    () => commander.demoShown === null,
    (over) => {
      if (over) {
        live.forget();
        live.refresh();
      }
    },
  );
  watch(studio.facts, useThrottleFn(live.refresh, STATE_EVERY_MS, true));

  const sendLevels = useThrottleFn(({ channels }: AudioLevels) => {
    const levels = new Map(channels.map(({ channelId, peakDb }) => [channelId, normalizeLevelDb(peakDb)]));
    live.sendLevels((id) => levels.get(id) ?? 0);
  }, LEVELS_EVERY_MS);
  const stopLevels = bridge.onAudioLevels(sendLevels);

  onScopeDispose(() => {
    stopEvents();
    stopLevels();
    live.setDevice(null);
    commander.shown = new Map();
  });
}
