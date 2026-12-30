import type { TourBroadcast } from '../../../tour/app/models/tour.domain';
import type { AudioChannel } from '../models/audio.domain';
import type { RecordingStatePayload, SessionState } from '../models/bridge/contract.generated';
import type { WorkspaceView } from '../models/editor.domain';
import type { ElementId, SceneId } from '../models/ids.domain';
import type { Project } from '../models/project.domain';
import type { Scene } from '../models/scene.domain';
import type { SceneElement } from '../models/scene-element.domain';
import { audibleChannels } from './audio-meters';
import { isRecordingBusy } from './bridge-connection';
import type { BridgeProjectSyncState } from './bridge-project-sync';

/** Names the steps of the tours use in `requires`. */
export const STUDIO_TOUR_REQUIREMENTS = ['bridge', 'bridge-project', 'camera'] as const;
/** Names the steps of the tours use in `waitFor`. */
export const STUDIO_TOUR_CONDITIONS = [
  'scene-added',
  'second-scene-added',
  'element-added',
  'live-picture-added',
  'scene-on-program',
  'channel-added',
  'level-set',
  'channel-selected',
  'effect-added',
  'output-rehearsal-live',
  'output-rehearsal-recording',
  'output-rehearsal-stream-ended',
  'controller-open',
] as const;

/**
 * Names the steps of the tours use in `prepare`. Each one shows the Editor first, except `controller`.
 *
 * - `editor`: nothing more.
 * - `controller`: the view "Controller", and nothing more.
 * - `scene-open`: the edited scene is unfolded in the list.
 * - `elements-shown`: the same, for a scene that has elements. Opens one when the edited scene is empty.
 * - `add-panel`: the list of elements to add is open at the edited scene.
 * - `scene-menu`: the menu of the edited scene is open.
 * - `preview-shown`: the monitor layout has the preview, not Program alone.
 * - `program-shown`: with Bridge, the monitor layout has Program, not the preview alone.
 * - `options-stream`: Options is open on "Stream".
 * - `live-source`, `element-transform`: Properties shows that tab of a camera or screen, or of any element with a
 *   place in the picture.
 * - `channel-settings`, `channel-advanced`, `channel-effects`: Properties shows that part of a sound channel.
 */
export const STUDIO_TOUR_PREPARATIONS = [
  'editor',
  'controller',
  'scene-open',
  'elements-shown',
  'add-panel',
  'scene-menu',
  'preview-shown',
  'program-shown',
  'options-stream',
  'live-source',
  'element-transform',
  'channel-settings',
  'channel-advanced',
  'channel-effects',
] as const;

export type StudioTourRequirement = (typeof STUDIO_TOUR_REQUIREMENTS)[number];
export type StudioTourCondition = (typeof STUDIO_TOUR_CONDITIONS)[number];
export type StudioTourPreparation = (typeof STUDIO_TOUR_PREPARATIONS)[number];

/** States of the browser recorder that write a file, or are about to. */
const LOCAL_RECORDING = ['preparing', 'recording', 'paused', 'finalizing'];

/**
 * What is really on air, for the rule that no tour runs then.
 *
 * Only what Bridge reports and the browser recorder count. The rehearsal (`output-rehearsal.store.ts`) sends
 * nothing to Bridge and does not belong here: it must not end the tour that teaches the output.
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

/**
 * Text key of the reason why Bridge does not have the project. After a refusal of any kind nothing is sent until
 * something changes, so the step must not promise to start in a moment. A Bridge that cannot read the format
 * needs an update; for the others the badge of Bridge tells the reason.
 */
export const bridgeProjectReason = ({ refused }: BridgeProjectSyncState): string => {
  if (!refused) {
    return 'tour.requires.bridgeProject';
  }
  return refused.kind === 'unsupported_format' ? 'tour.requires.bridgeTooOld' : 'tour.requires.bridgeRefused';
};

type TourDocument = Pick<Project, 'scenes' | 'sources' | 'audioMixer'>;

