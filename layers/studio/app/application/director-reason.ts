import type { DecisionReason, DirectorPlugin, PluginText } from '../models/bridge/contract.generated';
import type { VirtualStudio } from '../models/studio.domain';
import { pluginText } from './director-plugin-values';

/**
 * Why a scene is (or is about to be) on Program. `operator` is Bridge's own code; every other code belongs to
 * the plugin, which gives its text in the manifest (`reasons`).
 */
export type DirectorReasonView =
  /** The operator picked the scene and the director does not run the Program now. */
  | { key: 'operator' }
  /** The operator picked this scene while the director is in `auto`; it may change it later. */
  | { key: 'operatorPick' }
  /** The operator's scene is not one the director evaluates, so it waits. */
  | { key: 'paused' }
  /** Paused with a director scene on Program. */
  | { key: 'pausedHold' }
  | {
      key: 'plugin';
      code: string;
      /** `null` without a text in the manifest: the code is shown as written. */
      text: PluginText | null;
      person: string | null;
      camera: string | null;
    }
  /** A scene is on Program and Bridge reports no decision about it yet. */
  | { key: 'undecided' }
  /** No scene on Program and no decision. */
  | { key: 'none' };

export type PluginReason = Extract<DirectorReasonView, { key: 'plugin' }>;

/** A code of the plugin with the names of the person and the camera, as the document has them now. */
export const pluginReason = (
  reason: DecisionReason,
  studio: VirtualStudio | undefined,
  plugin: Pick<DirectorPlugin, 'reasons'> | null,
): PluginReason => ({
  key: 'plugin',
  code: reason.code,
  text: plugin?.reasons?.[reason.code] ?? null,
  person: studio?.people.find((item) => item.id === reason.personId)?.name ?? null,
  camera: studio?.cameras.find((item) => item.id === reason.cameraId)?.name ?? null,
});

/** "speaks (Anna, Camera 1)", "silence, wide shot". */
export const pluginReasonLabel = (reason: PluginReason, locale: string): string => {
  const text = pluginText(reason.text, locale) || reason.code;
  const subject = [reason.person, reason.camera].filter(Boolean).join(', ');
  return subject ? `${text} (${subject})` : text;
};
