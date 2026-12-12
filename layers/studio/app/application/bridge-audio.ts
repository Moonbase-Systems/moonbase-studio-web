import type { Device } from '../models/bridge/contract.generated';

/** The two audio kinds Bridge lists in `devices.changed`. */
export type BridgeAudioKind = 'audio_input' | 'audio_output';

/** An audio device Bridge listed, ready for a picker. */
export type BridgeAudioChoice = { id: string; name: string; isDefault: boolean };

/** Audio devices of one kind, in Bridge's order. */
export const bridgeAudioDevices = (devices: readonly Device[], kind: BridgeAudioKind): BridgeAudioChoice[] =>
  devices
    .filter((device) => device.kind === kind)
    .map((device) => ({ id: device.id, name: device.name, isDefault: device.isDefault }));

/** Whether a saved device id is unset, on Bridge's list, or missing from it. */
export type BridgeAudioPick = 'unset' | 'listed' | 'missing';

export const bridgeAudioPick = (
  deviceId: string | undefined,
  devices: readonly Device[],
  kind: BridgeAudioKind,
): BridgeAudioPick => {
  if (!deviceId) {
    return 'unset';
  }
  return devices.some((device) => device.kind === kind && device.id === deviceId) ? 'listed' : 'missing';
};
