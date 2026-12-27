/**
 * Sample project files for the Bridge parser.
 *
 * Every fixture is built with the same commands the editor runs, so Bridge reads documents Studio
 * really writes. `pnpm bridge:fixtures` writes them into the sibling moonbase-bridge checkout.
 * Ids and times are fixed, so a regenerated file only changes when the document format does.
 */
import type { AssetDraft } from '../application/commands/asset-commands';
import { addAsset } from '../application/commands/asset-commands';
import type { AudioEffectLocation } from '../application/commands/audio-effect-commands';
import { addAudioEffect } from '../application/commands/audio-effect-commands';
import { createGroupFromElements } from '../application/commands/group-commands';
import { addLayer, type LayerUpdateChanges, updateLayer } from '../application/commands/layer-commands';
import { updateAudioMaster } from '../application/commands/mixer-commands';
import {
  addOverlaySound,
  type OverlayBusChanges,
  type OverlaySoundDraft,
  updateOverlayBus,
} from '../application/commands/overlay-sound-commands';
import {
  setMonitorDevice,
  type StreamOutputChanges,
  updateStreamOutput,
} from '../application/commands/project-commands';
import { createScene, setSceneBackground, setSceneDefaultTransition } from '../application/commands/scene-commands';
import { createProject, initializeSession } from '../application/commands/session-commands';
import { addSource, type SourceDefinition } from '../application/commands/source-commands';
import {
  addStudioCamera,
  addStudioMicrophone,
  addStudioPerson,
  setDirectorPlugin,
  setDirectorValue,
  setSceneDirectorEnabled,
  type StudioCameraDraft,
  type StudioMicrophoneDraft,
  type StudioPersonDraft,
  updateStudioRoom,
} from '../application/commands/studio-commands';
import { addTransition, type TransitionDraft } from '../application/commands/transition-commands';
import { turnOnVisualSound } from '../application/commands/visual-sound-commands';
import type { CommandContext } from '../application/context';
import type { StudioResult } from '../application/errors';
import { createEmptyStudioSession, type StudioSession } from '../application/session';
import type { AudioEffectType } from '../models/audio-effect.domain';
import { createDefaultElementCrop } from '../models/common.domain';
import {
  createDefaultBlurEffect,
  createDefaultChromaKeyEffect,
  createDefaultColorCorrectionEffect,
  createDefaultOutlineEffect,
  createDefaultShadowEffect,
  createDefaultSharpenEffect,
  type ElementEffect,
} from '../models/effects';
import { outputFrame } from '../models/output-profile.domain';
import type { ProjectFile } from '../models/project.domain';
import type { SceneBackground } from '../models/scene.domain';
import { createDefaultElementTransform } from '../models/scene-elements/scene-element-base.domain';
import { createDefaultAnimationSourceFields } from '../models/source.domain';
import type { DirectorPluginSettings, StudioRoom } from '../models/studio.domain';
import { toProjectFile } from './project-file';

