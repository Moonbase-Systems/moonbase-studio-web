/**
 * Whether Bridge captures the system audio of this document, so Studio does not ask the browser
 * for it (`getDisplayMedia`).
 *
 * All three must hold: Bridge advertises `system_audio`, it mixes the program (`audio_mix` and a
 * ready, running or stopping session), and the project it has loaded is the one of this tab.
 * Another tab's project would play its own system audio, not this one's.
 */
export const systemAudioFromBridge = (input: {
  playsSystemAudio: boolean;
  mixesAudio: boolean;
  loadedProjectId: string | null;
  projectId: string | null;
}): boolean =>
  input.playsSystemAudio &&
  input.mixesAudio &&
  input.loadedProjectId !== null &&
  input.loadedProjectId === input.projectId;
