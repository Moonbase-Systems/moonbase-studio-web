import { z } from 'zod';

import { createDefaultAudioChannel } from '../../models/audio.domain';
import type { AssetId, ElementId, SceneId, SourceId } from '../../models/ids.domain';
import { outputFrame } from '../../models/output-profile.domain';
import type { Project } from '../../models/project.domain';
import {
  type AnimationEndBehavior,
  type AnimationFormat,
  type AnimationMediaKind,
  type AnimationPlaybackMode,
  type AnimationPlaybackTrigger,
  type AnimationSource,
  type AudioSource,
  BROWSER_TAB_AUDIO_DEVICE_ID,
  type BrowserSource,
  type CameraSource,
  defaultAnimationFormat,
  hasOwnSoundChannel,
  type ImageSource,
  type ScreenCaptureTarget,
  type ScreenSource,
  type ShapeSource,
  type Source,
  type TextSource,
  type VideoSource,
} from '../../models/source.domain';
import { reuseScreenSourceOnPick } from '../../playback/screen-recapture';
import { portErr, portOk } from '../../ports/result';
import { animationSourceSettingsSchema } from '../../schemas/animation-source.schema';
import { BROWSER_FRAME_SIZE, browserPageUrlSchema, resolveBrowserPageUrl } from '../../schemas/browser-source.schema';
import type { CameraFormat } from '../bridge-camera';
import { isPortalScreen } from '../bridge-portal';
import { BRIDGE_WINDOW_PREFIX } from '../bridge-window';
import { assertInitialized, withClonedProject } from '../command-utils';
import type { CommandContext } from '../context';
import { applyElementFrameRules } from '../element-frame';
import type { StudioError, StudioReference, StudioResult } from '../errors';
import type { StudioSession } from '../session';
import { removeVisualSoundChannel } from '../visual-sound';

export type SourceDefinition =
  | Omit<BrowserSource, 'id'>
  | Omit<CameraSource, 'id'>
  | Omit<ScreenSource, 'id'>
  | Omit<ImageSource, 'id'>
  | Omit<VideoSource, 'id'>
  | Omit<TextSource, 'id'>
  | Omit<ShapeSource, 'id'>
  | Omit<AudioSource, 'id'>
  | Omit<AnimationSource, 'id'>;

const collectSourceReferences = (session: StudioSession, sourceId: SourceId): StudioReference[] => {
  const project = session.project!;
  const references: StudioReference[] = [];

  for (const scene of project.scenes) {
    for (const element of scene.elements) {
      if (element.type === 'audioVisual') {
        const channel = project.audioMixer.channels.find((item) => item.id === element.channelId);
        if (channel?.sourceIds.includes(sourceId)) {
          references.push({ kind: 'layer', sceneId: scene.id, layerId: element.id });
        }
      } else if (element.type !== 'overlay' && element.sourceId === sourceId) {
        references.push({ kind: 'layer', sceneId: scene.id, layerId: element.id });
      }
    }
  }

  const own = project.sources.find((item) => item.id === sourceId);
  for (const channel of project.audioMixer.channels) {
    // The channel of a video layer or a web page goes with its source, so it never blocks the removal.
    if (channel.sourceIds.includes(sourceId) && !(own && hasOwnSoundChannel(own))) {
      references.push({ kind: 'audio-channel', channelId: channel.id });
    }
  }

  return references;
};

const ensureAssetForSource = (project: Project, source: Source, name: string): void => {
  let assetId: AssetId | undefined;
  let assetType: 'image' | 'video' | undefined;

  if (source.type === 'image' || source.type === 'video') {
    assetId = source.assetId;
    assetType = source.type;
  }

  if (!assetId || !assetType) {
    return;
  }

  if (project.assets.some((asset) => asset.id === assetId)) {
    return;
  }

  project.assets.push({
    id: assetId,
    name,
    type: assetType,
    location: { kind: 'storageKey', key: 'pending/image' },
    availability: 'missing',
  });
};