/** Stand-in digest for a fixture file: the name's character codes in hex, padded to 64 digits. */
const fixtureDigest = (name: string): string =>
  Array.from(name, (char) => char.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('')
    .padEnd(64, '0')
    .slice(0, 64);

const FIXED_NOW = '2026-01-01T00:00:00.000Z';

/** `00000000-0000-4000-8000-000000000001`, `…002`, … */
const fixtureContext = (): CommandContext => {
  let next = 0;
  return {
    generateId: () => {
      next += 1;
      return `00000000-0000-4000-8000-${next.toString().padStart(12, '0')}`;
    },
    now: () => FIXED_NOW,
  };
};

const must = (result: StudioResult<StudioSession>, step: string): StudioSession => {
  if (!result.ok) {
    throw new Error(`bridge fixture: ${step} failed: ${JSON.stringify(result.error)}`);
  }
  return result.value;
};

/** Small wrapper so a fixture reads as a list of editor steps. */
class Builder {
  readonly ctx = fixtureContext();
  session: StudioSession;

  constructor(name: string) {
    const initialized = initializeSession(createEmptyStudioSession());
    if (!initialized.ok) {
      throw new Error('bridge fixture: initialize failed');
    }
    this.session = must(createProject(initialized.value, { name, type: 'broadcast' }, this.ctx), 'createProject');
    // `createEmptyProject` takes these from the clock and `crypto.randomUUID`, not from the context.
    this.session.project!.settings.outputProfile.id = 'output-profile-1';
    this.session.project!.metadata.createdAt = FIXED_NOW;
  }

  private get project() {
    return this.session.project!;
  }

  scene(name: string): string {
    this.session = must(createScene(this.session, name, this.ctx), `createScene ${name}`);
    return this.project.scenes.at(-1)!.id;
  }

  asset(draft: AssetDraft): string {
    this.session = must(addAsset(this.session, draft, this.ctx), `addAsset ${draft.name}`);
    return this.project.assets.at(-1)!.id;
  }

  source(definition: SourceDefinition): string {
    this.session = must(addSource(this.session, definition, this.ctx), `addSource ${definition.name}`);
    return this.project.sources.at(-1)!.id;
  }

  layer(sceneId: string, sourceId: string, name?: string): string {
    this.session = must(addLayer(this.session, sceneId, sourceId, { name }, this.ctx), `addLayer ${name ?? sourceId}`);
    return this.project.scenes.find((scene) => scene.id === sceneId)!.elements.at(-1)!.id;
  }

  update(sceneId: string, layerId: string, changes: LayerUpdateChanges): void {
    this.session = must(updateLayer(this.session, sceneId, layerId, changes, this.ctx), `updateLayer ${layerId}`);
  }

  streamOutput(changes: StreamOutputChanges): void {
    this.session = must(updateStreamOutput(this.session, changes, this.ctx), 'updateStreamOutput');
  }

  background(sceneId: string, background: SceneBackground): void {
    this.session = must(setSceneBackground(this.session, sceneId, background, this.ctx), 'setSceneBackground');
  }

  transition(draft: TransitionDraft): string {
    this.session = must(addTransition(this.session, draft, this.ctx), `addTransition ${draft.type}`);
    return this.project.transitions.at(-1)!.id;
  }

  defaultTransition(sceneId: string, transitionId: string): void {
    this.session = must(
      setSceneDefaultTransition(this.session, sceneId, transitionId, this.ctx),
      'setSceneDefaultTransition',
    );
  }

  group(sceneId: string, elementIds: string[], name: string): string {
    this.session = must(
      createGroupFromElements(this.session, sceneId, elementIds, this.ctx, { name }),
      'createGroupFromElements',
    );
    return this.project.scenes.find((scene) => scene.id === sceneId)!.groups.at(-1)!.id;
  }

  audioEffect(location: AudioEffectLocation, type: AudioEffectType): void {
    this.session = must(addAudioEffect(this.session, location, type, this.ctx), `addAudioEffect ${type}`);
  }

  visualSound(sourceId: string): void {
    this.session = must(turnOnVisualSound(this.session, sourceId, this.ctx), `turnOnVisualSound ${sourceId}`);
  }

  master(volume: number, muted: boolean): void {
    this.session = must(updateAudioMaster(this.session, { volume, muted }, this.ctx), 'updateAudioMaster');
  }

  overlaySound(draft: OverlaySoundDraft): void {
    this.session = must(addOverlaySound(this.session, draft, this.ctx), `addOverlaySound ${draft.name}`);
  }

  overlayBus(changes: OverlayBusChanges): void {
    this.session = must(updateOverlayBus(this.session, changes, this.ctx), 'updateOverlayBus');
  }

  monitorDevice(deviceId: string | null): void {
    this.session = must(setMonitorDevice(this.session, deviceId, this.ctx), 'setMonitorDevice');
  }

  studioRoom(room: Partial<StudioRoom>): void {
    this.session = must(updateStudioRoom(this.session, room, this.ctx), 'updateStudioRoom');
  }

  studioPerson(draft: StudioPersonDraft): string {
    this.session = must(addStudioPerson(this.session, draft, this.ctx), `addStudioPerson ${draft.name}`);
    return this.project.studio!.people.at(-1)!.id;
  }

  studioCamera(draft: StudioCameraDraft): string {
    this.session = must(addStudioCamera(this.session, draft, this.ctx), `addStudioCamera ${draft.name}`);
    return this.project.studio!.cameras.at(-1)!.id;
  }

  studioMicrophone(draft: StudioMicrophoneDraft): string {
    this.session = must(addStudioMicrophone(this.session, draft, this.ctx), `addStudioMicrophone ${draft.name}`);
    return this.project.studio!.microphones.at(-1)!.id;
  }

  sceneDirector(sceneId: string, enabled: boolean): void {
    this.session = must(setSceneDirectorEnabled(this.session, sceneId, enabled, this.ctx), 'setSceneDirectorEnabled');
  }

  director(pluginId: string, values: DirectorPluginSettings): void {
    this.session = must(setDirectorPlugin(this.session, pluginId, this.ctx), 'setDirectorPlugin');
    for (const [key, value] of Object.entries(values)) {
      this.session = must(setDirectorValue(this.session, pluginId, key, value, this.ctx), 'setDirectorValue');
    }
  }

  id(): string {
    return this.ctx.generateId();
  }

  file(): ProjectFile {
    return toProjectFile(this.project);
  }

  get current() {
    return this.project;
  }
}

const imageAsset = (name: string): AssetDraft => ({
  name,
  type: 'image',
  location: { kind: 'storageKey', key: `assets/${name}` },
  availability: 'available',
  metadata: { mimeType: 'image/png', width: 1280, height: 720, byteSize: 20480, sha256: fixtureDigest(name) },
});

const empty = (): ProjectFile => {
  const b = new Builder('Empty');
  b.scene('Scene 1');
  return b.file();
};

const elementsAll = (): ProjectFile => {
  const b = new Builder('Every element type');
  const scene = b.scene('All elements');
  const image = b.asset(imageAsset('logo.png'));
  const video = b.asset({
    name: 'intro.mp4',
    type: 'video',
    location: { kind: 'remoteUrl', url: 'https://example.com/intro.mp4' },
    availability: 'available',
    metadata: { mimeType: 'video/mp4', durationMs: 12000, width: 1920, height: 1080 },
  });

  const sources: SourceDefinition[] = [
    { type: 'camera', name: 'Camera', deviceId: 'camera-device-1' },
    { type: 'screen', name: 'Screen', displayId: 'display-1' },
    { type: 'image', name: 'Logo', assetId: image },
    { type: 'video', name: 'Intro', assetId: video, loop: true },
    { type: 'text', name: 'Title', content: 'Moonbase' },
    { type: 'shape', name: 'Box', shapeKind: 'rect' },
    {
      type: 'browser',
      name: 'Chat',
      url: 'https://example.com/chat',
      width: 800,
      height: 600,
      audio: false,
      refreshSettings: { intervalMs: null, refreshOnActivate: true, bypassCache: false },
    },
    { type: 'audio', name: 'Microphone', deviceId: 'mic-device-1' },
    { type: 'animation', name: 'Sparkle', ...createDefaultAnimationSourceFields('gif') },
  ];
  for (const definition of sources) {
    b.layer(scene, b.source(definition), definition.name);
  }

  // No command creates overlays yet. The shape follows `overlayElementSchema`.
  const project = b.current;
  project.scenes[0]!.elements.push({
    id: b.id(),
    name: 'Lower third',
    type: 'overlay',
    overlayKind: 'lower-third',
    content: { title: 'Guest', subtitle: 'Role' },
    animations: [],
    parentGroupId: null,
    transform: createDefaultElementTransform(outputFrame(project)),
    crop: createDefaultElementCrop(),
    appearance: { opacity: 1 },
    effects: [],
    visibility: true,
    locked: false,
  });
  return b.file();
};

const sourcesAll = (): ProjectFile => {
  const b = new Builder('Every source type');
  b.scene('Scene 1');
  b.source({
    type: 'camera',
    name: 'Camera with settings',
    deviceId: '\\\\?\\usb#vid_046d&pid_085e#0001#{e5323777-f976-4f5b-9b55-b94699c46e44}\\global',
    settings: { width: 1920, height: 1080, frameRate: 30, audioInputDeviceId: 'mic-1' },
  });
  b.source({ type: 'camera', name: 'Camera not assigned' });
  b.source({ type: 'screen', name: 'Display', displayId: 'display-2', settings: { captureTarget: 'display' } });
  b.source({
    type: 'screen',
    name: 'Window',
    displayId: 'window:chrome.exe:Chrome_WidgetWin_1:0x1A2B3C',
    settings: { captureTarget: 'window', windowTitle: 'Moonbase Studio - Google Chrome' },
  });
  b.source({ type: 'screen', name: 'Screen not assigned' });
  b.source({ type: 'audio', name: 'Microphone', deviceId: 'mic-1' });
  b.source({ type: 'audio', name: 'Audio not assigned' });
  b.source({ type: 'animation', name: 'Clip', ...createDefaultAnimationSourceFields('video') });
  return b.file();
};

const backgrounds = (): ProjectFile => {
  const b = new Builder('Backgrounds');
  b.scene('No background');
  const color = b.scene('Color background');
  const image = b.scene('Image background');
  b.background(color, { kind: 'color', color: '#1e293b' });
  b.background(image, { kind: 'image', assetId: b.asset(imageAsset('backdrop.png')) });
  return b.file();
};

const transformCrop = (): ProjectFile => {
  const b = new Builder('Transform and crop');
  const scene = b.scene('Placement');
  const asset = b.asset(imageAsset('photo.png'));
  const fitModes = ['contain', 'cover', 'fill', 'none'] as const;
  fitModes.forEach((fitMode, index) => {
    const layer = b.layer(scene, b.source({ type: 'image', name: `Photo ${fitMode}`, assetId: asset }));
    b.update(scene, layer, {
      transform: {
        x: 100 + index * 400,
        y: 200,
        width: 320,
        height: 180,
        rotation: index * 15,
        anchorX: index % 2 === 0 ? 0.5 : 0,
        anchorY: index % 2 === 0 ? 0.5 : 1,
        flipX: index === 1,
        flipY: index === 2,
        scaleX: 1 + index * 0.25,
        scaleY: 1,
      },
      crop: { left: 0.1, right: 0.05, top: 0, bottom: 0.2 },
      appearance: { opacity: 0.25 + index * 0.25 },
      settings: { fitMode, cornerRadius: index * 8 },
    });
  });
  const hidden = b.layer(scene, b.source({ type: 'shape', name: 'Hidden', shapeKind: 'rect' }));
  b.update(scene, hidden, { visibility: false, locked: true });
  return b.file();
};

const groups = (): ProjectFile => {
  const b = new Builder('Groups');
  const scene = b.scene('Grouped');
  const title = b.layer(scene, b.source({ type: 'text', name: 'Name', content: 'Guest' }));
  const box = b.layer(scene, b.source({ type: 'shape', name: 'Plate', shapeKind: 'rect' }));
  b.layer(scene, b.source({ type: 'text', name: 'Outside', content: 'Not grouped' }));
  const groupId = b.group(scene, [title, box], 'Lower third');
  const group = b.current.scenes[0]!.groups.find((item) => item.id === groupId)!;
  group.transform = { ...group.transform, x: 40, y: 800, rotation: 5 };
  group.appearance = { ...group.appearance, opacity: 0.8 };
  return b.file();
};

const effects = (): ProjectFile => {
  const b = new Builder('Element effects');
  const scene = b.scene('Effects');
  const camera = b.layer(scene, b.source({ type: 'camera', name: 'Camera', deviceId: 'camera-1' }));
  const maskSource = b.source({ type: 'image', name: 'Mask', assetId: b.asset(imageAsset('mask.png')) });
  const list: ElementEffect[] = [
    createDefaultChromaKeyEffect(b.id()),
    createDefaultColorCorrectionEffect(b.id()),
    createDefaultBlurEffect(b.id()),
    createDefaultSharpenEffect(b.id()),
    {
      id: b.id(),
      name: 'Mask',
      enabled: true,
      type: 'mask',
      parameters: { sourceId: maskSource, mode: 'alpha', inverted: false },
    },
    createDefaultShadowEffect(b.id()),
    { ...createDefaultOutlineEffect(b.id()), enabled: false },
  ];
  b.update(scene, camera, { effects: list });
  return b.file();
};

const audioMixer = (): ProjectFile => {
  const b = new Builder('Audio mixer');
  const scene = b.scene('Audio');
  b.layer(scene, b.source({ type: 'audio', name: 'Host mic', deviceId: 'mic-1' }));
  b.layer(scene, b.source({ type: 'audio', name: 'Guest mic', deviceId: 'mic-2' }));
  const [host] = b.current.audioMixer.channels;
  const channel = { scope: 'channel', channelId: host!.id } as const;
  for (const type of ['high-pass', 'eq-band', 'noise-gate', 'compressor', 'limiter'] as const) {
    b.audioEffect(channel, type);
  }
  b.audioEffect({ scope: 'master' }, 'limiter');
  b.audioEffect({ scope: 'overlay' }, 'compressor');
  b.master(0.8, false);
  const guest = b.current.audioMixer.channels[1]!;
  Object.assign(guest, { faderDb: -6, pan: -0.5, muted: true, trimDb: 3, syncOffsetMs: 40 });
  // Added last so the ids above do not shift.
  const sting = b.asset({
    name: 'sting.mp3',
    type: 'audio',
    location: { kind: 'storageKey', key: 'assets/sting.mp3' },
    availability: 'available',
    metadata: { mimeType: 'audio/mpeg', durationMs: 2500, byteSize: 40960, sha256: fixtureDigest('sting.mp3') },
  });
  b.overlaySound({
    name: 'Sting',
    assetId: sting,
    volumeDb: -6,
    loop: true,
    startTimeSec: 0.5,
    endTimeSec: 2,
    playbackRate: 1.25,
  });
  b.overlayBus({ faderDb: -3, solo: true, monitoring: 'monitor-and-output' });
  b.monitorDevice('speakers-1');
  return b.file();
};

/** MP4 layers whose sound is a mixer channel bound to the source: one shown twice, one left silent. */
const videoSound = (): ProjectFile => {
  const b = new Builder('Video sound');
  const first = b.scene('Scene 1');
  const second = b.scene('Scene 2');
  const clipAsset = b.asset({
    name: 'clip.mp4',
    type: 'video',
    location: { kind: 'storageKey', key: 'assets/clip.mp4' },
    availability: 'available',
    metadata: { mimeType: 'video/mp4', width: 1280, height: 720, byteSize: 81920, sha256: fixtureDigest('clip.mp4') },
  });
  const silentAsset = b.asset({
    name: 'silent.mp4',
    type: 'video',
    location: { kind: 'storageKey', key: 'assets/silent.mp4' },
    availability: 'available',
    metadata: { mimeType: 'video/mp4', width: 1280, height: 720, byteSize: 40960, sha256: fixtureDigest('silent.mp4') },
  });
  const clip = b.source({
    type: 'animation',
    name: 'Clip',
    ...createDefaultAnimationSourceFields('video'),
    assetId: clipAsset,
  });
  const silent = b.source({
    type: 'animation',
    name: 'Silent clip',
    ...createDefaultAnimationSourceFields('video'),
    assetId: silentAsset,
  });
  b.layer(first, clip, 'Clip');
  b.layer(first, silent, 'Silent clip');
  b.layer(second, clip, 'Clip again');
  b.visualSound(clip);
  const [channel] = b.current.audioMixer.channels;
  Object.assign(channel!, { faderDb: -6, trimDb: 2 });
  return b.file();
};

const transitions = (): ProjectFile => {
  const b = new Builder('Transitions');
  const scene = b.scene('Scene 1');
  b.scene('Scene 2');
  const drafts: TransitionDraft[] = [
    { type: 'cut', durationMs: 0, easing: 'linear', settings: {} },
    { type: 'fade', durationMs: 300, easing: 'ease-in-out', settings: { curve: 'ease-in' } },
    { type: 'dissolve', durationMs: 500, easing: 'linear', settings: { softEdge: 0.3 } },
    { type: 'slide', durationMs: 400, easing: 'ease-out', settings: { direction: 'left' } },
    { type: 'zoom', durationMs: 250, easing: 'linear', settings: { scale: 1.2 } },
  ];
  const ids = drafts.map((draft) => b.transition(draft));
  b.defaultTransition(scene, ids[1]!);
  return b.file();
};

const fractionalFps = (): ProjectFile => {
  const b = new Builder('29.97 fps');
  b.scene('Scene 1');
  Object.assign(b.current.settings.outputProfile, {
    name: '1080p 29.97',
    width: 1920,
    height: 1080,
    frameRate: 29.97,
    originPresetId: null,
  });
  return b.file();
};

const outputRtmp = (): ProjectFile => {
  const b = new Builder('RTMP output');
  b.scene('Scene 1');
  b.streamOutput({
    destination: { service: 'youtube', url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: 'fixture-key-1234' },
    video: { bitrateKbps: 6000, encoder: 'h264_nvenc', keyframeIntervalSec: 2 },
    audio: { bitrateKbps: 128 },
  });
  return b.file();
};

/**
 * A two-person talk with three cameras: who each scene shows, for Studio and Bridge alike.
 * The room is 6 x 4 m. (0, 0) is a corner, 0 degrees looks toward +x and 90 toward +z. The cameras
 * stand at the z = 0.3 wall and look into the room, the people sit at z = 2.5 and face the wall.
 */
const studioRoom = (): ProjectFile => {
  const b = new Builder('Studio room');
  const wide = b.scene('Wide');
  const host = b.scene('Host');
  const guest = b.scene('Guest');
  const board = b.scene('Board');
  const hidden = b.scene('Hidden camera');
  const wideCam = b.source({ type: 'camera', name: 'Camera wide', deviceId: 'camera-1' });
  const hostCam = b.source({ type: 'camera', name: 'Camera host', deviceId: 'camera-2' });
  const guestCam = b.source({ type: 'camera', name: 'Camera guest', deviceId: 'camera-3' });
  b.layer(wide, wideCam, 'Wide');
  b.layer(host, hostCam, 'Host');
  b.layer(guest, guestCam, 'Guest');
  b.layer(board, b.source({ type: 'text', name: 'Title', content: 'Break' }), 'Title');
  const hiddenLayer = b.layer(hidden, hostCam, 'Host hidden');
  b.update(hidden, hiddenLayer, { visibility: false });
  // Two microphone channels, as in `audioMixer()`.
  b.layer(wide, b.source({ type: 'audio', name: 'Host mic', deviceId: 'mic-1' }));
  b.layer(wide, b.source({ type: 'audio', name: 'Guest mic', deviceId: 'mic-2' }));
  const [hostChannel, guestChannel] = b.current.audioMixer.channels;
  b.studioRoom({ width: 6, depth: 4 });
  const hostPerson = b.studioPerson({ name: 'Host', position: { x: 2, z: 2.5 }, rotationDeg: 270 });
  const guestPerson = b.studioPerson({ name: 'Guest', position: { x: 4, z: 2.5 }, rotationDeg: 270 });
  b.studioCamera({
    name: 'Wide',
    sourceId: wideCam,
    position: { x: 3, z: 0.3 },
    height: 1.6,
    rotationDeg: 90,
    fovDeg: 70,
    shot: 'wide',
    priority: 3,
    target: { mode: 'auto', personIds: [hostPerson, guestPerson] },
  });
  b.studioCamera({
    name: 'Host close',
    sourceId: hostCam,
    position: { x: 2.5, z: 0.3 },
    height: 1.4,
    rotationDeg: 103,
    fovDeg: 30,
    shot: 'close',
    priority: 4,
    target: { mode: 'manual', personIds: [hostPerson] },
  });
  b.studioCamera({
    name: 'Guest close',
    sourceId: guestCam,
    position: { x: 3.5, z: 0.3 },
    height: 1.4,
    rotationDeg: 77,
    fovDeg: 30,
    shot: 'close',
    priority: 4,
    target: { mode: 'manual', personIds: [guestPerson] },
  });
  b.studioMicrophone({
    name: 'Host mic',
    channelId: hostChannel!.id,
    personId: hostPerson,
    position: { x: 2, z: 2.2 },
  });
  b.studioMicrophone({
    name: 'Guest mic',
    channelId: guestChannel!.id,
    personId: guestPerson,
    position: { x: 4, z: 2.2 },
  });
  for (const scene of [wide, host, guest, hidden]) {
    b.sceneDirector(scene, true);
  }
  b.director('moonbase.podcast', {
    minShotMs: 4000,
    'speaker.weight': 1,
    'occlusion.enabled': false,
    'occlusion.weight': 0.5,
  });
  return b.file();
};

/** File name → document. The names are what Bridge tests open. */
export const bridgeFixtures = (): Record<string, ProjectFile> => ({
  'empty.json': empty(),
  'elements-all.json': elementsAll(),
  'sources-all.json': sourcesAll(),
  'backgrounds.json': backgrounds(),
  'transform-crop.json': transformCrop(),
  'groups.json': groups(),
  'effects.json': effects(),
  'audio-mixer.json': audioMixer(),
  'video-sound.json': videoSound(),
  'transitions.json': transitions(),
  'fractional-fps.json': fractionalFps(),
  'output-rtmp.json': outputRtmp(),
  'studio-room.json': studioRoom(),
});
