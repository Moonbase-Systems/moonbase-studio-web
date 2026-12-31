import { ActionKind, Language } from '@moonbase/commander-protocol';
import type { VirtualCommander } from '@moonbase/commander-protocol/virtual';

/** The names a real Commander shows for these actions in English. The virtual one starts with the Polish ones. */
const ENGLISH: Partial<Record<ActionKind, string>> = {
  [ActionKind.SCENE_PREVIOUS]: 'Previous',
  [ActionKind.SCENE_NEXT]: 'Next',
  [ActionKind.PREVIEW_TO_PROGRAM]: 'To Program',
  [ActionKind.DIRECTOR_MODE_TOGGLE]: 'Auto',
  [ActionKind.RECORDING_TOGGLE]: 'Recording',
  [ActionKind.STREAM_TOGGLE]: 'Stream',
  [ActionKind.MASTER_MUTE]: 'Mute',
  [ActionKind.SCREEN_VIEW]: 'Power',
};

/** Puts a new virtual set into English. Call it before the connection. */
export function speakEnglish(device: VirtualCommander): void {
  device.settings.language = Language.ENGLISH;
  for (const profile of device.profiles.values()) {
    profile.name = 'Factory';
    for (const mapping of profile.mappings) {
      mapping.label = ENGLISH[mapping.action?.kind ?? ActionKind.UNSPECIFIED] ?? mapping.label;
    }
  }
}