/** The document and what is open in the editor, as far as the tours look at it. */
export type StudioTourView = {
  project: TourDocument | null;
  activeSceneId: string | null;
  selectedElementIds: readonly string[];
  selectedGlobalChannelId: string | null;
};

const activeSceneOf = ({ project, activeSceneId }: StudioTourView): Scene | undefined =>
  project?.scenes.find((scene) => scene.id === activeSceneId);

const selectedElementOf = (view: StudioTourView): SceneElement | undefined =>
  view.selectedElementIds.length === 1
    ? activeSceneOf(view)?.elements.find((element) => element.id === view.selectedElementIds[0])
    : undefined;

export const isLivePicture = (element: SceneElement): boolean => element.type === 'camera' || element.type === 'screen';

/** The element has a place in the picture, so Properties has the tab "Transform". */
export const hasTransform = (element: SceneElement): boolean => element.type !== 'audioVisual';

/**
 * The element a step shows: the selected one when it fits, else the top one that fits, in the edited
 * scene before the others.
 */
export const tourElement = (
  view: StudioTourView,
  fits: (element: SceneElement) => boolean,
): { sceneId: SceneId; elementId: ElementId } | null => {
  const active = activeSceneOf(view);
  const selected = selectedElementOf(view);
  if (active && selected && fits(selected)) {
    return { sceneId: active.id, elementId: selected.id };
  }
  const others = view.project?.scenes.filter((scene) => scene !== active) ?? [];
  for (const scene of active ? [active, ...others] : others) {
    const element = scene.elements.findLast(fits);
    if (element) {
      return { sceneId: scene.id, elementId: element.id };
    }
  }
  return null;
};

/** The sound channel Properties shows: a selected global one, or the one of a selected sound element. */
export const tourChannel = (view: StudioTourView): AudioChannel | null => {
  const selected = selectedElementOf(view);
  const channelId = selected?.type === 'audioVisual' ? selected.channelId : view.selectedGlobalChannelId;
  return view.project?.audioMixer.channels.find((channel) => channel.id === channelId) ?? null;
};

/** Channels in the mixer with their level. A step waits until this stands still, so not in the middle of a drag. */
export const tourLevels = ({ project, activeSceneId }: StudioTourView): string =>
  project
    ? audibleChannels(project, activeSceneId)
        .map(({ id, faderDb }) => `${id}:${faderDb}`)
        .join(' ')
    : '';

/**
 * The conditions of the steps. A new channel stands at 0 dB, so any other level was set by the user.
 * `settledLevels`: the last `tourLevels` that stood still. `rehearsal`: the stream and the recording a tour lets the
 * user try, never the real ones.
 */
export const studioTourConditions = (
  view: StudioTourView & {
    programSceneId: string | null;
    settledLevels: string;
    rehearsal: { streaming: boolean; recording: boolean; streamEnded: boolean };
    workspaceView: WorkspaceView;
  },
): Record<StudioTourCondition, boolean> => {
  const { project } = view;
  const active = activeSceneOf(view);
  const scenes = project?.scenes.length ?? 0;
  return {
    'scene-added': scenes > 0,
    'second-scene-added': scenes > 1,
    'element-added': (active?.elements.length ?? 0) > 0,
    'live-picture-added': active?.elements.some(isLivePicture) ?? false,
    'scene-on-program': active !== undefined && view.programSceneId === active.id,
    'channel-added': project?.audioMixer.channels.some((channel) => channel.global) ?? false,
    'level-set':
      project !== null &&
      audibleChannels(project, view.activeSceneId).some((channel) => channel.faderDb !== 0) &&
      tourLevels(view) === view.settledLevels,
    'channel-selected': tourChannel(view) !== null,
    'effect-added': (tourChannel(view)?.effects.length ?? 0) > 0,
    'output-rehearsal-live': view.rehearsal.streaming,
    'output-rehearsal-recording': view.rehearsal.recording,
    'output-rehearsal-stream-ended': view.rehearsal.streamEnded,
    'controller-open': view.workspaceView === 'controller',
  };
};
