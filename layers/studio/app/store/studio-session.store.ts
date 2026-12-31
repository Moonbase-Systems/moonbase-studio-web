import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import type { AssetChanges, AssetDraft } from '../application/commands/asset-commands';
import type { AudioEffectLocation } from '../application/commands/audio-effect-commands';
import type { LayerUpdateChanges } from '../application/commands/layer-commands';
import type { AudioChannelChanges, AudioChannelDraft } from '../application/commands/mixer-commands';
import type {
  OverlayBusChanges,
  OverlaySoundChanges,
  OverlaySoundDraft,
} from '../application/commands/overlay-sound-commands';
import type {
  AutoSetupChanges,
  OutputProfileChanges,
  ProjectChanges,
  StreamOutputChanges,
} from '../application/commands/project-commands';
import type { SceneEntryTransition } from '../application/commands/scene-commands';
import type {
  AnimationSourceChanges,
  AudioDeviceReplacementChange,
  BrowserSourceChanges,
  CameraDeviceChoice,
  CameraDeviceReplacementChange,
  ScreenDisplayChoice,
  ScreenSourceChanges,
  SourceDefinition,
} from '../application/commands/source-commands';
import type {
  StudioCameraChanges,
  StudioCameraDraft,
  StudioMicrophoneChanges,
  StudioMicrophoneDraft,
  StudioPersonChanges,
  StudioPersonDraft,
} from '../application/commands/studio-commands';
import type { TransitionChanges, TransitionDraft } from '../application/commands/transition-commands';
import type { StudioResult } from '../application/errors';
import {
  createEmptyStudioSession,
  getActiveScene,
  getSelectedLayerId,
  type StudioSession,
} from '../application/session';
import { createStudioService } from '../application/studio.service';
import type { AudioMaster, AudioTrackPresence } from '../models/audio.domain';
import type { AudioEffectType } from '../models/audio-effect.domain';
import type { StudioItemRef, WorkspaceView } from '../models/editor.domain';
import type {
  AssetId,
  ChannelId,
  EffectId,
  ElementId,
  GroupId,
  MicrophoneId,
  OverlaySoundId,
  PersonId,
  SceneId,
  SourceId,
  StudioCameraId,
  TransitionId,
} from '../models/ids.domain';
import type { Project, ProjectType } from '../models/project.domain';
import type { SceneBackground } from '../models/scene.domain';
import type { TextElementSettings } from '../models/scene-elements/text-element.domain';
import type { DirectorValue, StudioRoom } from '../models/studio.domain';
import type { AudioMigrationConflict } from '../serialization/audio-migration';

const deepFreeze = (value: unknown): void => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) {
    return;
  }
  Object.freeze(value);
  for (const nested of Object.values(value)) {
    deepFreeze(nested);
  }
};

