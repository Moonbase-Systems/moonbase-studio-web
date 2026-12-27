/** Saved effect sets of the project, stored and checked as audio presets are. */
import {
  applyPreset,
  type ElementEffectPreset,
  presetFromEffects,
  SYSTEM_ELEMENT_EFFECT_PRESETS,
} from '../../models/effects/effect-preset.domain';
import type { ElementId, SceneId } from '../../models/ids.domain';
import type { Project } from '../../models/project.domain';
import type { SceneElement } from '../../models/scene-element.domain';
import { portErr } from '../../ports/result';
import { elementEffectPresetSchema } from '../../schemas/effects/element-effects.schema';
import { assertInitialized, withClonedProject } from '../command-utils';
import type { CommandContext } from '../context';
import type { StudioResult } from '../errors';
import type { StudioSession } from '../session';
import { updateLayer } from './layer-commands';

const openProject = (session: StudioSession): StudioResult<Project> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  return session.project ? { ok: true, value: session.project } : portErr({ kind: 'no-project' });
};

const findElement = (project: Project, sceneId: SceneId, elementId: ElementId): StudioResult<SceneElement> => {
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene) {
    return portErr({ kind: 'scene-not-found', sceneId });
  }
  const element = scene.elements.find((item) => item.id === elementId);
  return element ? { ok: true, value: element } : portErr({ kind: 'layer-not-found', sceneId, layerId: elementId });
};

export const saveElementEffectPreset = (
  session: StudioSession,
  sceneId: SceneId,
  elementId: ElementId,
  name: string,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const project = openProject(session);
  if (!project.ok) {
    return project;
  }
  const element = findElement(project.value, sceneId, elementId);
  if (!element.ok) {
    return element;
  }
  const preset = presetFromEffects(element.value.effects, name);
  if (preset.effects.length === 0) {
    return portErr({ kind: 'invalid-argument', message: 'The layer has no effect a preset can keep' });
  }
  const parsed = elementEffectPresetSchema.safeParse({ ...preset, id: ctx.generateId() });
  if (!parsed.success) {
    return portErr({ kind: 'invalid-argument', message: 'Invalid preset name or effect settings' });
  }
  const stored: ElementEffectPreset = parsed.data;
  return withClonedProject(
    session,
    (next) => {
      next.effectPresets = [...(next.effectPresets ?? []), stored];
    },
    ctx,
  );
};

export const removeElementEffectPreset = (
  session: StudioSession,
  presetId: string,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const project = openProject(session);
  if (!project.ok) {
    return project;
  }
  if (presetId.startsWith('system:')) {
    return portErr({ kind: 'invalid-argument', message: 'System presets stay in the application' });
  }
  if (!project.value.effectPresets?.some((preset) => preset.id === presetId)) {
    return portErr({ kind: 'preset-not-found', presetId });
  }
  return withClonedProject(
    session,
    (next) => {
      next.effectPresets = next.effectPresets?.filter((preset) => preset.id !== presetId);
    },
    ctx,
  );
};

/** A built-in preset or one of the project, onto a layer. A locked layer refuses, as any change. */
export const applyElementEffectPreset = (
  session: StudioSession,
  sceneId: SceneId,
  elementId: ElementId,
  presetId: string,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const project = openProject(session);
  if (!project.ok) {
    return project;
  }
  const element = findElement(project.value, sceneId, elementId);
  if (!element.ok) {
    return element;
  }
  const preset =
    SYSTEM_ELEMENT_EFFECT_PRESETS.find((item) => item.id === presetId) ??
    project.value.effectPresets?.find((item) => item.id === presetId);
  if (!preset) {
    return portErr({ kind: 'preset-not-found', presetId });
  }
  const effects = applyPreset(element.value.type, element.value.effects, preset, ctx.generateId);
  return updateLayer(session, sceneId, elementId, { effects }, ctx);
};
