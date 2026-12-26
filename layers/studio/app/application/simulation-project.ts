/**
 * A Studio project for a simulation pack: recorded cameras and microphones that Bridge plays as
 * devices (`--simulate-studio`). Built with the same commands the editor uses, so the result is a
 * normal document. `pnpm simulation:project <pack>` writes it to a `.moonbase` file.
 */
import { z } from 'zod';

import { createEmptyEditorState } from '../models/editor.domain';
import { createDefaultOutputProfile, outputFrame } from '../models/output-profile.domain';
import type { Project } from '../models/project.domain';
import { createDefaultTextElementSettings } from '../models/scene-elements/text-element.domain';
import { measureDynamicTextFrame } from '../playback/measure-text-frame';
import { addLayer } from './commands/layer-commands';
import { addAudioChannel } from './commands/mixer-commands';
import { updateProject } from './commands/project-commands';
import { createScene } from './commands/scene-commands';
import { createProject } from './commands/session-commands';
import { addSource } from './commands/source-commands';
import {
  addStudioCamera,
  addStudioMicrophone,
  addStudioPerson,
  setDirectorPlugin,
  setSceneDirectorEnabled,
  updateStudioRoom,
} from './commands/studio-commands';
import type { CommandContext } from './context';
import type { StudioResult } from './errors';
import { createEmptyStudioSession, type StudioSession, validateProject } from './session';

/** `sim:` and the file path as `symulacja.json` writes it: the device id Bridge lists. */
export const simulatedDeviceId = (file: string): string => `sim:${file}`;

export const SIMULATION_DIRECTOR = 'moonbase.podcast';

/** Every timestamp of the document, so the same pack gives the same file. */
const FIXED_TIME = '2026-12-26T00:00:00.000Z';
const BREAK_SCENE = 'Przerwa';
const ROOM = { width: 6, depth: 4 };

export const simulationPackSchema = z.object({
  schema: z.literal(1),
  source: z.object({ meeting: z.string().optional(), startSecondsInSource: z.number().optional() }).optional(),
  durationSeconds: z.number().positive(),
  fps: z.number().int().positive(),
  people: z.array(z.object({ id: z.number().int(), label: z.string().min(1) })).min(1),
  cameras: z
    .array(
      z.object({
        file: z.string().min(1),
        shot: z.enum(['close', 'medium', 'wide']),
        people: z.array(z.number().int()),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      }),
    )
    .min(1),
  microphones: z.array(z.object({ file: z.string().min(1), person: z.number().int().nullable() })),
});

export type SimulationPack = z.infer<typeof simulationPackSchema>;

/** FNV-1a, 32 bits. Not for security: it only spreads the seed over the id. */
const hash = (text: string): string => {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193) >>> 0;
  }
  return value.toString(16).padStart(8, '0');
};

/**
 * Ids in the shape of a UUID, from the pack and a counter. "Stable" means: the same recording with
 * the same files (meeting, start, length, people, camera and microphone files) gives the same ids in
 * the same order, so the file is the same byte for byte. Another cut of the same meeting differs.
 */
const stableContext = (pack: SimulationPack): CommandContext => {
  const seed = JSON.stringify([
    pack.source?.meeting ?? '',
    pack.source?.startSecondsInSource ?? 0,
    pack.durationSeconds,
    pack.people.map((person) => person.id),
    pack.cameras.map((camera) => camera.file),
    pack.microphones.map((microphone) => microphone.file),
  ]);
  let count = 0;
  return {
    generateId: () => {
      count += 1;
      const hex = [0, 1, 2, 3].map((part) => hash(`${part}:${count}:${seed}`)).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
    },
    now: () => FIXED_TIME,
  };
};

type Point = { x: number; z: number };

const round = (value: number): number => Math.round(value * 100) / 100;

/** People sit in turn on the two long sides of a table in the middle of the room, facing each other. */
const seatOf = (index: number, count: number): Point & { rotationDeg: number } => {
  const far = index % 2 === 1;
  const perSide = Math.ceil(count / 2);
  const column = Math.floor(index / 2);
  return {
    x: round(perSide === 1 ? 3 : 2.3 + (column * 1.4) / (perSide - 1)),
    z: far ? 2.6 : 1.4,
    rotationDeg: far ? 270 : 90,
  };
};

const headingTo = (from: Point, to: Point): number =>
  Math.round(((Math.atan2(to.z - from.z, to.x - from.x) * 180) / Math.PI + 360) % 360);

/**
 * A camera stands across the table from the people it shows. One that shows both sides stands at
 * the end of the table.
 */
const cameraPlace = (seats: Point[]): { position: Point; rotationDeg: number } => {
  const centre = seats.length
    ? {
        x: seats.reduce((sum, seat) => sum + seat.x, 0) / seats.length,
        z: seats.reduce((sum, seat) => sum + seat.z, 0) / seats.length,
      }
    : { x: ROOM.width / 2, z: ROOM.depth / 2 };
  const near = seats.every((seat) => seat.z < ROOM.depth / 2);
  const far = seats.every((seat) => seat.z > ROOM.depth / 2);
  const position =
    seats.length && (near || far) ? { x: round(centre.x), z: near ? 3.7 : 0.3 } : { x: 0.3, z: ROOM.depth / 2 };
  return { position, rotationDeg: headingTo(position, centre) };
};

const FOV = { close: 40, medium: 55, wide: 80 } as const;
const CAMERA_NAME = { close: 'Zbliżenie', medium: 'Plan średni', wide: 'Ogólna' } as const;

