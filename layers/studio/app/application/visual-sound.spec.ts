import { describe, expect, it } from 'vitest';

import { enabledChannelIdsInScene } from '../models/audio.domain';
import { createDefaultAnimationSourceFields } from '../models/source.domain';
import { bridgeFixtures } from '../serialization/bridge-fixtures';
import { parseProjectFile } from '../serialization/project-file';
import { createTestContext } from '../test-utils/studio-session-fixtures';
import { applyAnimationFile, type PickedAnimationFile } from './animation-file';
import { audibleChannels } from './audio-meters';
import { offeredAssets } from './bridge-asset-upload';
import { createEmptyStudioSession } from './session';
import { createStudioService } from './studio.service';
import { bridgeLacksVisualAudio, decideSoundAfterFile, soundRowState } from './visual-sound';

const setup = () => {
  let session = createEmptyStudioSession();
  const ids = Array.from({ length: 80 }, (_, index) => `id-${index}`);
  const service = createStudioService({
    state: {
      get: () => session,
      set: (next) => {
        session = next;
      },
    },
    context: createTestContext(ids),
  });
  service.initialize();
  service.createProject({ name: 'Video sound' });
  service.createScene('One');
  service.createScene('Two');
  const [one, two] = session.project!.scenes.map((scene) => scene.id) as [string, string];
  const project = () => session.project!;
  const store = {
    runTransaction: service.runTransaction,
    addAsset: service.addAsset,
    updateAnimationSource: service.updateAnimationSource,
    renameSource: service.renameSource,
    settleVisualSoundAfterFile: service.settleVisualSoundAfterFile,
    updateLayer: service.updateLayer,
    getProject: () => session.project,
  };
  /** An animation layer without a file, as the "add animation" panel makes it. */
  const addEmptyAnimation = (sceneId: string, name = 'Clip') => {
    service.addSource({ type: 'animation', name, ...createDefaultAnimationSourceFields('gif') });
    const source = project().sources.at(-1)!;
    service.addLayer(sceneId, source.id, { name });
    const layer = project()
      .scenes.find((scene) => scene.id === sceneId)!
      .elements.at(-1)!;
    return { sourceId: source.id, layerId: layer.id };
  };
  const pick = (
    sceneId: string,
    target: { sourceId: string; layerId: string },
    overrides: Partial<PickedAnimationFile> = {},
  ) =>
    applyAnimationFile(
      store,
      { sceneId, ...target },
      {
        name: 'clip.mp4',
        sourceName: 'clip',
        mimeType: 'video/mp4',
        byteSize: 1000,
        width: 640,
        height: 360,
        sha256: 'a'.repeat(64),
        mediaKind: 'video',
        format: 'mp4',
        oldTrack: 'unknown',
        newTrack: 'yes',
        ...overrides,
      },
    );
  return { service, project, one, two, addEmptyAnimation, pick };
};

