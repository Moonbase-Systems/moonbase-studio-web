/**
 * The project Studio opens for the demo session and for the tutorial of the Commander. Its pictures and sounds are
 * files of Studio, so it asks for no camera and no microphone. It has no stream destination and is never saved.
 */
import { createEmptyEditorState } from '../models/editor.domain';
import type { AssetId, ChannelId, EffectId, OverlaySoundId, SceneId, SourceId } from '../models/ids.domain';
import { outputFrame } from '../models/output-profile.domain';
import type { Project } from '../models/project.domain';
import type { Transform2D } from '../models/scene-elements/scene-element-base.domain';
import { createDefaultTextElementSettings } from '../models/scene-elements/text-element.domain';
import { measureDynamicTextFrame } from '../playback/measure-text-frame';
import { addAsset } from './commands/asset-commands';
import { addAudioEffect } from './commands/audio-effect-commands';
import { addLayer, updateLayer } from './commands/layer-commands';
import { updateAudioChannel } from './commands/mixer-commands';
import { addOverlaySound } from './commands/overlay-sound-commands';
import { createScene, setSceneBackground } from './commands/scene-commands';
import { createProject, setActiveScene } from './commands/session-commands';
import { addSource } from './commands/source-commands';
import { turnOnVisualSound } from './commands/visual-sound-commands';
import type { CommandContext } from './context';
import type { StudioResult } from './errors';
import { createEmptyStudioSession, type StudioSession } from './session';

export type DemoProjectKind = 'demo' | 'tour';

export const DEMO_FILMS = ['microphone', 'music', 'guest'] as const;
export type DemoFilm = (typeof DEMO_FILMS)[number];
export type DemoFile = DemoFilm | 'jingle';

export const DEMO_FILES: Record<DemoFile, { path: string; mimeType: string }> = {
  microphone: { path: '/demo/microphone.webm', mimeType: 'video/webm' },
  music: { path: '/demo/music.webm', mimeType: 'video/webm' },
  guest: { path: '/demo/guest.webm', mimeType: 'video/webm' },
  jingle: { path: '/demo/jingle.mp3', mimeType: 'audio/mpeg' },
};

/** Texts in the language of Studio. */
export type DemoProjectTexts = {
  name: string;
  scenes: { talk: string; presentation: string; guest: string; pause: string };
  tracks: Record<DemoFilm, string>;
  jingle: string;
  effect: string;
  slide: { title: string; points: string };
  backSoon: string;
};

/** What a profile of the Commander points at, in the order of its controls. */
export type DemoProjectParts = {
  scenes: { id: SceneId; name: string }[];
  channels: { id: ChannelId; name: string }[];
  effectId: EffectId | null;
  soundId: OverlaySoundId | null;
};

export type DemoProject = {
  project: Project;
  parts: DemoProjectParts;
  /** Which asset holds which file. */
  assets: { id: AssetId; file: DemoFile }[];
};

const SURFACE = '#121212';
const ACCENT = '#22FF86';

type Box = Pick<Transform2D, 'x' | 'y' | 'width' | 'height'>;