export const addSource = (
  session: StudioSession,
  definition: SourceDefinition,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const trimmed = definition.name.trim();
  if (!trimmed) {
    return portErr({ kind: 'invalid-argument', message: 'Source name cannot be empty' });
  }

  const source = { ...structuredClone(definition), id: ctx.generateId(), name: trimmed } as Source;

  return withClonedProject(
    session,
    (project) => {
      ensureAssetForSource(project, source, trimmed);
      project.sources.push(source);
    },
    ctx,
  );
};

export const renameSource = (
  session: StudioSession,
  sourceId: SourceId,
  name: string,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const trimmed = name.trim();
  if (!trimmed) {
    return portErr({ kind: 'invalid-argument', message: 'Source name cannot be empty' });
  }

  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }

  return withClonedProject(
    session,
    (project) => {
      const target = project.sources.find((item) => item.id === sourceId)!;
      target.name = trimmed;
    },
    ctx,
  );
};

const browserSourceSchema = z.object({
  url: browserPageUrlSchema,
  width: z.number().positive(),
  height: z.number().positive(),
  refreshSettings: z.object({
    intervalMs: z.number().positive().nullable(),
    refreshOnActivate: z.boolean(),
    bypassCache: z.boolean(),
  }),
});

export type ScreenSourceChanges = {
  /** Display id from Bridge's device list, a window id from `windows.listed`, or a `portal:` id. */
  displayId?: string;
  /** What `displayId` names. Defaults to a display. Only read together with `displayId`. */
  captureTarget?: ScreenCaptureTarget;
  /** Title of the picked window, for `captureTarget: 'window'`. Bridge finds the window by it (D4). */
  windowTitle?: string;
  name?: string;
  /** Capture size of the chosen display. */
  width?: number;
  height?: number;
};

/** Points a screen source at another display or window. The element keeps its transform and effects. */
export const updateScreenSource = (
  session: StudioSession,
  sourceId: SourceId,
  changes: ScreenSourceChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }
  if (source.type !== 'screen') {
    return portErr({ kind: 'invalid-argument', message: 'Source is not a screen source' });
  }
  const name = changes.name?.trim();
  if (changes.name !== undefined && !name) {
    return portErr({ kind: 'invalid-argument', message: 'Source name cannot be empty' });
  }
  if (changes.displayId !== undefined && !changes.displayId) {
    return portErr({ kind: 'invalid-argument', message: 'Display id cannot be empty' });
  }
  if (changes.captureTarget === 'window' && !isWindowId(changes.displayId)) {
    return portErr({ kind: 'invalid-argument', message: 'A window needs a window id from Bridge' });
  }
  const sized = (value: number | undefined) => value === undefined || (Number.isFinite(value) && value > 0);
  if (!sized(changes.width) || !sized(changes.height)) {
    return portErr({ kind: 'invalid-argument', message: 'Capture size must be positive' });
  }

  return withClonedProject(
    session,
    (project) => {
      const target = project.sources.find((item) => item.id === sourceId);
      if (!target || target.type !== 'screen') {
        return;
      }
      if (name) {
        target.name = name.slice(0, 128);
      }
      if (changes.displayId !== undefined) {
        target.displayId = changes.displayId;
        const { windowTitle: _windowTitle, ...rest } = target.settings ?? {};
        target.settings =
          changes.captureTarget === 'window'
            ? { ...rest, captureTarget: 'window', ...windowTitleSetting(changes.windowTitle) }
            : // A display has no window title. A stale one would make Bridge look for that window.
              { ...rest, captureTarget: 'display' };
      }
      if (changes.width !== undefined) {
        target.width = changes.width;
      }
      if (changes.height !== undefined) {
        target.height = changes.height;
      }
    },
    ctx,
  );
};

/** A window from `windows.listed`, or one picked in the system dialog of Linux. */
const isWindowId = (id: string | undefined): boolean =>
  Boolean(id?.startsWith(BRIDGE_WINDOW_PREFIX)) || isPortalScreen(id);

