import { LIMITS } from '@moonbase/commander-protocol';

import type { Project } from '../../../studio/app/models/project.domain';
import type { CommanderControl, CommanderModule } from '../models/commander-device.domain';
import {
  type CommanderAction,
  type CommanderActionKind,
  type CommanderGesture,
  type CommanderKeyFace,
  type CommanderMapping,
  type CommanderProfile,
  sameControl,
} from '../models/commander-profile.domain';
import { ACTIONS, targetMissing } from './commander-actions';

/** Changes of a profile. Each gives a new profile, the old one stays as it was. */

export type MappingPlace = Pick<CommanderMapping, 'control' | 'page' | 'gesture'>;

const HOLD_MS = 1000;

const samePlace = (left: MappingPlace, right: MappingPlace) =>
  left.gesture === right.gesture && left.page === right.page && sameControl(left.control, right.control);

export const gesturesOf = (kind: CommanderControl['kind']): readonly CommanderGesture[] =>
  kind === 'fader' ? ['move'] : kind === 'encoder' ? ['turn', 'press'] : ['press', 'hold'];

/** An action with a value needs a control that has one. */
export const actionFits = (kind: CommanderActionKind, gesture: CommanderGesture): boolean =>
  (ACTIONS[kind].input === 'value') === (gesture === 'turn' || gesture === 'move');

export const findMapping = (profile: CommanderProfile, place: MappingPlace): CommanderMapping | null =>
  profile.mappings.find((mapping) => samePlace(mapping, place)) ?? null;

export const newAction = (kind: CommanderActionKind, targetId = ''): CommanderAction => ({
  kind,
  targetId,
  number: ACTIONS[kind].target === 'number' ? 1 : 0,
  parameter: '',
});

/** Puts `changes` on the control. A control that had nothing gets a new mapping. */
export const withMapping = (
  profile: CommanderProfile,
  place: MappingPlace,
  changes: Partial<CommanderMapping> & Pick<CommanderMapping, 'action'>,
): CommanderProfile => {
  const { control, page, gesture } = place;
  const before = findMapping(profile, place) ?? {
    label: '',
    color: 0,
    holdMs: gesture === 'hold' ? HOLD_MS : 0,
    range: null,
  };
  const next: CommanderMapping = { ...before, ...changes, control, page, gesture };
  const others = profile.mappings.filter((mapping) => !samePlace(mapping, place));
  return { ...profile, mappings: [...others, next] };
};

export const withoutMapping = (profile: CommanderProfile, place: MappingPlace): CommanderProfile => ({
  ...profile,
  mappings: profile.mappings.filter((mapping) => !samePlace(mapping, place)),
});

const sameFace = (
  left: Pick<CommanderKeyFace, 'control' | 'page'>,
  right: Pick<CommanderKeyFace, 'control' | 'page'>,
) => left.page === right.page && sameControl(left.control, right.control);

export const findFace = (profile: CommanderProfile, control: CommanderControl, page: number): CommanderKeyFace | null =>
  profile.faces.find((face) => sameFace(face, { control, page })) ?? null;

/** `null` gives the key back its plain face with the label of the action. */
export const withFace = (
  profile: CommanderProfile,
  place: Pick<CommanderKeyFace, 'control' | 'page'>,
  face: CommanderKeyFace | null,
): CommanderProfile => ({
  ...profile,
  faces: [...profile.faces.filter((item) => !sameFace(item, place)), ...(face ? [face] : [])],
});

/** The pictures a profile shows, each once. */
export const pictureIds = (profile: CommanderProfile): string[] => [
  ...new Set(profile.faces.flatMap(({ fileOff, fileOn }) => [fileOff, fileOn]).filter(Boolean)),
];

export const newFace = (
  place: Pick<CommanderKeyFace, 'control' | 'page'>,
  changes: Pick<CommanderKeyFace, 'kind'> & Partial<CommanderKeyFace>,
): CommanderKeyFace => ({
  label: '',
  fileOff: '',
  fileOn: '',
  playback: 'loop',
  sourceId: '',
  refreshMs: 0,
  color: 0,
  ...changes,
  control: place.control,
  page: place.page,
});

/** A page that goes away takes its mappings and faces with it. */
export const withKeyPages = (profile: CommanderProfile, keyPages: number): CommanderProfile => ({
  ...profile,
  keyPages,
  mappings: profile.mappings.filter(({ page }) => page < keyPages),
  faces: profile.faces.filter(({ page }) => page < keyPages),
});

