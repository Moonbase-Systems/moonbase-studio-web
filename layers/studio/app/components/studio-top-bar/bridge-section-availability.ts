import type { BridgeConnectionState } from '../../application/bridge-connection';
import { isBridgeSessionUsable } from '../../application/bridge-connection';

/** Options sections whose fields belong to the Bridge process. */
export const BRIDGE_SECTIONS = new Set<string>(['transmission', 'devices', 'readout', 'connection']);

export type BridgeSectionAvailability =
  /** Not a Bridge section. Always shown. */
  | 'local'
  /** Connected: fields are shown. */
  | 'shown'
  /** Standalone: fields are hidden, the values in the document stay. */
  | 'offline'
  /** Bridge speaks another contract major. */
  | 'incompatible';

export const bridgeSectionAvailability = (
  section: string,
  bridge: BridgeConnectionState,
): BridgeSectionAvailability => {
  if (!BRIDGE_SECTIONS.has(section)) {
    return 'local';
  }
  if (isBridgeSessionUsable(bridge)) {
    return 'shown';
  }
  return bridge.status === 'incompatible' ? 'incompatible' : 'offline';
};
