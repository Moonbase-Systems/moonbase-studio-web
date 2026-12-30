import { refDebounced } from '@vueuse/core';
import { computed, onMounted, onScopeDispose, ref } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import {
  bridgeHasProject,
  bridgeProjectReason,
  STUDIO_TOUR_CONDITIONS,
  studioTourConditions,
  type StudioTourRequirement,
  type StudioTourView,
  tourBroadcast,
  tourLevels,
} from '../application/studio-tours';
import { listBrowserCameras } from '../infrastructure/camera/browser-cameras';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useOutputRehearsalStore } from '../store/output-rehearsal.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { AUDIO_TOUR } from '../tours/audio.tour';
import { BASICS_TOUR } from '../tours/basics.tour';
import { OUTPUT_TOUR } from '../tours/output.tour';
import { SCENES_TOUR } from '../tours/scenes.tour';
import { useInspectorTourPreparations } from './useInspectorTourPreparations';
import type { StudioRecordingHandle } from './useStudioRecording';
import { useTourDemoProject } from './useTourDemoProject';
import { useTourPreparation } from './useTourPreparation';

/** How long the levels stand still before a step takes them as set. */
const LEVEL_SETTLE_MS = 400;

/** Registers the tours of Studio and what they need: requirements, done actions, the demo project, what is on air. */
export function useStudioTours(recording: Pick<StudioRecordingHandle, 'state'>): void {
  const tours = useTourStore();
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const projectSync = useBridgeProjectSyncStore();
  const rehearsal = useOutputRehearsalStore();

  /** The browser itself can give a live picture: it shares screens, or lists a camera. */
  const browserPicture = ref(false);

  async function readBrowserPicture(): Promise<void> {
    browserPicture.value = Boolean(navigator.mediaDevices?.getDisplayMedia) || (await listBrowserCameras()).length > 0;
  }

  const onDeviceChange = (): void => void readBrowserPicture();
  onMounted(() => {
    void readBrowserPicture();
    navigator.mediaDevices?.addEventListener('devicechange', onDeviceChange);
  });

  const bridgePicture = computed(
    () =>
      bridge.canPickScreen ||
      bridge.canCaptureScreens ||
      (bridge.canCaptureCameras && bridge.devices.some((device) => device.kind === 'camera')),
  );

  const requirements: Record<StudioTourRequirement, { isMet: () => boolean; reasonKey: string }> = {
    bridge: { isMet: () => bridge.isOnline, reasonKey: 'tour.requires.bridge' },
    'bridge-project': {
      isMet: () => bridgeHasProject(projectSync.state),
      get reasonKey() {
        return bridgeProjectReason(projectSync.state);
      },
    },
    camera: {
      isMet: () => bridgePicture.value || browserPicture.value,
      reasonKey: 'tour.requires.camera',
    },
  };

  const view = computed<StudioTourView>(() => ({
    project: store.project,
    activeSceneId: store.activeSceneId,
    selectedElementIds: store.selectedLayerIds,
    selectedGlobalChannelId: store.selectedGlobalChannelId,
  }));
  const settledLevels = refDebounced(
    computed(() => tourLevels(view.value)),
    LEVEL_SETTLE_MS,
  );
  const conditions = computed(() =>
    studioTourConditions({
      ...view.value,
      programSceneId: bridge.programSceneId,
      settledLevels: settledLevels.value,
      rehearsal,
      workspaceView: store.workspaceView,
    }),
  );

  useTourDemoProject();
  useTourPreparation('editor');
  useTourPreparation('controller');
  useInspectorTourPreparations(() => view.value);

  const unregister = [
    ...[BASICS_TOUR, SCENES_TOUR, AUDIO_TOUR, OUTPUT_TOUR].map((tour) => tours.registerTour(tour)),
    ...Object.entries(requirements).map(([name, requirement]) => tours.registerRequirement(name, requirement)),
    ...STUDIO_TOUR_CONDITIONS.map((name) => tours.registerCondition(name, () => conditions.value[name])),
    tours.registerBroadcast(() =>
      tourBroadcast({
        session: bridge.sessionState,
        bridgeRecording: bridge.recording,
        localRecording: recording.state.value,
      }),
    ),
  ];

  onScopeDispose(() => {
    for (const remove of unregister) {
      remove();
    }
    if (typeof navigator !== 'undefined') {
      navigator.mediaDevices?.removeEventListener('devicechange', onDeviceChange);
    }
  });
}