describe('the sound of a video layer', () => {
  it('offers a picked file to Bridge at once, without a reload of the project', () => {
    const { project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    expect(offeredAssets(project())).toEqual([{ sha256: 'a'.repeat(64), assetId: project().assets.at(-1)?.id }]);
  });

  it('turns on at 0 dB, in the headphones, when a file with sound is first picked', () => {
    const { project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    const [channel] = project().audioMixer.channels;
    expect(channel).toMatchObject({
      sourceIds: [target.sourceId],
      faderDb: 0,
      muted: false,
      monitoring: 'monitor-and-output',
      global: false,
    });
    expect(channel?.name).toBe('Clip');
  });

  it('adds no channel for a file without sound, a GIF, or a pick that fails', () => {
    const { project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target, { newTrack: 'no' });
    expect(project().audioMixer.channels).toEqual([]);
    const gif = addEmptyAnimation(one, 'Gif');
    pick(one, gif, { mediaKind: 'gif', format: 'gif', newTrack: 'yes' });
    expect(project().audioMixer.channels).toEqual([]);
  });

  it('takes source, asset and channel back with one undo, and returns them with redo', () => {
    const { service, project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    expect(project().assets).toHaveLength(1);
    expect(project().audioMixer.channels).toHaveLength(1);
    service.undo();
    expect(project().assets).toHaveLength(0);
    expect(project().audioMixer.channels).toHaveLength(0);
    expect(project().sources.find((source) => source.id === target.sourceId)).toMatchObject({ mediaKind: 'gif' });
    service.redo();
    expect(project().assets).toHaveLength(1);
    expect(project().audioMixer.channels).toHaveLength(1);
  });

  it('keeps the channel when one of two layers is deleted, and removes it with the last', () => {
    const { service, project, one, two, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    service.addLayer(two, target.sourceId, { name: 'Clip again' });
    const second = project().scenes.find((scene) => scene.id === two)!.elements[0]!;
    service.removeLayer(two, second.id);
    expect(project().audioMixer.channels).toHaveLength(1);
    service.removeLayer(one, target.layerId);
    expect(project().audioMixer.channels).toHaveLength(0);
    service.undo();
    expect(project().audioMixer.channels).toHaveLength(1);
    expect(project().audioMixer.channels[0]?.sourceIds).toEqual([target.sourceId]);
  });

  it('removes the channel with a scene whose layer was the last of its source', () => {
    const { service, project, two, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(two);
    pick(two, target);
    service.deleteScene(two);
    expect(project().audioMixer.channels).toHaveLength(0);
  });

  it('lets the source be removed with its channel and no layer', () => {
    const { service, project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    service.removeLayer(one, target.layerId);
    // A layer deleted with its channel leaves the source, which can go as well.
    expect(service.removeSource(target.sourceId).ok).toBe(true);
    // The channel of a source that keeps a layer is never what blocks it.
    const kept = addEmptyAnimation(one, 'Kept');
    pick(one, kept);
    const refused = service.removeSource(kept.sourceId);
    expect(refused.ok).toBe(false);
    if (!refused.ok && refused.error.kind === 'reference-conflict') {
      expect(refused.error.references.every((reference) => reference.kind === 'layer')).toBe(true);
    }
    expect(project().audioMixer.channels).toHaveLength(1);
  });

  it('opening an old project adds no channel', () => {
    const { service, project, one, addEmptyAnimation } = setup();
    const target = addEmptyAnimation(one);
    // An old project: a video source with a file and a layer, and no channel.
    service.updateAnimationSource(target.sourceId, { mediaKind: 'video', format: 'mp4' });
    expect(project().audioMixer.channels).toEqual([]);
    expect(audibleChannels(project(), one)).toEqual([]);
    expect(service.turnOnVisualSound(target.sourceId).ok).toBe(true);
    expect(project().audioMixer.channels).toHaveLength(1);
    expect(project().audioMixer.channels[0]).toMatchObject({ faderDb: 0, monitoring: 'monitor-and-output' });
  });

  it('is heard only while a visible layer of its scene shows the source', () => {
    const { service, project, one, two, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    const channelId = project().audioMixer.channels[0]!.id;
    const sceneOf = (id: string) => project().scenes.find((scene) => scene.id === id);
    const enabled = (id: string) =>
      enabledChannelIdsInScene(sceneOf(id), project().audioMixer.channels, project().sources);
    expect(enabled(one).has(channelId)).toBe(true);
    expect(enabled(two).has(channelId)).toBe(false);
    service.updateLayer(one, target.layerId, { visibility: false });
    expect(enabled(one).has(channelId)).toBe(false);
    expect(audibleChannels(project(), one)).toEqual([]);
    service.updateLayer(one, target.layerId, { visibility: true });
    expect(audibleChannels(project(), one).map((channel) => channel.id)).toEqual([channelId]);
  });

  it('is one channel for two layers of one source, and two for two sources of one file', () => {
    const { service, project, one, two, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    service.addLayer(one, target.sourceId, { name: 'Copy' });
    expect(project().audioMixer.channels).toHaveLength(1);
    const other = addEmptyAnimation(two);
    pick(two, other);
    expect(project().audioMixer.channels).toHaveLength(2);
  });

  it('keeps the channel and its settings when a file with sound replaces one with sound', () => {
    const { service, project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    const channelId = project().audioMixer.channels[0]!.id;
    service.updateAudioChannel(channelId, { faderDb: -9, muted: true });
    pick(one, target, { oldTrack: 'yes', name: 'second.mp4' });
    expect(project().audioMixer.channels).toHaveLength(1);
    expect(project().audioMixer.channels[0]).toMatchObject({ id: channelId, faderDb: -9, muted: true });
  });

  it('removes the channel when the new file has no sound', () => {
    const { project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    pick(one, target, { oldTrack: 'yes', newTrack: 'no' });
    expect(project().audioMixer.channels).toEqual([]);
  });

  it('keeps sound off when it was off for the old file, and turns it on over a file without sound', () => {
    const { service, project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    service.turnOffVisualSound(target.sourceId);
    pick(one, target, { oldTrack: 'yes' });
    expect(project().audioMixer.channels).toEqual([]);
    pick(one, target, { oldTrack: 'no' });
    expect(project().audioMixer.channels).toHaveLength(1);
  });

  it('follows the name of the layer', () => {
    const { service, project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    service.renameLayer(one, target.layerId, 'Intro film');
    expect(project().audioMixer.channels[0]?.name).toBe('Intro film');
  });

  it('refuses to put a video source with another source on a channel', () => {
    const { service, project, one, addEmptyAnimation, pick } = setup();
    const target = addEmptyAnimation(one);
    pick(one, target);
    service.addSource({ type: 'audio', name: 'Mic', deviceId: 'mic-1' });
    const micId = project().sources.at(-1)!.id;
    const channelId = project().audioMixer.channels[0]!.id;
    expect(service.assignAudioSource(channelId, micId).ok).toBe(false);
    service.addAudioChannel({ name: 'Host', sourceIds: [micId] });
    const host = project().audioMixer.channels.at(-1)!;
    const second = addEmptyAnimation(one, 'Second');
    service.updateAnimationSource(second.sourceId, { mediaKind: 'video', format: 'mp4' });
    expect(service.assignAudioSource(host.id, second.sourceId).ok).toBe(false);
    // A GIF cannot join any channel.
    const gif = addEmptyAnimation(one, 'Gif');
    expect(service.addAudioChannel({ name: 'Gif', sourceIds: [gif.sourceId] }).ok).toBe(false);
  });
});

describe('the sound of a web page', () => {
  const withPage = () => {
    const base = setup();
    const { service, project, one } = base;
    service.addSource({
      name: 'Alerts',
      type: 'browser',
      url: 'https://example.com/alerts',
      width: 800,
      height: 600,
      audio: false,
      refreshSettings: { intervalMs: null, refreshOnActivate: false, bypassCache: false },
    });
    const page = project().sources.at(-1)!;
    service.addLayer(one, page.id, { name: 'Alerts' });
    return { ...base, page };
  };

  it('has no channel until the operator turns it on, and then one of its own at 0 dB', () => {
    const { service, project, page } = withPage();
    expect(project().audioMixer.channels).toEqual([]);
    service.turnOnVisualSound(page.id);
    expect(project().audioMixer.channels).toMatchObject([
      { name: 'Alerts', sourceIds: [page.id], faderDb: 0, muted: false, monitoring: 'monitor-and-output' },
    ]);
    service.turnOffVisualSound(page.id);
    expect(project().audioMixer.channels).toEqual([]);
  });

  it('is let through by the scene that shows the page, and goes with its last layer', () => {
    const { service, project, one, page } = withPage();
    service.turnOnVisualSound(page.id);
    const channelId = project().audioMixer.channels[0]!.id;
    const enabled = () => {
      const scene = project().scenes.find((item) => item.id === one);
      return [...enabledChannelIdsInScene(scene, project().audioMixer.channels, project().sources)];
    };
    expect(enabled()).toEqual([channelId]);
    const layer = project()
      .scenes.find((item) => item.id === one)!
      .elements.at(-1)!;
    service.updateLayer(one, layer.id, { visibility: false });
    expect(enabled()).toEqual([]);
    service.removeLayer(one, layer.id);
    expect(project().audioMixer.channels).toEqual([]);
  });
});

describe('a project saved before the sound of video layers', () => {
  it('opens silent: the file is read and no channel appears', () => {
    const file = bridgeFixtures()['video-sound.json']!;
    expect(file.project.audioMixer.channels).toHaveLength(1);
    const old = { ...file, project: { ...file.project, audioMixer: { ...file.project.audioMixer, channels: [] } } };
    const parsed = parseProjectFile(JSON.stringify(old));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.audioMixer.channels).toEqual([]);
      expect(parsed.project.sources.some((source) => source.type === 'animation')).toBe(true);
    }
  });
});

describe('decideSoundAfterFile', () => {
  it.each([
    [{ hadChannel: false, hadFile: false, oldTrack: 'unknown', newTrack: 'yes' }, 'on'],
    [{ hadChannel: false, hadFile: false, oldTrack: 'unknown', newTrack: 'unknown' }, 'on'],
    [{ hadChannel: false, hadFile: false, oldTrack: 'unknown', newTrack: 'no' }, 'off'],
    [{ hadChannel: true, hadFile: true, oldTrack: 'yes', newTrack: 'yes' }, 'keep'],
    [{ hadChannel: true, hadFile: true, oldTrack: 'yes', newTrack: 'no' }, 'off'],
    [{ hadChannel: false, hadFile: true, oldTrack: 'yes', newTrack: 'yes' }, 'keep'],
    [{ hadChannel: false, hadFile: true, oldTrack: 'unknown', newTrack: 'yes' }, 'keep'],
    [{ hadChannel: false, hadFile: true, oldTrack: 'no', newTrack: 'yes' }, 'on'],
  ] as const)('%j gives %s', (input, expected) => {
    expect(decideSoundAfterFile(input)).toBe(expected);
  });
});

describe('the Sound row of a layer', () => {
  const base = { isVideo: true, hasFile: true, hasChannel: false, track: 'yes' } as const;

  it('shows the state for each case', () => {
    expect(soundRowState({ ...base, isVideo: false })).toBe('hidden');
    expect(soundRowState({ ...base, hasFile: false })).toBe('hidden');
    expect(soundRowState({ ...base, hasChannel: true })).toBe('on');
    expect(soundRowState(base)).toBe('off');
    expect(soundRowState({ ...base, track: 'unknown' })).toBe('off');
    expect(soundRowState({ ...base, track: 'no' })).toBe('none');
  });

  it('says so only for a connected Bridge without the feature', () => {
    expect(bridgeLacksVisualAudio({ online: true, playsVisualAudio: false })).toBe(true);
    expect(bridgeLacksVisualAudio({ online: true, playsVisualAudio: true })).toBe(false);
    expect(bridgeLacksVisualAudio({ online: false, playsVisualAudio: false })).toBe(false);
  });
});
