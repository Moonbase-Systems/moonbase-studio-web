import { type CaptureFrameRate, isCaptureFrameRate } from '../../models/capture-rate.domain';
import { matchingOutputPresetSize, outputPresetById } from '../../models/output-profile.domain';
import { isPreviewFrameRate, type PreviewFrameRateSetting } from '../../models/preview-rate.domain';
import type { ProjectSettings, ProjectType } from '../../models/project.domain';
import type { StreamAudioSettings, StreamDestination, StreamVideoSettings } from '../../models/stream-output.domain';
import { portErr, portOk } from '../../ports/result';
import { displayNameSchema } from '../../schemas/display-name.schema';
import { outputFrameNumberSchema } from '../../schemas/output-profile.schema';
import { streamAudioSchema, streamDestinationSchema, streamVideoSchema } from '../../schemas/stream-output.schema';
import { assertInitialized, withClonedProject } from '../command-utils';
import type { CommandContext } from '../context';
import type { StudioResult } from '../errors';
import type { StudioSession } from '../session';
import { resolveStreamSettings } from '../stream-settings';
import { scaleProjectLayout } from './scale-layout';

export type ProjectSettingsChanges = {
  video?: Partial<ProjectSettings['video']>;
  audio?: Partial<ProjectSettings['audio']>;
  output?: Partial<ProjectSettings['output']>;
  preferences?: Partial<ProjectSettings['preferences']>;
};

export type OutputProfileChanges = {
  name?: string;
  width?: number;
  height?: number;
  frameRate?: number;
};

export type ProjectChanges = {
  name?: string;
  type?: ProjectType;
  description?: string;
  settings?: ProjectSettingsChanges;
};

export const updateProject = (
  session: StudioSession,
  changes: ProjectChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  let name: string | undefined;
  if (changes.name !== undefined) {
    const parsed = displayNameSchema.safeParse(changes.name);
    if (!parsed.success) {
      return portErr({
        kind: 'invalid-argument',
        message: parsed.error.issues[0]?.message ?? 'Invalid project name',
      });
    }
    name = parsed.data;
  }

  const description = changes.description?.trim();

  return withClonedProject(
    session,
    (project) => {
      if (name !== undefined) {
        project.name = name;
      }
      if (changes.type !== undefined) {
        project.type = changes.type;
      }
      if (description !== undefined) {
        if (description) {
          project.metadata.description = description;
        } else {
          delete project.metadata.description;
        }
      }
      if (changes.settings?.video) {
        project.settings.video = { ...project.settings.video, ...changes.settings.video };
      }
      if (changes.settings?.audio) {
        project.settings.audio = { ...project.settings.audio, ...changes.settings.audio };
      }
      if (changes.settings?.output) {
        project.settings.output = { ...project.settings.output, ...changes.settings.output };
      }
      if (changes.settings?.preferences) {
        project.settings.preferences = { ...project.settings.preferences, ...changes.settings.preferences };
      }
    },
    ctx,
  );
};

const invalidProfile = (message: string): StudioResult<StudioSession> => portErr({ kind: 'invalid-argument', message });

/** Edits the active profile in place. Keeps `id` and `originPresetId`. */
export const updateOutputProfile = (
  session: StudioSession,
  changes: OutputProfileChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const next: OutputProfileChanges = {};
  if (changes.name !== undefined) {
    const parsed = displayNameSchema.safeParse(changes.name);
    if (!parsed.success) {
      return invalidProfile(parsed.error.issues[0]?.message ?? 'Invalid output profile name');
    }
    next.name = parsed.data;
  }
  if (changes.width !== undefined) {
    const parsed = outputFrameNumberSchema.safeParse(changes.width);
    if (!parsed.success) {
      return invalidProfile('Invalid output width');
    }
    next.width = parsed.data;
  }
  if (changes.height !== undefined) {
    const parsed = outputFrameNumberSchema.safeParse(changes.height);
    if (!parsed.success) {
      return invalidProfile('Invalid output height');
    }
    next.height = parsed.data;
  }
  if (changes.frameRate !== undefined) {
    const parsed = outputFrameNumberSchema.safeParse(changes.frameRate);
    if (!parsed.success) {
      return invalidProfile('Invalid output frame rate');
    }
    next.frameRate = parsed.data;
  }

  const current = session.project.settings.outputProfile;
  if (
    (next.name === undefined || next.name === current.name) &&
    (next.width === undefined || next.width === current.width) &&
    (next.height === undefined || next.height === current.height) &&
    (next.frameRate === undefined || next.frameRate === current.frameRate)
  ) {
    return portOk(session);
  }

  return withClonedProject(
    session,
    (project) => {
      project.settings.outputProfile = { ...project.settings.outputProfile, ...next };
    },
    ctx,
  );
};