/** `windowTitle` as stored, at most 512 characters like the schema allows. Absent when empty. */
const windowTitleSetting = (title: string | undefined): { windowTitle?: string } =>
  title ? { windowTitle: title.slice(0, 512) } : {};

/** A display, or a window (`target: 'window'`), picked from Bridge's lists for a screen layer. */
export type ScreenDisplayChoice = {
  id: string;
  name: string;
  width?: number;
  height?: number;
  /** What `id` names. Defaults to a display. */
  target?: ScreenCaptureTarget;
  /** Title of the picked window, saved so Bridge can find it again (D4). */
  windowTitle?: string;
};

/**
 * Shows the display `choice` on a screen layer, as one step in the history. A source that already
 * names a display or has a size is pointed at the new display, and every layer using it follows.
 * Otherwise a new source is added and the layer switches to it; the empty source it leaves is
 * removed when nothing else uses it.
 */
export const assignScreenDisplay = (
  session: StudioSession,
  sceneId: SceneId,
  elementId: ElementId,
  choice: ScreenDisplayChoice,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  const scene = session.project.scenes.find((item) => item.id === sceneId);
  if (!scene) {
    return portErr({ kind: 'scene-not-found', sceneId });
  }
  const element = scene.elements.find((item) => item.id === elementId);
  if (!element) {
    return portErr({ kind: 'layer-not-found', sceneId, layerId: elementId });
  }
  if (element.type !== 'screen') {
    return portErr({ kind: 'invalid-argument', message: 'Layer is not a screen layer' });
  }
  const name = choice.name.trim().slice(0, 128);
  if (!name) {
    return portErr({ kind: 'invalid-argument', message: 'Source name cannot be empty' });
  }
  if (!choice.id) {
    return portErr({ kind: 'invalid-argument', message: 'Display id cannot be empty' });
  }
  const captureTarget: ScreenCaptureTarget = choice.target ?? 'display';
  if (captureTarget === 'window' && !isWindowId(choice.id)) {
    return portErr({ kind: 'invalid-argument', message: 'A window needs a window id from Bridge' });
  }
  const sized = (value: number | undefined) => value === undefined || (Number.isFinite(value) && value > 0);
  if (!sized(choice.width) || !sized(choice.height)) {
    return portErr({ kind: 'invalid-argument', message: 'Capture size must be positive' });
  }
  const size = choice.width && choice.height ? { width: choice.width, height: choice.height } : {};
  const pickedWindow: ScreenSourceChanges =
    captureTarget === 'window' ? { captureTarget, windowTitle: choice.windowTitle } : {};

  const previous = session.project.sources.find((item) => item.id === element.sourceId);
  if (previous?.type === 'screen' && (previous.displayId || reuseScreenSourceOnPick(previous))) {
    // The layer keeps its place and effects; only the display behind its source changes.
    return updateScreenSource(session, previous.id, { displayId: choice.id, name, ...size, ...pickedWindow }, ctx);
  }
  if (element.locked) {
    return portErr({ kind: 'rule-violation', rule: 'layer-locked', message: 'Layer is locked' });
  }

  const sourceId = ctx.generateId();
  const dropPrevious =
    previous?.type === 'screen' &&
    !reuseScreenSourceOnPick(previous) &&
    collectSourceReferences(session, previous.id).every(
      (reference) => reference.kind === 'layer' && reference.sceneId === sceneId && reference.layerId === elementId,
    );

  return withClonedProject(
    session,
    (project) => {
      project.sources.push({
        id: sourceId,
        type: 'screen',
        name,
        displayId: choice.id,
        settings:
          captureTarget === 'window'
            ? { captureTarget: 'window', ...windowTitleSetting(choice.windowTitle) }
            : { captureTarget: 'display' },
        ...size,
      });
      const target = project.scenes.find((item) => item.id === sceneId)?.elements.find((item) => item.id === elementId);
      if (target?.type === 'screen') {
        target.sourceId = sourceId;
        applyElementFrameRules(project, target, { sourceId });
      }
      if (dropPrevious && previous) {
        project.sources = project.sources.filter((item) => item.id !== previous.id);
      }
    },
    ctx,
  );
};