/** `kind: 'tour'` has only what its steps use: two scenes, and one track when a module has a fader. */
export function buildDemoProject(input: {
  kind: DemoProjectKind;
  texts: DemoProjectTexts;
  hasFader: boolean;
  ctx: CommandContext;
}): DemoProject {
  const { kind, texts, hasFader, ctx } = input;
  const whole = kind === 'demo';
  let session: StudioSession = {
    ...createEmptyStudioSession(),
    editor: createEmptyEditorState(),
    isInitialized: true,
  };
  const apply = (result: StudioResult<StudioSession>) => {
    if (!result.ok) {
      throw new Error(`Cannot build the demo project: ${JSON.stringify(result.error)}`);
    }
    session = result.value;
  };
  const project = () => session.project!;
  const lastId = (list: { id: string }[]) => list.at(-1)!.id;

  apply(createProject(session, { name: texts.name, type: 'podcast' }, ctx));
  const frame = outputFrame(project());
  /** From shares of the frame to its pixels. */
  const box = (x: number, y: number, width: number, height = width): Box => ({
    x: Math.round(x * frame.width),
    y: Math.round(y * frame.height),
    width: Math.round(width * frame.width),
    height: Math.round(height * frame.height),
  });

  const assets: DemoProject['assets'] = [];
  const addFile = (file: DemoFile, name: string): AssetId => {
    const { path, mimeType } = DEMO_FILES[file];
    apply(
      addAsset(
        session,
        {
          name,
          type: file === 'jingle' ? 'audio' : 'video',
          location: { kind: 'storageKey', key: path.slice(1) },
          availability: 'available',
          metadata: { mimeType },
        },
        ctx,
      ),
    );
    const id = lastId(project().assets);
    assets.push({ id, file });
    return id;
  };

  const films = {} as Record<DemoFilm, SourceId>;
  for (const film of DEMO_FILMS) {
    const name = texts.tracks[film];
    const assetId = addFile(film, name);
    apply(addSource(session, { type: 'video', name, assetId, loop: true }, ctx));
    films[film] = lastId(project().sources);
  }

  const addScene = (name: string): SceneId => {
    apply(createScene(session, name, ctx));
    const id = lastId(project().scenes);
    apply(setSceneBackground(session, id, { kind: 'color', color: SURFACE }, ctx));
    return id;
  };
  const putFilm = (sceneId: SceneId, film: DemoFilm, place: Box) =>
    apply(addLayer(session, sceneId, films[film], { name: texts.tracks[film], transform: place }, ctx));
  /** `centred`: around the point, else from it. */
  const putText = (
    sceneId: SceneId,
    content: string,
    at: { x: number; y: number; size: number; color?: string; centred?: boolean },
  ) => {
    const settings = {
      ...createDefaultTextElementSettings(content),
      fontFamily: 'Inter',
      fontSize: Math.round(at.size * frame.height),
      color: at.color ?? '#ffffff',
      textAlign: at.centred ? ('center' as const) : ('left' as const),
    };
    const measured = measureDynamicTextFrame(settings);
    // Without a canvas the width is a guess, and the font of Bridge may be wider: leave room, or a word is cut.
    const width = Math.ceil(measured.width * 1.2);
    apply(addSource(session, { type: 'text', name: content.split('\n')[0]!, content }, ctx));
    apply(addLayer(session, sceneId, lastId(project().sources), undefined, ctx));
    const layerId = lastId(project().scenes.find(({ id }) => id === sceneId)!.elements);
    const x = Math.round(at.x * frame.width - (at.centred ? width / 2 : 0));
    const transform = { x, y: Math.round(at.y * frame.height), width, height: Math.ceil(measured.height) };
    apply(updateLayer(session, sceneId, layerId, { settings, transform }, ctx));
  };
  const caption = (sceneId: SceneId, film: DemoFilm, x: number, y: number) =>
    putText(sceneId, texts.tracks[film], { x, y, size: 0.04 });

  const talk = addScene(texts.scenes.talk);
  putFilm(talk, 'microphone', box(0.04, 0.2, 0.45));
  putFilm(talk, 'guest', box(0.51, 0.2, 0.45));
  putFilm(talk, 'music', box(0.42, 0.78, 0.16));
  caption(talk, 'microphone', 0.04, 0.67);
  caption(talk, 'guest', 0.51, 0.67);

  const presentation = addScene(texts.scenes.presentation);
  putText(presentation, texts.slide.title, { x: 0.06, y: 0.14, size: 0.1, color: ACCENT });
  putText(presentation, texts.slide.points, { x: 0.06, y: 0.34, size: 0.055 });
  putFilm(presentation, 'microphone', box(0.68, 0.66, 0.28));
  putFilm(presentation, 'music', box(0.06, 0.78, 0.16));

  if (whole) {
    const guest = addScene(texts.scenes.guest);
    putFilm(guest, 'guest', box(0, 0, 1));
    putFilm(guest, 'music', box(0.8, 0.78, 0.16));
    caption(guest, 'guest', 0.06, 0.84);

    const pause = addScene(texts.scenes.pause);
    putFilm(pause, 'music', box(0.25, 0.1, 0.5));
    putText(pause, texts.backSoon, { x: 0.5, y: 0.7, size: 0.11, centred: true });
  }

  const tracks = whole ? DEMO_FILMS : hasFader ? (['microphone'] as const) : [];
  const channels = tracks.map((film) => {
    apply(turnOnVisualSound(session, films[film], ctx));
    const id = lastId(project().audioMixer.channels);
    apply(
      updateAudioChannel(session, id, { name: texts.tracks[film], ...(film === 'music' ? { faderDb: -12 } : {}) }, ctx),
    );
    return { id, name: texts.tracks[film] };
  });

  let effectId: EffectId | null = null;
  let soundId: OverlaySoundId | null = null;
  if (whole) {
    apply(addAudioEffect(session, { scope: 'channel', channelId: channels[0]!.id }, 'eq-band', ctx, texts.effect));
    effectId = lastId(project().audioMixer.channels[0]!.effects);
    const assetId = addFile('jingle', texts.jingle);
    apply(addOverlaySound(session, { name: texts.jingle, assetId }, ctx));
    soundId = lastId(project().audioMixer.overlay.sounds);
  }

  const scenes = project().scenes.map(({ id, name }) => ({ id, name }));
  apply(setActiveScene(session, scenes[0]!.id));
  return { project: project(), parts: { scenes, channels, effectId, soundId }, assets };
}
