import type { InjectionKey } from 'vue';
import { inject, onMounted, onScopeDispose, provide, reactive, ref, watch } from 'vue';

import { browserInputFor, isBridgeAudioId } from '../application/audio-device-match';
import { bridgeMicrophoneStatus } from '../application/bridge-audio-source';
import {
  type AudioDevicePort,
  AudioDeviceSession,
  type AudioDeviceSnapshot,
  type AudioInputStatus,
} from '../infrastructure/audio/audio-devices';
import { disarmBrowserProcessing, rawTabAudioConstraints } from '../infrastructure/audio/raw-capture';
import { microphoneSourcesToResume } from '../playback/microphone-resume';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import type { StudioAudioEngineHandle } from './useStudioAudioEngine';

/** A microphone the pickers offer: Bridge's list when connected, the browser's otherwise. */
export type MicrophoneChoice = {
  deviceId: string;
  label: string;
  named: boolean;
  /**
   * What the picker says. While Bridge mixes it is Bridge's: a microphone a channel uses is
   * `active` until Bridge reports an error. Use `capturing` to know whether the browser holds it.
   */
  status: AudioInputStatus;
  /** The browser has this microphone open. Never set by Bridge's readings. */
  capturing: boolean;
  isDefault: boolean;
};

export type StudioAudioDeviceHandle = {
  snapshot: AudioDeviceSnapshot;
  /** The pickers list Bridge's microphones and save its endpoint ids. */
  fromBridge: boolean;
  microphones: MicrophoneChoice[];
  /** Sources with a Bridge id the browser has no microphone for: no level until Bridge mixes (stage 9). */
  bridgeOnly: ReadonlySet<string>;
  systemEnded: boolean;
  systemLive: boolean;
  browserTabLive: boolean;
  revealLabels: () => Promise<void>;
  startMicrophone: (sourceId: string, deviceId: string) => Promise<void>;
  armSystemStream: (sourceId: string, stream: MediaStream) => void;
  captureBrowserTab: () => Promise<MediaStream | null>;
  attachBrowserTab: (sourceId: string, stream: MediaStream) => void;
};

const StudioAudioDevicesKey: InjectionKey<StudioAudioDeviceHandle> = Symbol('studio-audio-devices');

const emptySnapshot = (): AudioDeviceSnapshot => ({
  permission: 'unknown',
  labelsHidden: false,
  inputs: [],
  outputs: [],
});

const browserPort = (): AudioDevicePort => ({
  enumerateDevices: async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    const listed = await navigator.mediaDevices.enumerateDevices();
    return listed.map((device) => ({
      deviceId: device.deviceId,
      kind: device.kind,
      label: device.label,
      groupId: device.groupId,
    }));
  },
  getUserMedia: async (constraints) => {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    await disarmBrowserProcessing(stream.getAudioTracks());
    return stream;
  },
  addDeviceChangeListener: (listener) => {
    navigator.mediaDevices?.addEventListener('devicechange', listener);
  },
  removeDeviceChangeListener: (listener) => {
    navigator.mediaDevices?.removeEventListener('devicechange', listener);
  },
});