/** A camera and format picked for a camera layer. `format: null` lets Bridge choose (D7). */
export type CameraDeviceChoice = { deviceId: string; name: string; format: CameraFormat | null };

const validCameraFormat = (format: CameraFormat | null): boolean =>
  format === null ||
  (Number.isFinite(format.width) &&
    format.width > 0 &&
    Number.isFinite(format.height) &&
    format.height > 0 &&
    (format.frameRate === undefined || (Number.isFinite(format.frameRate) && format.frameRate > 0)));

/**
 * Shows the camera `choice` on a camera layer, as one step in the history. The layer's source is
 * changed in place: a camera source is the device, so every layer using it follows.
 */
export const assignCameraDevice = (
  session: StudioSession,
  sceneId: SceneId,
  elementId: ElementId,
  choice: CameraDeviceChoice,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  const scene = session.project.scenes.find((item) => item.id === sceneId);
  if (!scene) {
    return portErr({ kind: 'scene-not-found', sceneId });
  }
  const element = scene.elements.find((item) => item.id === elementId);
  if (!element) {
    return portErr({ kind: 'layer-not-found', sceneId, layerId: elementId });
  }
  if (element.type !== 'camera') {
    return portErr({ kind: 'invalid-argument', message: 'Layer is not a camera layer' });
  }
  const source = session.project.sources.find((item) => item.id === element.sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId: element.sourceId });
  }
  if (source.type !== 'camera') {
    return portErr({ kind: 'invalid-argument', message: 'Source is not a camera source' });
  }
  if (!choice.deviceId) {
    return portErr({ kind: 'invalid-argument', message: 'Camera id cannot be empty' });
  }
  const name = choice.name.trim().slice(0, 128);
  if (!name) {
    return portErr({ kind: 'invalid-argument', message: 'Source name cannot be empty' });
  }
  if (!validCameraFormat(choice.format)) {
    return portErr({ kind: 'invalid-argument', message: 'Capture format must be positive' });
  }
  const format = choice.format;

  return withClonedProject(
    session,
    (project) => {
      const target = project.sources.find((item) => item.id === source.id);
      if (!target || target.type !== 'camera') {
        return;
      }
      target.deviceId = choice.deviceId;
      target.name = name;
      const { width: _width, height: _height, frameRate: _frameRate, ...rest } = target.settings ?? {};
      const settings = format
        ? {
            ...rest,
            width: format.width,
            height: format.height,
            ...(format.frameRate ? { frameRate: format.frameRate } : {}),
          }
        : rest;
      if (Object.keys(settings).length > 0) {
        target.settings = settings;
      } else {
        delete target.settings;
      }
    },
    ctx,
  );
};

/** A camera source pointed at another device id, optionally renamed. */
export type CameraDeviceReplacementChange = { sourceId: SourceId; deviceId: string; name?: string };

/** Swaps browser camera ids for Bridge ones (D8) on several sources in one history step. Settings stay. */
export const replaceCameraDevices = (
  session: StudioSession,
  replacements: readonly CameraDeviceReplacementChange[],
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  if (replacements.length === 0) {
    return portErr({ kind: 'invalid-argument', message: 'No camera to replace' });
  }
  for (const replacement of replacements) {
    const source = session.project.sources.find((item) => item.id === replacement.sourceId);
    if (!source) {
      return portErr({ kind: 'source-not-found', sourceId: replacement.sourceId });
    }
    if (source.type !== 'camera') {
      return portErr({ kind: 'invalid-argument', message: 'Source is not a camera source' });
    }
    if (!replacement.deviceId) {
      return portErr({ kind: 'invalid-argument', message: 'Camera id cannot be empty' });
    }
  }

  return withClonedProject(
    session,
    (project) => {
      for (const replacement of replacements) {
        const target = project.sources.find((item) => item.id === replacement.sourceId);
        if (target?.type !== 'camera') {
          continue;
        }
        target.deviceId = replacement.deviceId;
        const name = replacement.name?.trim().slice(0, 128);
        if (name) {
          target.name = name;
        }
      }
    },
    ctx,
  );
};

