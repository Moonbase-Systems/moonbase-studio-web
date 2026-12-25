import type { BridgeConnectionState } from './bridge-connection';

/**
 * Whether the studio view also needs the `director` feature of Bridge. It stays off (stage 11,
 * part F): editing the plan needs no director, and a Bridge without the audio mix does not advertise `director`.
 * Without it the director bar explains why.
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
