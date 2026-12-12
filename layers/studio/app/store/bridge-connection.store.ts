import { defineStore } from 'pinia';
import { computed, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import { type BridgeAssetUploadState, createBridgeAssetUploadState } from '../application/bridge-asset-upload';
import { bridgeAudioDevices } from '../application/bridge-audio';
import {
  type BridgeConnectionState,
  createBridgeConnectionState,
  isBridgeSessionUsable,
} from '../application/bridge-connection';
import type { BridgeClient, BridgeCommandError, BridgeCommandPayload, BridgeCommandType } from '../ports/bridge-client';
import { portErr, type PortResult } from '../ports/result';

/**
 * Connection to the local Bridge process.
 *
 * Session state, kept apart from the project document (ADR-010). Nothing here is persisted
 * or written to `ProjectFile`. Losing Bridge does not touch `studio-session.store`.
 */
export const useBridgeConnectionStore = defineStore(STORE_KEYS.BRIDGE_CONNECTION, () => {
  const state = shallowRef<BridgeConnectionState>(createBridgeConnectionState());
  let client: BridgeClient | null = null;
  let unsubscribe: (() => void) | null = null;

  const status = computed(() => state.value.status);
  const isOnline = computed(() => state.value.status === 'connected');
  const isSessionUsable = computed(() => isBridgeSessionUsable(state.value));
  const isIncompatible = computed(() => state.value.status === 'incompatible');

  const hello = computed(() =>
    state.value.status === 'connected' || state.value.status === 'handshaking' ? state.value.hello : null,
  );

  const bridgeVersion = computed(() => {
    const current = state.value;
    if (current.status === 'incompatible') {
      return current.bridgeVersion;
    }
    if (current.status === 'connecting') {
      return current.health.bridgeVersion;
    }
    return hello.value?.bridgeVersion ?? null;
  });

  const connected = computed(() => (state.value.status === 'connected' ? state.value : null));
  const sessionState = computed(() => connected.value?.session?.state ?? null);
  const rtmpState = computed(() => connected.value?.rtmp?.state ?? null);
  const devices = computed(() => connected.value?.devices ?? []);
  /** Scene on Program, as Bridge reports it. */
  const programSceneId = computed(() => connected.value?.session?.programSceneId ?? null);
  /** Bridge can publish: an encoder, or `--simulate-output` (`simulated_output`). */
  const canPublish = computed(() => {
    const capabilities = connected.value?.hello.capabilities;
    return Boolean(
      capabilities && (capabilities.encoders.length > 0 || capabilities.features.includes('simulated_output')),
    );
  });
  /** Open `source.error` reports by source id. */
  const sourceErrors = computed(() => connected.value?.sourceErrors ?? {});
  /** Bridge serves the Program monitor (`GET /program.mjpeg`). */
  const canPreviewProgram = computed(
    () => connected.value?.hello.capabilities.features.includes('program_preview') ?? false,
  );
  /** Bridge serves what a source shows (`GET /sources/{id}.mjpeg`, contract 1.5). */
  const canPreviewSources = computed(
    () => connected.value?.hello.capabilities.features.includes('source_preview') ?? false,
  );
  /** Bridge captures displays itself (`screen_capture`). */
  const canCaptureScreens = computed(
    () => connected.value?.hello.capabilities.features.includes('screen_capture') ?? false,
  );
  /** Bridge captures single windows itself and lists them on `windows.list` (`window_capture`). */
  const canCaptureWindows = computed(
    () => connected.value?.hello.capabilities.features.includes('window_capture') ?? false,
  );
  /** Last window list Bridge sent, `null` until `requestWindows` was answered. */
  const windows = computed(() => connected.value?.windows ?? null);
  /** Bridge captures cameras itself (`camera_capture`). */
  const canCaptureCameras = computed(
    () => connected.value?.hello.capabilities.features.includes('camera_capture') ?? false,
  );
  /** Bridge's microphones while the session is usable, in Bridge's order. */
  const bridgeAudioInputs = computed(() =>
    isSessionUsable.value ? bridgeAudioDevices(devices.value, 'audio_input') : [],
  );
  /** Bridge's audio outputs while the session is usable, in Bridge's order. */
  const bridgeAudioOutputs = computed(() =>
    isSessionUsable.value ? bridgeAudioDevices(devices.value, 'audio_output') : [],
  );
  /** Microphones are picked from Bridge's list. A Bridge without an audio list leaves the browser's. */
  const listsAudioInputs = computed(() => bridgeAudioInputs.value.length > 0);
  /** The monitor output is picked from Bridge's list. */
  const listsAudioOutputs = computed(() => bridgeAudioOutputs.value.length > 0);
  /** Bridge accepts asset files over HTTP (contract 1.4). */
  const canUploadAssets = computed(
    () => connected.value?.hello.capabilities.features.includes('asset_upload') ?? false,
  );
  /** Asset files on their way to Bridge. Written by `useBridgeAssetUpload`. */
  const assetUpload = shallowRef<BridgeAssetUploadState>(createBridgeAssetUploadState());

  function setAssetUpload(next: BridgeAssetUploadState) {
    assetUpload.value = next;
  }

  /** The stream is simulated: nothing leaves the machine. */
  const isSimulated = computed(
    () => connected.value?.hello.capabilities.features.includes('simulated_output') ?? false,
  );

  /** Starts the connection through `next`. A second call with the same client does nothing. */
  function connect(next: BridgeClient) {
    if (client === next) {
      return;
    }
    disconnect();
    client = next;
    state.value = next.getState();
    unsubscribe = next.subscribe((value) => {
      state.value = value;
    });
    next.start();
  }

  /** Sends a command through the connected client. Without one the answer is `not-connected`. */
  function send<T extends BridgeCommandType>(
    type: T,
    payload: BridgeCommandPayload<T>,
  ): Promise<PortResult<void, BridgeCommandError>> {
    return client ? client.send(type, payload) : Promise.resolve(portErr({ kind: 'not-connected' }));
  }

  /** Asks Bridge for the windows it can capture. The answer arrives as `windows`. */
  function requestWindows(): Promise<PortResult<void, BridgeCommandError>> {
    return send('windows.list', {});
  }

  function disconnect() {
    if (!client) {
      return;
    }
    client.stop();
    unsubscribe?.();
    unsubscribe = null;
    client = null;
    state.value = createBridgeConnectionState();
  }

  return {
    state,
    status,
    isOnline,
    isSessionUsable,
    isIncompatible,
    hello,
    bridgeVersion,
    sessionState,
    rtmpState,
    devices,
    programSceneId,
    canPublish,
    isSimulated,
    sourceErrors,
    canPreviewProgram,
    canPreviewSources,
    canCaptureScreens,
    canCaptureWindows,
    windows,
    canCaptureCameras,
    bridgeAudioInputs,
    bridgeAudioOutputs,
    listsAudioInputs,
    listsAudioOutputs,
    canUploadAssets,
    assetUpload,
    setAssetUpload,
    connect,
    disconnect,
    send,
    requestWindows,
  };
});
