import type { MixerSet } from '../../../studio/app/models/bridge/contract.generated';
import type { CommanderStrip, CommanderStripChange } from '../models/commander-live.domain';
import { stripKey } from './commander-holds';

/** `mixer.set` of the Bridge contract (1.21). */
export const mixerSet = (strip: CommanderStrip, change: CommanderStripChange): MixerSet => ({
  target: strip.kind,
  ...(strip.kind === 'channel' ? { channelId: strip.id } : {}),
  ...change,
});

/**
 * Sends the moving values of the mixer. A strip has one command on the way at a time, and the values
 * that come meanwhile go together in the next one, so a fast hand cannot fill the queue of Bridge.
 */
export const createMixerSender = (send: (payload: MixerSet) => Promise<unknown>) => {
  const waiting = new Map<string, CommanderStripChange>();
  const busy = new Set<string>();

  const pump = async (strip: CommanderStrip): Promise<void> => {
    const key = stripKey(strip);
    if (busy.has(key)) {
      return;
    }
    busy.add(key);
    try {
      for (let change = waiting.get(key); change; change = waiting.get(key)) {
        waiting.delete(key);
        await send(mixerSet(strip, change));
      }
    } finally {
      busy.delete(key);
    }
  };

  return (strip: CommanderStrip, change: CommanderStripChange): void => {
    const key = stripKey(strip);
    waiting.set(key, { ...waiting.get(key), ...change });
    void pump(strip);
  };
};
