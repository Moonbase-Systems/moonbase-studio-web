import { computed, onMounted, onScopeDispose, ref } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import {
  bridgeHasProject,
  STUDIO_TOUR_CONDITIONS,
  studioTourConditions,
  type StudioTourRequirement,
  tourBroadcast,
} from '../application/studio-tours';
import { listBrowserCameras } from '../infrastructure/camera/browser-cameras';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { BASICS_TOUR } from '../tours/basics.tour';
import type { StudioRecordingHandle } from './useStudioRecording';
import { useTourPreparation } from './useTourPreparation';

/** Registers the tours of Studio and what their steps ask: requirements, done actions, and what is on air. */
export function useStudioTours(recording: Pick<StudioRecordingHandle, 'state'>): void {
  const tours = useTourStore();
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const projectSync = useBridgeProjectSyncStore();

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
      reasonKey: 'tour.requires.bridgeProject',
    },
    camera: {
      isMet: () => bridgePicture.value || browserPicture.value,
      reasonKey: 'tour.requires.camera',
    },
  };

  const conditions = computed(() =>
    studioTourConditions({
      project: store.project,
      activeSceneId: store.activeSceneId,
      programSceneId: bridge.programSceneId,
    }),
  );

  useTourPreparation('editor');

  const unregister = [
    tours.registerTour(BASICS_TOUR),
    tours.registerOffer(BASICS_TOUR.id),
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