export const useStudioSessionStore = defineStore(STORE_KEYS.STUDIO_SESSION, () => {
  const sessionRef = shallowRef(createEmptyStudioSession());
  const audioMigrationConflicts = ref<AudioMigrationConflict[]>([]);
  /** A pointer gesture is in progress. Its edits are not committed until it ends. */
  const gestureActive = ref(false);
  /** What the user had open, whole, while a demo or a tutorial shows a project of its own. */
  const aside = shallowRef<{ session: StudioSession; conflicts: AudioMigrationConflict[] } | null>(null);
  /** Saves and loads of the document in progress. */
  const documentWork = ref(0);

  const service = createStudioService({
    state: {
      get: () => sessionRef.value,
      set: (next) => {
        deepFreeze(next);
        sessionRef.value = next;
      },
    },
  });

  const endGesture = () => {
    gestureActive.value = false;
    service.endGesture();
  };

  /**
   * Puts the project of the user aside, with its undo, selection and unsaved changes, and opens another one that is
   * never saved. Refused while the document is being saved or loaded. Again: replaces only the lent project.
   */
  const lendProject = (project: Project): boolean => {
    if (documentWork.value > 0) {
      return false;
    }
    if (gestureActive.value) {
      endGesture();
    }
    const own = aside.value ?? { session: sessionRef.value, conflicts: audioMigrationConflicts.value };
    if (!service.openProject(project).ok) {
      return false;
    }
    aside.value = own;
    audioMigrationConflicts.value = [];
    return true;
  };

  /** Brings the project of the user back exactly as it was. Only the view on screen stays. */
  const returnProject = () => {
    const own = aside.value;
    if (!own) {
      return;
    }
    if (gestureActive.value) {
      endGesture();
    }
    const { workspaceView } = sessionRef.value.editor;
    sessionRef.value = { ...own.session, editor: { ...own.session.editor, workspaceView } };
    audioMigrationConflicts.value = own.conflicts;
    aside.value = null;
  };

  const project = computed(() => sessionRef.value.project);
  const activeSceneId = computed(() => sessionRef.value.editor.activeSceneId);
  const activeScene = computed(() => getActiveScene(sessionRef.value));
  const selectedLayerId = computed(() => getSelectedLayerId(sessionRef.value));
  const selectedLayerIds = computed(() => sessionRef.value.editor.selectedElementIds);
  const selectedOverlaySoundId = computed(() => sessionRef.value.editor.selectedOverlaySoundId);
  const selectedGlobalChannelId = computed(() => sessionRef.value.editor.selectedGlobalChannelId);
  const studio = computed(() => sessionRef.value.project?.studio ?? null);
  const workspaceView = computed(() => sessionRef.value.editor.workspaceView);
  const studioSelection = computed(() => sessionRef.value.editor.studioSelection);
  const isDirty = computed(() => sessionRef.value.isDirty);
  const isInitialized = computed(() => sessionRef.value.isInitialized);
  const canUndo = computed(() => (sessionRef.value.project?.history.past.length ?? 0) > 0);
  const canRedo = computed(() => (sessionRef.value.project?.history.future.length ?? 0) > 0);

  return {
    project,
    activeSceneId,
    activeScene,
    selectedLayerId,
    selectedLayerIds,
    selectedOverlaySoundId,
    selectedGlobalChannelId,
    studio,
    workspaceView,
    studioSelection,
    isDirty,
    isInitialized,
    canUndo,
    canRedo,
    audioMigrationConflicts,
    initialize: () => service.initialize(),
    undo: () => service.undo(),
    redo: () => service.redo(),
    runTransaction: (fn: () => StudioResult<StudioSession> | undefined) => service.runTransaction(fn),
    /** Edits between begin and end (a drag on the preview) undo as one step. */
    beginGesture: () => {
      gestureActive.value = true;
      service.beginGesture();
    },
    endGesture,
    gestureActive,
    lendProject,
    returnProject,
    /** The open project is a lent one. */
    lent: computed(() => aside.value !== null),
    /** The project of the user, also while another one is lent. */
    ownProject: computed(() => (aside.value?.session ?? sessionRef.value).project),
    ownDirty: computed(() => (aside.value?.session ?? sessionRef.value).isDirty),
    documentWork,
    createProject: (input?: { name?: string; type?: ProjectType }) => {
      audioMigrationConflicts.value = [];
      return service.createProject(input);
    },
    openProject: (project: Project) => service.openProject(project),
    setAudioMigrationConflicts: (conflicts: AudioMigrationConflict[]) => {
      audioMigrationConflicts.value = conflicts;
    },
    dismissAudioMigrationConflicts: () => {
      audioMigrationConflicts.value = [];
    },
    closeProject: () => {
      audioMigrationConflicts.value = [];
      return service.closeProject();
    },
    markSaved: () => service.markSaved(),
    restoreProject: (project: Project, dirty: boolean) => service.restoreProject(project, dirty),
    setActiveScene: (sceneId: SceneId) => service.setActiveScene(sceneId),
    setWorkspaceView: (view: WorkspaceView) => service.setWorkspaceView(view),
    selectStudioItem: (ref: StudioItemRef | null) => service.selectStudioItem(ref),
    updateStudioRoom: (changes: Partial<StudioRoom>) => service.updateStudioRoom(changes),
    addStudioCamera: (draft: StudioCameraDraft) => service.addStudioCamera(draft),
    updateStudioCamera: (cameraId: StudioCameraId, changes: StudioCameraChanges) =>
      service.updateStudioCamera(cameraId, changes),
    removeStudioCamera: (cameraId: StudioCameraId) => service.removeStudioCamera(cameraId),
    addStudioPerson: (draft: StudioPersonDraft) => service.addStudioPerson(draft),
    updateStudioPerson: (personId: PersonId, changes: StudioPersonChanges) =>
      service.updateStudioPerson(personId, changes),
    removeStudioPerson: (personId: PersonId) => service.removeStudioPerson(personId),
    addStudioMicrophone: (draft: StudioMicrophoneDraft) => service.addStudioMicrophone(draft),
    updateStudioMicrophone: (microphoneId: MicrophoneId, changes: StudioMicrophoneChanges) =>
      service.updateStudioMicrophone(microphoneId, changes),
    removeStudioMicrophone: (microphoneId: MicrophoneId) => service.removeStudioMicrophone(microphoneId),
    setSceneDirectorEnabled: (sceneId: SceneId, enabled: boolean) => service.setSceneDirectorEnabled(sceneId, enabled),
    setDirectorPlugin: (pluginId: string | null) => service.setDirectorPlugin(pluginId),
    setDirectorValue: (pluginId: string, key: string, value: DirectorValue | null) =>
      service.setDirectorValue(pluginId, key, value),
    selectLayer: (layerId: ElementId) => service.selectLayer(layerId),
    selectOverlaySound: (soundId: OverlaySoundId) => service.selectOverlaySound(soundId),
    selectGlobalChannel: (channelId: ChannelId) => service.selectGlobalChannel(channelId),
    setSelectedLayers: (layerIds: ElementId[]) => service.setSelectedLayers(layerIds),
    clearSelection: () => service.clearSelection(),
    createScene: (name?: string) => service.createScene(name),
    renameScene: (sceneId: SceneId, name: string) => service.renameScene(sceneId, name),
    duplicateScene: (sceneId: SceneId) => service.duplicateScene(sceneId),
    deleteScene: (sceneId: SceneId) => service.deleteScene(sceneId),
    moveSceneRelative: (sceneId: SceneId, direction: 'up' | 'down' | 'top' | 'bottom') =>
      service.moveSceneRelative(sceneId, direction),
    addLayer: (
      sceneId: SceneId,
      sourceId: SourceId,
      options?: {
        name?: string;
        transform?: LayerUpdateChanges['transform'];
        appearance?: LayerUpdateChanges['appearance'];
      },
    ) => service.addLayer(sceneId, sourceId, options),
    removeLayer: (sceneId: SceneId, layerId: ElementId) => service.removeLayer(sceneId, layerId),
    removeLayers: (sceneId: SceneId, layerIds: ElementId[]) => service.removeLayers(sceneId, layerIds),
    createGroupFromElements: (sceneId: SceneId, elementIds: ElementId[], name?: string) =>
      service.createGroupFromElements(sceneId, elementIds, name),
    addElementToGroup: (sceneId: SceneId, elementId: ElementId, groupId: GroupId) =>
      service.addElementToGroup(sceneId, elementId, groupId),
    groupElementsByDrop: (
      sceneId: SceneId,
      draggedElementId: ElementId,
      target: { kind: 'element'; elementId: ElementId } | { kind: 'group'; groupId: GroupId },
    ) => service.groupElementsByDrop(sceneId, draggedElementId, target),
    removeElementsFromGroup: (sceneId: SceneId, elementIds: ElementId[]) =>
      service.removeElementsFromGroup(sceneId, elementIds),
    dissolveGroup: (sceneId: SceneId, groupId: GroupId) => service.dissolveGroup(sceneId, groupId),
    renameGroup: (sceneId: SceneId, groupId: GroupId, name: string) => service.renameGroup(sceneId, groupId, name),
    renameLayer: (sceneId: SceneId, layerId: ElementId, name: string) => service.renameLayer(sceneId, layerId, name),
    duplicateLayer: (sceneId: SceneId, layerId: ElementId) => service.duplicateLayer(sceneId, layerId),
    updateLayer: (sceneId: SceneId, layerId: ElementId, changes: LayerUpdateChanges) =>
      service.updateLayer(sceneId, layerId, changes),
    remeasureText: (canMeasure: (settings: TextElementSettings) => boolean) => service.remeasureText(canMeasure),
    moveLayer: (sceneId: SceneId, layerId: ElementId, targetIndex: number) =>
      service.moveLayer(sceneId, layerId, targetIndex),
    moveElementBlock: (
      sceneId: SceneId,
      elementIds: ElementId[],
      anchorElementId: ElementId,
      place: 'before' | 'after',
    ) => service.moveElementBlock(sceneId, elementIds, anchorElementId, place),
    moveLayerRelative: (sceneId: SceneId, layerId: ElementId, direction: 'up' | 'down' | 'top' | 'bottom') =>
      service.moveLayerRelative(sceneId, layerId, direction),
    setLayerVisibility: (sceneId: SceneId, layerId: ElementId, visible: boolean) =>
      service.setLayerVisibility(sceneId, layerId, visible),
    setLayerLocked: (sceneId: SceneId, layerId: ElementId, locked: boolean) =>
      service.setLayerLocked(sceneId, layerId, locked),
    setSceneBackground: (sceneId: SceneId, background: SceneBackground) =>
      service.setSceneBackground(sceneId, background),
    setSceneDefaultTransition: (sceneId: SceneId, transitionId: TransitionId | null) =>
      service.setSceneDefaultTransition(sceneId, transitionId),
    setSceneEntryTransition: (sceneId: SceneId, choice: SceneEntryTransition) =>
      service.setSceneEntryTransition(sceneId, choice),
    addSource: (definition: SourceDefinition) => service.addSource(definition),
    renameSource: (sourceId: SourceId, name: string) => service.renameSource(sourceId, name),
    updateBrowserSource: (sourceId: SourceId, changes: BrowserSourceChanges) =>
      service.updateBrowserSource(sourceId, changes),
    setBrowserPageAudio: (sourceId: SourceId, enabled: boolean) => service.setBrowserPageAudio(sourceId, enabled),
    updateScreenSource: (sourceId: SourceId, changes: ScreenSourceChanges) =>
      service.updateScreenSource(sourceId, changes),
    assignScreenDisplay: (sceneId: SceneId, elementId: ElementId, choice: ScreenDisplayChoice) =>
      service.assignScreenDisplay(sceneId, elementId, choice),
    assignCameraDevice: (sceneId: SceneId, elementId: ElementId, choice: CameraDeviceChoice) =>
      service.assignCameraDevice(sceneId, elementId, choice),
    replaceCameraDevices: (replacements: readonly CameraDeviceReplacementChange[]) =>
      service.replaceCameraDevices(replacements),
    replaceAudioDevices: (replacements: readonly AudioDeviceReplacementChange[]) =>
      service.replaceAudioDevices(replacements),

    updateAnimationSource: (sourceId: SourceId, changes: AnimationSourceChanges) =>
      service.updateAnimationSource(sourceId, changes),
    findSource: (sourceId: SourceId) => service.findSource(sourceId),
    removeSource: (sourceId: SourceId) => service.removeSource(sourceId),
    updateProject: (changes: ProjectChanges) => service.updateProject(changes),
    updateOutputProfile: (changes: OutputProfileChanges) => service.updateOutputProfile(changes),
    updateOutputProfileName: (name: string) => service.updateOutputProfileName(name),
    applyOutputPreset: (presetId: string) => service.applyOutputPreset(presetId),
    updateCaptureFrameRate: (frameRate: 15 | 30 | 60) => service.updateCaptureFrameRate(frameRate),
    updatePreviewFrameRate: (frameRate: 15 | 30 | 60 | null) => service.updatePreviewFrameRate(frameRate),
    setMonitorDevice: (deviceId: string | null) => service.setMonitorDevice(deviceId),
    updateStreamOutput: (changes: StreamOutputChanges) => service.updateStreamOutput(changes),
    applyAutoSetup: (changes: AutoSetupChanges) => service.applyAutoSetup(changes),
    addAsset: (draft: AssetDraft) => service.addAsset(draft),
    updateAsset: (assetId: AssetId, changes: AssetChanges) => service.updateAsset(assetId, changes),
    removeAsset: (assetId: AssetId) => service.removeAsset(assetId),
    updateAudioMaster: (changes: Partial<AudioMaster>) => service.updateAudioMaster(changes),
    updateOverlayBus: (changes: OverlayBusChanges) => service.updateOverlayBus(changes),
    addOverlaySound: (draft: OverlaySoundDraft) => service.addOverlaySound(draft),
    updateOverlaySound: (soundId: OverlaySoundId, changes: OverlaySoundChanges) =>
      service.updateOverlaySound(soundId, changes),
    removeOverlaySound: (soundId: OverlaySoundId) => service.removeOverlaySound(soundId),
    addAudioChannel: (draft: AudioChannelDraft) => service.addAudioChannel(draft),
    updateAudioChannel: (channelId: ChannelId, changes: AudioChannelChanges) =>
      service.updateAudioChannel(channelId, changes),
    assignAudioSource: (channelId: ChannelId, sourceId: SourceId) => service.assignAudioSource(channelId, sourceId),
    removeAudioSource: (channelId: ChannelId, sourceId: SourceId) => service.removeAudioSource(channelId, sourceId),
    removeAudioChannel: (channelId: ChannelId) => service.removeAudioChannel(channelId),
    turnOnVisualSound: (sourceId: SourceId) => service.turnOnVisualSound(sourceId),
    turnOffVisualSound: (sourceId: SourceId) => service.turnOffVisualSound(sourceId),
    settleVisualSoundAfterFile: (
      sourceId: SourceId,
      input: { hadFile: boolean; oldTrack: AudioTrackPresence; newTrack: AudioTrackPresence },
    ) => service.settleVisualSoundAfterFile(sourceId, input),
    addAudioEffect: (location: AudioEffectLocation, type: AudioEffectType, name?: string) =>
      service.addAudioEffect(location, type, name),
    removeAudioEffect: (location: AudioEffectLocation, effectId: EffectId) =>
      service.removeAudioEffect(location, effectId),
    setAudioEffectEnabled: (location: AudioEffectLocation, effectId: EffectId, enabled: boolean) =>
      service.setAudioEffectEnabled(location, effectId, enabled),
    updateAudioEffectParameters: (location: AudioEffectLocation, effectId: EffectId, parameters: unknown) =>
      service.updateAudioEffectParameters(location, effectId, parameters),
    renameAudioEffect: (location: AudioEffectLocation, effectId: EffectId, name: string) =>
      service.renameAudioEffect(location, effectId, name),
    reorderAudioEffect: (location: AudioEffectLocation, effectId: EffectId, toIndex: number) =>
      service.reorderAudioEffect(location, effectId, toIndex),
    copyAudioEffect: (from: AudioEffectLocation, effectId: EffectId, to: AudioEffectLocation) =>
      service.copyAudioEffect(from, effectId, to),
    resetAudioEffect: (location: AudioEffectLocation, effectId: EffectId) =>
      service.resetAudioEffect(location, effectId),
    saveAudioChannelPreset: (channelId: ChannelId, name: string) => service.saveAudioChannelPreset(channelId, name),
    saveAudioEffectPreset: (location: AudioEffectLocation, effectId: EffectId, name: string) =>
      service.saveAudioEffectPreset(location, effectId, name),
    removeAudioPreset: (presetId: string) => service.removeAudioPreset(presetId),
    applyAudioChannelPreset: (channelId: ChannelId, presetId: string) =>
      service.applyAudioChannelPreset(channelId, presetId),
    applyAudioEffectPreset: (location: AudioEffectLocation, effectId: EffectId, presetId: string) =>
      service.applyAudioEffectPreset(location, effectId, presetId),
    saveElementEffectPreset: (sceneId: SceneId, elementId: ElementId, name: string) =>
      service.saveElementEffectPreset(sceneId, elementId, name),
    removeElementEffectPreset: (presetId: string) => service.removeElementEffectPreset(presetId),
    applyElementEffectPreset: (sceneId: SceneId, elementId: ElementId, presetId: string) =>
      service.applyElementEffectPreset(sceneId, elementId, presetId),
    addTransition: (draft: TransitionDraft) => service.addTransition(draft),
    updateTransition: (transitionId: TransitionId, changes: TransitionChanges) =>
      service.updateTransition(transitionId, changes),
    removeTransition: (transitionId: TransitionId) => service.removeTransition(transitionId),
  };
});