/** A microphone source pointed at another device id. The source keeps its name. */
export type AudioDeviceReplacementChange = { sourceId: SourceId; deviceId: string };

/** Swaps browser microphone ids for Bridge ones (D8) on several sources in one history step. */
export const replaceAudioDevices = (
  session: StudioSession,
  replacements: readonly AudioDeviceReplacementChange[],
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  if (replacements.length === 0) {
    return portErr({ kind: 'invalid-argument', message: 'No microphone to replace' });
  }
  for (const replacement of replacements) {
    const source = session.project.sources.find((item) => item.id === replacement.sourceId);
    if (!source) {
      return portErr({ kind: 'source-not-found', sourceId: replacement.sourceId });
    }
    if (source.type !== 'audio') {
      return portErr({ kind: 'invalid-argument', message: 'Source is not an audio source' });
    }
    if (!replacement.deviceId) {
      return portErr({ kind: 'invalid-argument', message: 'Microphone id cannot be empty' });
    }
  }

  return withClonedProject(
    session,
    (project) => {
      for (const replacement of replacements) {
        const target = project.sources.find((item) => item.id === replacement.sourceId);
        if (target?.type === 'audio') {
          target.deviceId = replacement.deviceId;
        }
      }
    },
    ctx,
  );
};

export type BrowserSourceChanges = {
  url?: string;
  width?: number;
  height?: number;
  refreshSettings?: Partial<BrowserSource['refreshSettings']>;
};

export const updateBrowserSource = (
  session: StudioSession,
  sourceId: SourceId,
  changes: BrowserSourceChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }
  if (source.type !== 'browser') {
    return portErr({ kind: 'invalid-argument', message: 'Source is not a browser source' });
  }

  const parsed = browserSourceSchema.safeParse({
    url: changes.url ?? source.url,
    width: changes.width ?? source.width,
    height: changes.height ?? source.height,
    refreshSettings: { ...source.refreshSettings, ...changes.refreshSettings },
  });
  if (!parsed.success) {
    return portErr({
      kind: 'invalid-argument',
      message: parsed.error.issues[0]?.message ?? 'Invalid browser source',
    });
  }

  return withClonedProject(
    session,
    (project) => {
      const target = project.sources.find((item) => item.id === sourceId);
      if (!target || target.type !== 'browser') {
        return;
      }
      const frame = outputFrame(project);
      const adoptProjectFrame =
        changes.width === undefined &&
        changes.height === undefined &&
        resolveBrowserPageUrl(parsed.data.url) !== null &&
        parsed.data.width === BROWSER_FRAME_SIZE &&
        parsed.data.height === BROWSER_FRAME_SIZE &&
        frame.width > 0 &&
        frame.height > 0;
      target.url = parsed.data.url;
      target.width = adoptProjectFrame ? frame.width : parsed.data.width;
      target.height = adoptProjectFrame ? frame.height : parsed.data.height;
      target.audio = source.audio;
      target.refreshSettings = parsed.data.refreshSettings;
      if (!adoptProjectFrame) {
        return;
      }
      for (const scene of project.scenes) {
        for (const element of scene.elements) {
          if (element.type !== 'browser' || element.sourceId !== sourceId) {
            continue;
          }
          if (element.transform.width !== BROWSER_FRAME_SIZE || element.transform.height !== BROWSER_FRAME_SIZE) {
            continue;
          }
          element.transform = { ...element.transform, width: frame.width, height: frame.height };
        }
      }
    },
    ctx,
  );
};

const pageWantsTabAudio = (project: Project): boolean =>
  project.sources.some((item) => item.type === 'browser' && item.audio === true);

