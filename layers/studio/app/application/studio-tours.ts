import type { TourBroadcast } from '../../../tour/app/models/tour.domain';
import type { RecordingStatePayload, SessionState } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import { isRecordingBusy } from './bridge-connection';
import type { BridgeProjectSyncState } from './bridge-project-sync';

/** Names the steps of the tours use in `requires`. */
export const STUDIO_TOUR_REQUIREMENTS = ['bridge', 'bridge-project', 'camera'] as const;
/** Names the steps of the tours use in `waitFor`. */
export const STUDIO_TOUR_CONDITIONS = ['scene-added', 'element-added', 'scene-on-program'] as const;

/**
 * Names the steps of the tours use in `prepare`. Each one shows the Editor first.
 *
 * - `editor`: nothing more.
 * - `scene-open`: the edited scene is unfolded in the list.
 * - `preview-shown`: the monitor layout has the preview, not Program alone.
 */
export const STUDIO_TOUR_PREPARATIONS = ['editor', 'scene-open', 'preview-shown'] as const;

export type StudioTourRequirement = (typeof STUDIO_TOUR_REQUIREMENTS)[number];
export type StudioTourCondition = (typeof STUDIO_TOUR_CONDITIONS)[number];
export type StudioTourPreparation = (typeof STUDIO_TOUR_PREPARATIONS)[number];

/** States of the browser recorder that write a file, or are about to. */
const LOCAL_RECORDING = ['preparing', 'recording', 'paused', 'finalizing'];

/**
 * What is really on air, for the rule that no tour runs then.
 *
 * Only what Bridge reports and the browser recorder count. The demo project will keep its pretended
 * stream and recording to itself and send nothing to Bridge, so it does not belong here: a pretended
 * stream must not end the tour that teaches it.
 */
export const tourBroadcast = (input: {
  session: SessionState | null;
  bridgeRecording: Pick<RecordingStatePayload, 'state'> | null;
  localRecording: string;
}): TourBroadcast => ({
  streaming: input.session === 'running' || input.session === 'stopping',
  recording: isRecordingBusy(input.bridgeRecording) || LOCAL_RECORDING.includes(input.localRecording),
});

/**
 * Bridge holds the project of this tab and can switch Program.
 *
 * Not `isProjectInSync`: that one is false for a moment after every edit, and a tour that moves on in
 * that moment would pass over the step for no reason.
 */
export const bridgeHasProject = (sync: BridgeProjectSyncState): boolean =>
  sync.connected &&
  sync.localProjectId !== null &&
  sync.bridgeProject?.id === sync.localProjectId &&
  sync.bridge !== null &&
  sync.refused === null &&
  (sync.bridgeSession === 'ready' || sync.bridgeSession === 'running');

/** The conditions of the steps, from the document and the scene Bridge reports on Program. */
export const studioTourConditions = (input: {
  project: Pick<Project, 'scenes'> | null;
  activeSceneId: string | null;
  programSceneId: string | null;
}): Record<StudioTourCondition, boolean> => {
  const active = input.project?.scenes.find((scene) => scene.id === input.activeSceneId);
  return {
    'scene-added': (input.project?.scenes.length ?? 0) > 0,
    'element-added': (active?.elements.length ?? 0) > 0,
    'scene-on-program': active !== undefined && input.programSceneId === active.id,
  };
};
