import type { BridgeConnectionState } from './bridge-connection';

/**
 * Whether the studio view also needs the `director` feature of Bridge. Part F may turn this on:
 * an older Bridge would then lock the plan editor too, although editing needs no Bridge.
 */
export const STUDIO_VIEW_REQUIRES_DIRECTOR = false;

export type StudioViewAvailability = 'available' | 'offline' | 'incompatible' | 'no-director';

export const studioViewAvailability = (
  state: BridgeConnectionState,
  requireDirector: boolean = STUDIO_VIEW_REQUIRES_DIRECTOR,
): StudioViewAvailability => {
  if (state.status === 'connected') {
    return requireDirector && !state.hello.capabilities.features.includes('director') ? 'no-director' : 'available';
  }
  return state.status === 'incompatible' ? 'incompatible' : 'offline';
};
