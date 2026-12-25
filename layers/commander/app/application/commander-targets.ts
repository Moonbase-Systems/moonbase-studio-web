import type { AudioEffect } from '../../../studio/app/models/audio-effect.domain';
import type { Project } from '../../../studio/app/models/project.domain';
import type { CommanderAction, CommanderActionKind } from '../models/commander-profile.domain';
import { ACTIONS, findEffect } from './commander-actions';
import { effectParameters } from './commander-values';

export type TargetChoice = { id: string; name: string };

const named = ({ id, name }: { id: string; name: string }): TargetChoice => ({ id, name });

/** Everything in the project that an action of this kind can point at, in the order of the project. */
export const targetChoices = (kind: CommanderActionKind, project: Project | null): TargetChoice[] => {
  if (!project) {
    return [];
  }
  const { channels, master, overlay } = project.audioMixer;
  switch (ACTIONS[kind].target) {
    case 'scene':
      return project.scenes.map(named);
    case 'camera':
      return project.sources.filter(({ type }) => type === 'camera').map(named);
    case 'film':
      return project.sources.filter(({ type }) => type === 'video').map(named);
    case 'channel':
      return channels.map(named);
    case 'sound':
      return overlay.sounds.map(named);
    case 'effect':
    case 'parameter': {
      const within = (place: string, effects: readonly AudioEffect[]) =>
        effects.map(({ id, name }) => ({ id, name: place ? `${place} · ${name}` : name }));
      return [
        ...channels.flatMap(({ name, effects }) => within(name, effects)),
        ...within('', master.effects),
        ...within('', overlay.effects),
      ];
    }
    case 'layer':
      return project.scenes.flatMap((scene) =>
        scene.elements.map(({ id, name }) => ({ id, name: `${scene.name} · ${name}` })),
      );
    default:
      return [];
  }
};

/** Parameters of the effect this action points at. */
export const parameterChoices = (action: CommanderAction, project: Project | null): string[] => {
  const effect = project && findEffect(project, action.targetId);
  return effect ? effectParameters(effect.type) : [];
};

export const targetName = (action: CommanderAction, project: Project | null): string | null =>
  targetChoices(action.kind, project).find(({ id }) => id === action.targetId)?.name ?? null;