const tabAudioSource = (project: Project) =>
  project.sources.find((item) => item.type === 'audio' && item.deviceId === BROWSER_TAB_AUDIO_DEVICE_ID);

const sceneUsesChannel = (project: Project, channelId: string): boolean =>
  project.scenes.some((scene) =>
    scene.elements.some((element) => element.type === 'audioVisual' && element.channelId === channelId),
  );

/** Drops the shared tab input once no browser layer still wants it. A scene layer keeps the channel and clears only `global`. */
const releaseBrowserTabAudio = (project: Project): void => {
  if (pageWantsTabAudio(project)) {
    return;
  }
  const audio = tabAudioSource(project);
  if (!audio) {
    return;
  }
  const channel = project.audioMixer.channels.find((item) => item.sourceIds.includes(audio.id));
  if (channel && sceneUsesChannel(project, channel.id)) {
    channel.global = false;
    return;
  }
  if (channel) {
    if (channel.sourceIds.length === 1) {
      project.audioMixer.channels = project.audioMixer.channels.filter((item) => item.id !== channel.id);
    } else {
      channel.sourceIds = channel.sourceIds.filter((id) => id !== audio.id);
    }
  }
  project.sources = project.sources.filter((item) => item.id !== audio.id);
};

const ensureBrowserTabAudio = (project: Project, name: string, ctx: CommandContext): void => {
  const existing = tabAudioSource(project);
  const audioId = existing?.id ?? ctx.generateId();
  if (!existing) {
    project.sources.push({ id: audioId, type: 'audio', name, deviceId: BROWSER_TAB_AUDIO_DEVICE_ID });
  }
  const channel = project.audioMixer.channels.find((item) => item.sourceIds.includes(audioId));
  if (!channel) {
    project.audioMixer.channels.push({
      ...createDefaultAudioChannel({ id: ctx.generateId(), name, sourceIds: [audioId] }),
      global: true,
    });
    return;
  }
  channel.global = true;
};

/** Includes or removes this browser page from the one global tab-audio channel. */
export const setBrowserPageAudio = (
  session: StudioSession,
  sourceId: SourceId,
  enabled: boolean,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }
  if (source.type !== 'browser') {
    return portErr({ kind: 'invalid-argument', message: 'Source is not a browser source' });
  }

  if (enabled && source.audio === true) {
    const audio = tabAudioSource(session.project);
    const channel = audio
      ? session.project.audioMixer.channels.find((item) => item.sourceIds.includes(audio.id))
      : undefined;
    if (audio && channel?.global) {
      return portOk(session);
    }
  }
  if (!enabled && source.audio !== true) {
    return portOk(session);
  }

  return withClonedProject(
    session,
    (project) => {
      const target = project.sources.find((item) => item.id === sourceId);
      if (!target || target.type !== 'browser') {
        return;
      }
      target.audio = enabled;
      if (enabled) {
        ensureBrowserTabAudio(project, target.name, ctx);
        return;
      }
      releaseBrowserTabAudio(project);
    },
    ctx,
  );
};

export type AnimationSourceChanges = {
  mediaKind?: AnimationMediaKind;
  format?: AnimationFormat;
  assetId?: AssetId;
  startFrame?: number;
  startOffsetMs?: number;
  startPositionMs?: number;
  durationMs?: number | null;
  trigger?: AnimationPlaybackTrigger;
  intervalMs?: number | null;
  playbackMode?: AnimationPlaybackMode;
  repeatCount?: number | null;
  playbackRate?: number;
  pauseOnHide?: boolean;
  resetOnSceneStart?: boolean;
  endBehavior?: AnimationEndBehavior;
  volume?: number;
};