export const updateOutputProfileName = (
  session: StudioSession,
  name: string,
  ctx: CommandContext,
): StudioResult<StudioSession> => updateOutputProfile(session, { name }, ctx);

/** Copies a built-in preset onto the active profile. The profile id stays. */
export const applyOutputPreset = (
  session: StudioSession,
  presetId: string,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  const preset = outputPresetById(presetId);
  if (!preset) {
    return invalidProfile(`Unknown output preset ${presetId}`);
  }

  const current = session.project.settings.outputProfile;
  if (
    current.name === preset.name &&
    current.width === preset.width &&
    current.height === preset.height &&
    current.originPresetId === preset.id
  ) {
    return portOk(session);
  }

  return withClonedProject(
    session,
    (project) => {
      project.settings.outputProfile = {
        ...project.settings.outputProfile,
        name: preset.name,
        width: preset.width,
        height: preset.height,
        originPresetId: preset.id,
      };
    },
    ctx,
  );
};

/** Sets the project capture clock. 15, 30 or 60. Does not change Program Output. */
export const updateCaptureFrameRate = (
  session: StudioSession,
  frameRate: CaptureFrameRate,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  if (!isCaptureFrameRate(frameRate)) {
    return invalidProfile('Invalid capture frame rate');
  }
  if (session.project.settings.capture.frameRate === frameRate) {
    return portOk(session);
  }
  return withClonedProject(
    session,
    (project) => {
      project.settings.capture = { frameRate };
    },
    ctx,
  );
};

/** Sets the Bridge preview clock. `null` follows the program and never asks for more than 30. */
export const updatePreviewFrameRate = (
  session: StudioSession,
  frameRate: PreviewFrameRateSetting,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  if (frameRate !== null && !isPreviewFrameRate(frameRate)) {
    return invalidProfile('Invalid preview frame rate');
  }
  if (session.project.settings.preview.frameRate === frameRate) {
    return portOk(session);
  }
  return withClonedProject(
    session,
    (project) => {
      project.settings.preview = { frameRate };
    },
    ctx,
  );
};

export type StreamOutputChanges = {
  destination?: Partial<StreamDestination>;
  video?: Partial<StreamVideoSettings>;
  audio?: Partial<StreamAudioSettings>;
};

/**
 * Edits where and how Bridge publishes (FR-02). Missing parts start from the defaults.
 *
 * The address is not checked for `rtmp://` here: the operator may still be typing. Numbers are.
 * An edit that changes nothing does not create a history entry.
 */
export const updateStreamOutput = (
  session: StudioSession,
  changes: StreamOutputChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  const current = resolveStreamSettings(session.project.settings.output);
  const destination = changes.destination
    ? streamDestinationSchema.safeParse({ ...current.destination, ...changes.destination })
    : null;
  const video = changes.video ? streamVideoSchema.safeParse({ ...current.video, ...changes.video }) : null;
  const audio = changes.audio ? streamAudioSchema.safeParse({ ...current.audio, ...changes.audio }) : null;
  for (const parsed of [destination, video, audio]) {
    if (parsed && !parsed.success) {
      return portErr({
        kind: 'invalid-argument',
        message: parsed.error.issues[0]?.message ?? 'Invalid stream settings',
      });
    }
  }

  const output = session.project.settings.output;
  const next = {
    destination: destination?.success ? destination.data : output.destination,
    video: video?.success ? video.data : output.video,
    audio: audio?.success ? audio.data : output.audio,
  };
  if (
    JSON.stringify([next.destination, next.video, next.audio]) ===
    JSON.stringify([output.destination, output.video, output.audio])
  ) {
    return portOk(session);
  }

  return withClonedProject(
    session,
    (project) => {
      const { profile } = project.settings.output;
      project.settings.output = {
        ...(profile === undefined ? {} : { profile }),
        ...(next.destination ? { destination: { ...next.destination } } : {}),
        ...(next.video ? { video: { ...next.video } } : {}),
        ...(next.audio ? { audio: { ...next.audio } } : {}),
      };
    },
    ctx,
  );
};