/** Mappings whose scene, channel or sound is gone from the open project. */
export const missingMappings = (profile: CommanderProfile, project: Project | null): CommanderMapping[] =>
  profile.mappings.filter(({ action }) => action.targetId !== '' && targetMissing(action, project));

/** Key screens whose camera is gone from the open project. */
export const missingCameras = (profile: CommanderProfile, project: Project | null): CommanderKeyFace[] =>
  profile.faces.filter(
    ({ kind, sourceId }) => kind === 'camera' && targetMissing(newAction('camera-to-program', sourceId), project),
  );

/** Gives every mapping of a gone target a new one, and with a camera also the keys that show it. */
export const withTarget = (profile: CommanderProfile, from: CommanderAction, targetId: string): CommanderProfile => {
  const { target } = ACTIONS[from.kind];
  return {
    ...profile,
    mappings: profile.mappings.map((mapping) =>
      mapping.action.targetId === from.targetId && ACTIONS[mapping.action.kind].target === target
        ? { ...mapping, action: { ...mapping.action, targetId } }
        : mapping,
    ),
    faces: profile.faces.map((face) =>
      target === 'camera' && face.kind === 'camera' && face.sourceId === from.targetId
        ? { ...face, sourceId: targetId }
        : face,
    ),
  };
};

/** A key that shows the camera it switches to goes on showing the one it switches to now. */
export const withFollowingFace = (before: CommanderProfile, after: CommanderProfile, place: MappingPlace) => {
  const cameraOf = (profile: CommanderProfile) => {
    const action = findMapping(profile, place)?.action;
    return action?.kind === 'camera-to-program' ? action.targetId : null;
  };
  const [from, to] = [cameraOf(before), cameraOf(after)];
  const face = findFace(after, place.control, place.page);
  return from && to && from !== to && face?.kind === 'camera' && face.sourceId === from
    ? withFace(after, place, { ...face, sourceId: to })
    : after;
};

/**
 * What the strips do when nobody has set them: each channel strip takes the next channel of the mixer,
 * the master strip the sum and the overlay bus. Only free controls get something.
 */
export const suggestedStrips = (
  profile: CommanderProfile,
  modules: readonly CommanderModule[],
  project: Project,
): CommanderProfile => {
  let next = profile;
  const put = (
    { uid: moduleUid }: CommanderModule,
    kind: CommanderControl['kind'],
    index: number,
    gesture: CommanderGesture,
    action: CommanderAction,
  ) => {
    const place = { control: { moduleUid, kind, index }, page: 0, gesture };
    if (!findMapping(next, place) && next.mappings.length < LIMITS.mappings) {
      next = withMapping(next, place, { action });
    }
  };
  const inOrder = (type: CommanderModule['type']) =>
    modules.filter((module) => module.type === type).sort((left, right) => left.position - right.position);

  for (const master of inOrder('strip-master')) {
    put(master, 'fader', 0, 'move', newAction('master-volume'));
    put(master, 'encoder', 0, 'turn', newAction('overlay-volume'));
    put(master, 'encoder', 0, 'press', newAction('overlay-mute'));
    put(master, 'encoder', 1, 'press', newAction('master-mute'));
  }
  const used = new Set(
    next.mappings.filter(({ action }) => action.kind === 'channel-volume').map(({ action }) => action.targetId),
  );
  const free = project.audioMixer.channels.filter(({ id }) => !used.has(id));
  for (const strip of inOrder('strip-channel')) {
    const fader = findMapping(next, {
      control: { moduleUid: strip.uid, kind: 'fader', index: 0 },
      page: 0,
      gesture: 'move',
    });
    const channelId = fader ? null : free.shift()?.id;
    if (channelId) {
      put(strip, 'fader', 0, 'move', newAction('channel-volume', channelId));
      put(strip, 'encoder', 0, 'turn', newAction('channel-trim', channelId));
      put(strip, 'encoder', 0, 'press', newAction('channel-mute', channelId));
      put(strip, 'encoder', 1, 'turn', newAction('channel-pan', channelId));
      put(strip, 'encoder', 1, 'press', newAction('channel-solo', channelId));
    }
  }
  return next;
};

/** An empty profile for the first free place of the device. `null` when there is none. */
export const newProfile = (taken: readonly { id: number }[], name: string): CommanderProfile | null => {
  const id = Array.from({ length: LIMITS.profiles }, (_, index) => index + 1).find(
    (candidate) => !taken.some((item) => item.id === candidate),
  );
  return id === undefined
    ? null
    : { id, name, revision: 0, color: 0, keyPages: 1, mappings: [], faces: [], layout: 'factory', widgets: [] };
};