export const updateAnimationSource = (
  session: StudioSession,
  sourceId: SourceId,
  changes: AnimationSourceChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }
  if (source.type !== 'animation') {
    return portErr({ kind: 'invalid-argument', message: 'Source is not an animation source' });
  }

  const mediaKind = changes.mediaKind ?? source.mediaKind;
  const parsed = animationSourceSettingsSchema.safeParse({
    mediaKind,
    format: changes.format ?? source.format ?? defaultAnimationFormat(mediaKind),
    assetId: changes.assetId ?? source.assetId,
    startFrame: changes.startFrame ?? source.startFrame,
    startOffsetMs: changes.startOffsetMs ?? source.startOffsetMs,
    startPositionMs: changes.startPositionMs ?? source.startPositionMs ?? 0,
    durationMs: changes.durationMs !== undefined ? changes.durationMs : source.durationMs,
    trigger: changes.trigger ?? source.trigger,
    intervalMs: changes.intervalMs !== undefined ? changes.intervalMs : source.intervalMs,
    playbackMode: changes.playbackMode ?? source.playbackMode ?? 'once',
    repeatCount: changes.repeatCount !== undefined ? changes.repeatCount : (source.repeatCount ?? 1),
    playbackRate: changes.playbackRate ?? source.playbackRate ?? 1,
    pauseOnHide: changes.pauseOnHide ?? source.pauseOnHide ?? true,
    resetOnSceneStart: changes.resetOnSceneStart ?? source.resetOnSceneStart ?? false,
    endBehavior: changes.endBehavior ?? source.endBehavior ?? 'hold',
    volume: changes.volume ?? source.volume ?? 1,
  });
  if (!parsed.success) {
    return portErr({
      kind: 'invalid-argument',
      message: parsed.error.issues[0]?.message ?? 'Invalid animation source',
    });
  }

  return withClonedProject(
    session,
    (project) => {
      const target = project.sources.find((item) => item.id === sourceId);
      if (!target || target.type !== 'animation') {
        return;
      }
      target.mediaKind = parsed.data.mediaKind;
      target.format = parsed.data.format ?? defaultAnimationFormat(parsed.data.mediaKind);
      target.assetId = parsed.data.assetId;
      target.startFrame = parsed.data.startFrame;
      target.startOffsetMs = parsed.data.startOffsetMs;
      target.startPositionMs = parsed.data.startPositionMs;
      target.durationMs = parsed.data.durationMs;
      target.trigger = parsed.data.trigger;
      target.intervalMs = parsed.data.intervalMs;
      target.playbackMode = parsed.data.playbackMode;
      target.repeatCount = parsed.data.repeatCount;
      target.playbackRate = parsed.data.playbackRate;
      target.pauseOnHide = parsed.data.pauseOnHide;
      target.resetOnSceneStart = parsed.data.resetOnSceneStart;
      target.endBehavior = parsed.data.endBehavior;
      target.volume = parsed.data.volume;
    },
    ctx,
  );
};

export const findSource = (session: StudioSession, sourceId: SourceId): StudioResult<Source> => {
  if (!session.isInitialized) {
    return portErr({ kind: 'invalid-state', reason: 'Session is not initialized' });
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }

  return portOk(source);
};

/** Rejects removal when any layer or audio channel still references the source. */
export const removeSource = (
  session: StudioSession,
  sourceId: SourceId,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }

  const references = collectSourceReferences(session, sourceId);
  if (references.length > 0) {
    const error: StudioError = {
      kind: 'reference-conflict',
      sourceId,
      references,
    };
    return portErr(error);
  }

  return withClonedProject(
    session,
    (project) => {
      const removing = project.sources.find((item) => item.id === sourceId);
      removeVisualSoundChannel(project, sourceId);
      project.sources = project.sources.filter((item) => item.id !== sourceId);
      if (removing?.type === 'browser' && removing.audio === true) {
        releaseBrowserTabAudio(project);
      }
      if (removing?.type === 'audio' && removing.deviceId === BROWSER_TAB_AUDIO_DEVICE_ID) {
        for (const item of project.sources) {
          if (item.type === 'browser') {
            item.audio = false;
          }
        }
      }
    },
    ctx,
  );
};