/** The project of a pack, validated with the document schema. Throws with the reason when it cannot be built. */
export const buildSimulationProject = (input: { pack: unknown; name: string }): Project => {
  const pack = simulationPackSchema.parse(input.pack);
  const ctx = stableContext(pack);

  let session: StudioSession = {
    ...createEmptyStudioSession(),
    editor: createEmptyEditorState(),
    isInitialized: true,
  };
  const apply = (result: StudioResult<StudioSession>) => {
    if (!result.ok) {
      throw new Error(`Cannot build the simulation project: ${JSON.stringify(result.error)}`);
    }
    session = result.value;
  };
  const project = () => session.project!;
  const lastId = <T extends { id: string }>(list: T[]) => list.at(-1)!.id;

  apply(createProject(session, { name: input.name, type: 'podcast' }, ctx));
  apply(
    updateProject(
      session,
      { description: `Symulacja nagrania, ${Math.round(pack.durationSeconds)} s. Bridge z --simulate-studio.` },
      ctx,
    ),
  );
  apply(updateStudioRoom(session, ROOM, ctx));

  const people = new Map<number, { id: string; label: string; seat: Point }>();
  pack.people.forEach((person, index) => {
    const { rotationDeg, ...position } = seatOf(index, pack.people.length);
    apply(addStudioPerson(session, { name: person.label, position, rotationDeg }, ctx));
    people.set(person.id, { id: lastId(project().studio!.people), label: person.label, seat: position });
  });
  const personOf = (id: number) => {
    const person = people.get(id);
    if (!person) {
      throw new Error(`symulacja.json names an unknown person: ${id}`);
    }
    return person;
  };

  const shotCount = new Map<string, number>();
  const scenes: { name: string; sourceId: string }[] = [];
  for (const camera of pack.cameras) {
    const number = (shotCount.get(camera.shot) ?? 0) + 1;
    shotCount.set(camera.shot, number);
    const name = `${CAMERA_NAME[camera.shot]} ${number}`;
    apply(
      addSource(
        session,
        {
          type: 'camera',
          name,
          deviceId: simulatedDeviceId(camera.file),
          settings: { width: camera.width, height: camera.height, frameRate: pack.fps },
        },
        ctx,
      ),
    );
    const sourceId = lastId(project().sources);
    const shown = camera.people.map(personOf);
    const place = cameraPlace(shown.map((person) => person.seat));
    apply(
      addStudioCamera(
        session,
        {
          name,
          sourceId,
          position: place.position,
          height: camera.shot === 'wide' ? 1.6 : 1.3,
          rotationDeg: place.rotationDeg,
          fovDeg: FOV[camera.shot],
          shot: camera.shot,
          priority: 3,
          // Manual: the pack says who is in the picture, the plan is only a sketch of the room.
          target: { mode: 'manual', personIds: shown.map((person) => person.id) },
        },
        ctx,
      ),
    );
    scenes.push({ name: camera.shot === 'close' && shown.length === 1 ? shown[0]!.label : name, sourceId });
  }

  pack.microphones.forEach((microphone, index) => {
    const name = `Mikrofon ${index + 1}`;
    apply(addSource(session, { type: 'audio', name, deviceId: simulatedDeviceId(microphone.file) }, ctx));
    // Global: the voice stays on Program whichever camera the director picks.
    apply(addAudioChannel(session, { name, sourceIds: [lastId(project().sources)], global: true }, ctx));
    const channelId = lastId(project().audioMixer.channels);
    const person = microphone.person === null ? null : personOf(microphone.person);
    const position = person
      ? { x: person.seat.x, z: person.seat.z < ROOM.depth / 2 ? 1.75 : 2.25 }
      : { x: ROOM.width / 2, z: ROOM.depth / 2 };
    apply(addStudioMicrophone(session, { name, channelId, personId: person?.id ?? null, position }, ctx));
  });

  // Camera layers keep the full frame: their fit mode is `contain`, so a 4:3 picture is centred.
  for (const { name, sourceId } of scenes) {
    apply(createScene(session, name, ctx));
    const sceneId = lastId(project().scenes);
    apply(addLayer(session, sceneId, sourceId, undefined, ctx));
    apply(setSceneDirectorEnabled(session, sceneId, true, ctx));
  }

  apply(addSource(session, { type: 'text', name: BREAK_SCENE, content: BREAK_SCENE }, ctx));
  const textSourceId = lastId(project().sources);
  apply(createScene(session, BREAK_SCENE, ctx));
  const frame = outputFrame(project());
  const text = measureDynamicTextFrame(createDefaultTextElementSettings(BREAK_SCENE));
  apply(
    addLayer(
      session,
      lastId(project().scenes),
      textSourceId,
      {
        transform: {
          x: Math.round((frame.width - text.width) / 2),
          y: Math.round((frame.height - text.height) / 2),
          // Without a canvas the width is a guess and Bridge's font may be wider: leave room, or the word is cut.
          width: Math.ceil(text.width * 1.5),
        },
      },
      ctx,
    ),
  );

  apply(setDirectorPlugin(session, SIMULATION_DIRECTOR, ctx));

  const built = project();
  // The two places of a new project that do not take the command context.
  const validated = validateProject({
    ...built,
    settings: { ...built.settings, outputProfile: createDefaultOutputProfile(ctx.generateId()) },
    metadata: { ...built.metadata, createdAt: FIXED_TIME, updatedAt: FIXED_TIME },
  });
  if (!validated.ok) {
    throw new Error(`The simulation project is not valid: ${JSON.stringify(validated.error)}`);
  }
  return validated.value;
};