export function provideStudioAudioDevices(engine: StudioAudioEngineHandle): StudioAudioDeviceHandle {
  const snapshot = reactive<AudioDeviceSnapshot>(emptySnapshot());
  const systemEnded = ref(false);
  const systemLive = ref(false);
  const browserTabLive = ref(false);
  let session: AudioDeviceSession | null = null;
  let systemStream: MediaStream | null = null;
  let resumeGeneration = 0;
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const bridgeOnly = reactive(new Set<string>());

  const browserIdFor = (deviceId: string, fallbackName: string): string | null =>
    browserInputFor({ deviceId, fallbackName, devices: bridge.devices, browserInputs: snapshot.inputs });

  /**
   * A Bridge id is opened as the browser microphone with the same name (the mirror until stage 9).
   * Null when the browser has none.
   */
  const mirrorId = async (sourceId: string, deviceId: string): Promise<string | null> => {
    const name = store.project?.sources.find((source) => source.id === sourceId)?.name ?? '';
    let found = browserIdFor(deviceId, name);
    if (!found && snapshot.labelsHidden) {
      await session?.revealLabels();
      found = browserIdFor(deviceId, name);
    }
    return found;
  };

  const captureBrowserTab = async (): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      return null;
    }
    const focus = globalThis as { CaptureController?: new () => { setFocusBehavior: (behavior: string) => void } };
    const controller = focus.CaptureController ? new focus.CaptureController() : undefined;
    try {
      controller?.setFocusBehavior('no-focus-change');
    } catch {
      // The focus hint is optional. Capture still starts from this click.
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: rawTabAudioConstraints(),
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        ...(controller ? { controller } : {}),
      } as DisplayMediaStreamOptions);
    } catch {
      return null;
    }
    for (const track of stream.getVideoTracks()) {
      track.stop();
    }
    const audible = stream.getAudioTracks().filter((track) => track.readyState === 'live');
    if (audible.length === 0) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return null;
    }
    await disarmBrowserProcessing(audible);
    return stream;
  };

  const apply = (next: AudioDeviceSnapshot) => {
    snapshot.permission = next.permission;
    snapshot.labelsHidden = next.labelsHidden;
    snapshot.inputs = next.inputs;
    snapshot.outputs = next.outputs;
  };

  onMounted(() => {
    const next = new AudioDeviceSession(browserPort());
    session = next;
    const stop = next.start();
    const unsubscribe = next.subscribe(apply);
    const resumeMicrophones = async (skipOwned = false) => {
      const token = ++resumeGeneration;
      const project = store.project;
      const projectId = project?.id;
      if (!project || !projectId) {
        return;
      }
      try {
        // Matching a Bridge id needs the browser's list first.
        await next.refresh();
      } catch {
        // Without the list the saved browser ids still open.
      }
      for (const item of microphoneSourcesToResume(project)) {
        if (token !== resumeGeneration || store.project?.id !== projectId) {
          return;
        }
        if (skipOwned && next.ownedSourceIds().includes(item.sourceId)) {
          continue;
        }
        try {
          await handle.startMicrophone(item.sourceId, item.deviceId);
        } catch {
          // A missing device or a denied permission leaves the source in the document.
        }
      }
    };
    const stopResume = watch(
      () => store.project?.id,
      () => {
        void resumeMicrophones();
      },
      { immediate: true },
    );
    // Bridge's list may arrive after the project: open the mirrors it now names.
    const stopBridgeResume = watch(
      () => bridge.bridgeAudioInputs.map((device) => device.id).join('|'),
      () => {
        void resumeMicrophones(true);
      },
    );
    onScopeDispose(() => {
      stop();
      unsubscribe();
      stopResume();
      stopBridgeResume();
      session = null;
    });
  });

  const handle: StudioAudioDeviceHandle = reactive({
    snapshot,
    bridgeOnly,
    get fromBridge() {
      return bridge.listsAudioInputs;
    },
    get microphones(): MicrophoneChoice[] {
      if (!bridge.listsAudioInputs) {
        return snapshot.inputs.map((device) => ({
          deviceId: device.deviceId,
          label: device.label,
          named: device.named,
          status: device.status,
          capturing: device.status === 'active',
          isDefault: false,
        }));
      }
      return bridge.bridgeAudioInputs.map((device) => {
        const browserId = browserIdFor(device.id, device.name);
        const browserStatus = snapshot.inputs.find((input) => input.deviceId === browserId)?.status ?? 'available';
        return {
          deviceId: device.id,
          label: device.name,
          named: true,
          status:
            engine.levels.origin === 'bridge'
              ? bridgeMicrophoneStatus({
                  deviceId: device.id,
                  sources: store.project?.sources ?? [],
                  channels: store.project?.audioMixer.channels ?? [],
                  errors: bridge.sourceErrors,
                })
              : browserStatus,
          capturing: browserStatus === 'active',
          isDefault: device.isDefault,
        };
      });
    },
    get systemEnded() {
      return systemEnded.value;
    },
    get systemLive() {
      return systemLive.value;
    },
    get browserTabLive() {
      return browserTabLive.value;
    },
    revealLabels: async () => {
      await session?.revealLabels();
    },
    startMicrophone: async (sourceId, deviceId) => {
      if (!session) {
        return;
      }
      let target = deviceId;
      if (isBridgeAudioId(deviceId)) {
        const browserId = await mirrorId(sourceId, deviceId);
        if (!browserId) {
          bridgeOnly.add(sourceId);
          session?.releaseSource(sourceId);
          return;
        }
        target = browserId;
      }
      bridgeOnly.delete(sourceId);
      if (!session) {
        return;
      }
      const stream = await session.startMicrophone(sourceId, target);
      const tracks = stream.getAudioTracks();
      engine.armStream(sourceId, stream as MediaStream, () => {
        session?.releaseTracks(sourceId, tracks);
      });
    },
    armSystemStream: (sourceId, stream) => {
      systemStream = stream;
      systemEnded.value = false;
      systemLive.value = true;
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (systemStream !== stream) {
            return;
          }
          systemLive.value = false;
          systemEnded.value = true;
        });
      }
      engine.armStream(sourceId, stream);
    },
    captureBrowserTab,
    attachBrowserTab: (sourceId, stream) => {
      let active = true;
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (active) {
            browserTabLive.value = false;
          }
        });
      }
      engine.armStream(sourceId, stream, () => {
        active = false;
        browserTabLive.value = false;
        for (const track of stream.getTracks()) {
          track.stop();
        }
      });
      browserTabLive.value = true;
    },
  });

  provide(StudioAudioDevicesKey, handle);
  return handle;
}

export function useStudioAudioDevices(): StudioAudioDeviceHandle {
  return (
    inject(StudioAudioDevicesKey, null) ?? {
      snapshot: reactive(emptySnapshot()),
      fromBridge: false,
      microphones: [],
      bridgeOnly: new Set<string>(),
      systemEnded: false,
      systemLive: false,
      browserTabLive: false,
      revealLabels: async () => undefined,
      startMicrophone: async () => undefined,
      armSystemStream: () => undefined,
      captureBrowserTab: async () => null,
      attachBrowserTab: () => undefined,
    }
  );
}
