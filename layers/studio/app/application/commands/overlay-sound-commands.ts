import type { AssetId, OverlaySoundId } from '../../models/ids.domain';
import type { OverlayBus, OverlayRestartPolicy, OverlaySound } from '../../models/overlay-sound.domain';
import { createOverlaySound } from '../../models/overlay-sound.domain';
import type { Project } from '../../models/project.domain';
import { portErr } from '../../ports/result';
import { overlayBusChangesSchema, overlaySoundDraftSchema } from '../../schemas/overlay-sound.schema';
import { assertInitialized, withClonedProject } from '../command-utils';
import type { CommandContext } from '../context';
import type { StudioResult } from '../errors';
import type { StudioSession } from '../session';

export type OverlayBusChanges = Partial<
  Pick<OverlayBus, 'faderDb' | 'muted' | 'solo' | 'monitoring' | 'maxInstances' | 'sceneChangePolicy'>
>;

export type OverlaySoundDraft = {
  name: string;
  assetId: AssetId;
  volumeDb?: number;
  muted?: boolean;
  enabled?: boolean;
  loop?: boolean;
  startTimeSec?: number;
  endTimeSec?: number;
  playbackRate?: number;
  maxInstances?: number;
  cooldownMs?: number;
  restartPolicy?: OverlayRestartPolicy;
};

export type OverlaySoundChanges = Partial<Omit<OverlaySoundDraft, 'endTimeSec'>> & {
  endTimeSec?: number | null;
};

const ready = (session: StudioSession): StudioResult<Project> => {
  const initialized = assertInitialized(session);
  if (!initialized.ok) {
    return initialized;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  return { ok: true, value: session.project };
};

const audioAssetError = (project: Project, assetId: AssetId): StudioResult<never> | null => {
  const asset = project.assets.find((item) => item.id === assetId);
  if (!asset || asset.type !== 'audio') {
    return portErr({
      kind: 'invalid-argument',
      message: asset ? `Asset ${assetId} is not audio` : `Unknown asset ${assetId}`,
    });
  }
  return null;
};

const parseDraft = (draft: OverlaySoundDraft): StudioResult<OverlaySoundDraft> => {
  const parsed = overlaySoundDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return portErr({
      kind: 'invalid-argument',
      message: parsed.error.issues[0]?.message ?? 'Invalid overlay sound',
    });
  }
  return { ok: true, value: parsed.data };
};

export const updateOverlayBus = (
  session: StudioSession,
  changes: OverlayBusChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const project = ready(session);
  if (!project.ok) {
    return project;
  }
  const parsed = overlayBusChangesSchema.safeParse(changes);
  if (!parsed.success) {
    return portErr({
      kind: 'invalid-argument',
      message: parsed.error.issues[0]?.message ?? 'Invalid overlay bus',
    });
  }
  return withClonedProject(
    session,
    (next) => {
      next.audioMixer.overlay = { ...next.audioMixer.overlay, ...parsed.data };
    },
    ctx,
  );
};

export const addOverlaySound = (
  session: StudioSession,
  draft: OverlaySoundDraft,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const project = ready(session);
  if (!project.ok) {
    return project;
  }
  const parsed = parseDraft(draft);
  if (!parsed.ok) {
    return parsed;
  }
  const assetError = audioAssetError(project.value, parsed.value.assetId);
  if (assetError) {
    return assetError;
  }
  const sound = createOverlaySound({ ...parsed.value, id: ctx.generateId() });
  return withClonedProject(
    session,
    (next) => {
      next.audioMixer.overlay.sounds.push(sound);
    },
    ctx,
  );
};

export const updateOverlaySound = (
  session: StudioSession,
  soundId: OverlaySoundId,
  changes: OverlaySoundChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const project = ready(session);
  if (!project.ok) {
    return project;
  }
  const current = project.value.audioMixer.overlay.sounds.find((sound) => sound.id === soundId);
  if (!current) {
    return portErr({ kind: 'overlay-sound-not-found', soundId });
  }
  const nextSound: OverlaySound = {
    ...current,
    ...changes,
    endTimeSec: changes.endTimeSec === null ? undefined : (changes.endTimeSec ?? current.endTimeSec),
  };
  const parsed = parseDraft(nextSound);
  if (!parsed.ok) {
    return parsed;
  }
  const assetError = audioAssetError(project.value, parsed.value.assetId);
  if (assetError) {
    return assetError;
  }
  return withClonedProject(
    session,
    (next) => {
      const sound = next.audioMixer.overlay.sounds.find((item) => item.id === soundId);
      if (sound) {
        Object.assign(sound, createOverlaySound({ ...parsed.value, id: soundId }));
      }
    },
    ctx,
  );
};

export const removeOverlaySound = (
  session: StudioSession,
  soundId: OverlaySoundId,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const project = ready(session);
  if (!project.ok) {
    return project;
  }
  if (!project.value.audioMixer.overlay.sounds.some((sound) => sound.id === soundId)) {
    return portErr({ kind: 'overlay-sound-not-found', soundId });
  }
  return withClonedProject(
    session,
    (next) => {
      next.audioMixer.overlay.sounds = next.audioMixer.overlay.sounds.filter((sound) => sound.id !== soundId);
    },
    ctx,
  );
};
