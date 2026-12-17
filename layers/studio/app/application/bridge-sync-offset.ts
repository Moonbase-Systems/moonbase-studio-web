/**
 * Whether Bridge ignores the sync offset of a channel, so Studio says so under the field.
 *
 * Bridge delays a channel by a positive offset (up to 1000 ms) on Program only, not in the
 * headphones. It cannot play a channel earlier, so a negative offset plays as 0. This holds only
 * while Bridge mixes the program and has the project of this tab (another tab's project is not
 * this one's).
 */
export const bridgeIgnoresEarlyOffset = (input: {
  mixesAudio: boolean;
  loadedProjectId: string | null;
  projectId: string | null;
  syncOffsetMs: number;
}): boolean =>
  input.mixesAudio &&
  input.loadedProjectId !== null &&
  input.loadedProjectId === input.projectId &&
  input.syncOffsetMs < 0;