export type AutoSetupChanges = {
  width: number;
  height: number;
  frameRate: number;
  /** 60 when the target is 60, else `null`: a lower rate is left as it is. */
  captureFrameRate: CaptureFrameRate | null;
  video: StreamVideoSettings;
  audioBitrateKbps: number;
};

/**
 * Applies the automatic setup as one edit, so one undo restores the whole document: output
 * profile, capture rate, stream video and audio bitrate, and every scene scaled to the new frame
 * size. Never writes `settings.output.destination`, so the key cannot move to another address.
 *
 * Everything is validated before anything changes. The same values return the same session.
 */
export const applyAutoSetup = (
  session: StudioSession,
  changes: AutoSetupChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }

  for (const [value, message] of [
    [changes.width, 'Invalid output width'],
    [changes.height, 'Invalid output height'],
    [changes.frameRate, 'Invalid output frame rate'],
  ] as const) {
    if (!outputFrameNumberSchema.safeParse(value).success) {
      return invalidProfile(message);
    }
  }
  if (changes.captureFrameRate !== null && !isCaptureFrameRate(changes.captureFrameRate)) {
    return invalidProfile('Invalid capture frame rate');
  }
  const video = streamVideoSchema.safeParse(changes.video);
  if (!video.success) {
    return invalidProfile(video.error.issues[0]?.message ?? 'Invalid stream settings');
  }
  const audio = streamAudioSchema.safeParse({ bitrateKbps: changes.audioBitrateKbps });
  if (!audio.success) {
    return invalidProfile(audio.error.issues[0]?.message ?? 'Invalid stream settings');
  }

  const { project } = session;
  const current = project.settings.outputProfile;
  const preset = matchingOutputPresetSize(changes);
  const nextProfile = {
    ...current,
    name: preset?.name ?? `${changes.width}×${changes.height}`,
    width: changes.width,
    height: changes.height,
    frameRate: changes.frameRate,
    originPresetId: preset ? preset.id : current.originPresetId,
  };
  const nextCapture = changes.captureFrameRate ?? project.settings.capture.frameRate;
  const output = project.settings.output;
  if (
    JSON.stringify([nextProfile, nextCapture, video.data, audio.data]) ===
    JSON.stringify([current, project.settings.capture.frameRate, output.video, output.audio])
  ) {
    return portOk(session);
  }

  return withClonedProject(
    session,
    (draft) => {
      scaleProjectLayout(
        draft,
        { width: current.width, height: current.height },
        { width: changes.width, height: changes.height },
      );
      draft.settings.outputProfile = nextProfile;
      draft.settings.capture = { frameRate: nextCapture };
      draft.settings.output = { ...draft.settings.output, video: { ...video.data }, audio: { ...audio.data } };
    },
    ctx,
  );
};

/** Longest device id the document keeps. */
const DEVICE_ID_MAX = 512;

/**
 * Sets the monitor output, a Bridge `audio_output` id. `null` (or an empty id) means the system
 * output and removes the field.
 */
export const setMonitorDevice = (
  session: StudioSession,
  deviceId: string | null,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  const next = deviceId?.trim().slice(0, DEVICE_ID_MAX) || undefined;
  if (session.project.settings.audio.monitorDeviceId === next) {
    return portOk(session);
  }
  return withClonedProject(
    session,
    (project) => {
      if (next) {
        project.settings.audio.monitorDeviceId = next;
      } else {
        delete project.settings.audio.monitorDeviceId;
      }
    },
    ctx,
  );
};
