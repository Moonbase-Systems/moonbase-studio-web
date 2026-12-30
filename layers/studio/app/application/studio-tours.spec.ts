import { describe, expect, it } from 'vitest';

import { createBridgeProjectSyncState, type SyncRefusal } from './bridge-project-sync';
import {
  bridgeHasProject,
  bridgeProjectReason,
  hasTransform,
  isLivePicture,
  studioTourConditions,
  type StudioTourView,
  tourBroadcast,
  tourElement,
  tourLevels,
} from './studio-tours';

const quiet = { session: 'ready', bridgeRecording: null, localRecording: 'idle' } as const;

describe('what the tours ask about Studio', () => {
  it('counts a stream from its start until Bridge has stopped it', () => {
    expect(tourBroadcast(quiet)).toEqual({ streaming: false, recording: false });
    expect(tourBroadcast({ ...quiet, session: null })).toEqual({ streaming: false, recording: false });
    expect(tourBroadcast({ ...quiet, session: 'running' }).streaming).toBe(true);
    expect(tourBroadcast({ ...quiet, session: 'stopping' }).streaming).toBe(true);
  });

  it('counts a recording of Bridge and one of the browser', () => {
    expect(tourBroadcast({ ...quiet, bridgeRecording: { state: 'recording' } }).recording).toBe(true);
    expect(tourBroadcast({ ...quiet, bridgeRecording: { state: 'idle' } }).recording).toBe(false);
    expect(tourBroadcast({ ...quiet, localRecording: 'paused' }).recording).toBe(true);
    expect(tourBroadcast({ ...quiet, localRecording: 'completed' }).recording).toBe(false);
  });

  it('knows when Bridge has the project, also while an edit is on its way', () => {
    const loaded = {
      ...createBridgeProjectSyncState(),
      connected: true,
      local: 5,
      localProjectId: 'p1',
      bridge: 5,
      bridgeProject: { id: 'p1', name: 'Show' },
      bridgeSession: 'ready' as const,
    };
    expect(bridgeHasProject(loaded)).toBe(true);
    expect(bridgeHasProject({ ...loaded, local: 6, inFlight: { kind: 'update', revision: 6 } })).toBe(true);
    expect(bridgeHasProject({ ...loaded, bridgeProject: { id: 'p2', name: null } })).toBe(false);
    expect(bridgeHasProject({ ...loaded, bridgeSession: 'initializing' })).toBe(false);
    expect(bridgeHasProject({ ...loaded, refused: { kind: 'too_large', bytes: 1 } })).toBe(false);
    expect(bridgeHasProject(createBridgeProjectSyncState())).toBe(false);
  });

  it.each<[string, SyncRefusal | null, string]>([
    ['nothing', null, 'tour.requires.bridgeProject'],
    ['the format', { kind: 'unsupported_format', formatVersion: 6, supported: [4, 5] }, 'tour.requires.bridgeTooOld'],
    ['the content', { kind: 'invalid_project', revision: 5, message: 'bad' }, 'tour.requires.bridgeRefused'],
    ['the size', { kind: 'too_large', bytes: 1 }, 'tour.requires.bridgeRefused'],
  ])('says why Bridge has no project when it refused %s', (_, refused, key) => {
    expect(bridgeProjectReason({ ...createBridgeProjectSyncState(), connected: true, refused })).toBe(key);
  });

  describe('what a step waits for', () => {
    const channel = (id: string, more: object = {}) => ({
      id,
      global: true,
      faderDb: 0,
      sourceIds: [],
      effects: [],
      ...more,
    });
    const view = (more: Partial<StudioTourView> & { channels?: object[] } = {}): StudioTourView => {
      const { channels = [], ...rest } = more;
      return {
        project: {
          scenes: [
            { id: 'a', elements: [{ id: 'text', type: 'text' }] },
            { id: 'b', elements: [] },
            {
              id: 'c',
              elements: [
                { id: 'low', type: 'camera' },
                { id: 'top', type: 'screen' },
                { id: 'sound', type: 'audioVisual', channelId: 'layer' },
              ],
            },
          ],
          sources: [],
          audioMixer: { channels },
        } as unknown as StudioTourView['project'],
        activeSceneId: 'a',
        selectedElementIds: [],
        selectedGlobalChannelId: null,
        ...rest,
      };
    };
    const quiet = { streaming: false, recording: false, streamEnded: false };
    const conditions = (
      of: StudioTourView,
      more: {
        programSceneId?: string;
        settledLevels?: string;
        rehearsal?: typeof quiet;
        workspaceView?: 'controller';
      } = {},
    ) =>
      Object.entries(
        studioTourConditions({
          ...of,
          programSceneId: null,
          settledLevels: tourLevels(of),
          rehearsal: quiet,
          workspaceView: 'editor',
          ...more,
        }),
      )
        .filter(([, met]) => met)
        .map(([name]) => name);

    it('knows when the view "Controller" is open', () => {
      expect(conditions(view({ project: null }), { workspaceView: 'controller' })).toEqual(['controller-open']);
    });

    it('finds nothing done without a project', () => {
      expect(conditions(view({ project: null }))).toEqual([]);
    });

    it('sees the rehearsal of the stream and of the recording', () => {
      const of = view({ project: null });
      expect(conditions(of, { rehearsal: { ...quiet, streaming: true } })).toEqual(['output-rehearsal-live']);
      expect(conditions(of, { rehearsal: { ...quiet, recording: true } })).toEqual(['output-rehearsal-recording']);
      expect(conditions(of, { rehearsal: { ...quiet, streamEnded: true } })).toEqual(['output-rehearsal-stream-ended']);
    });

    it('sees scenes, an element and a live picture in the edited scene, and that scene on Program', () => {
      const scenes = ['scene-added', 'second-scene-added'];
      expect(conditions(view(), { programSceneId: 'b' })).toEqual([...scenes, 'element-added']);
      expect(conditions(view({ activeSceneId: 'b' }), { programSceneId: 'b' })).toEqual([
        ...scenes,
        'scene-on-program',
      ]);
      expect(conditions(view({ activeSceneId: 'c' }))).toEqual([...scenes, 'element-added', 'live-picture-added']);
    });

    it('sees a global channel, and its level once the level stands still', () => {
      expect(conditions(view({ channels: [channel('layer', { global: false })] }))).not.toContain('channel-added');
      expect(conditions(view({ channels: [channel('mic')] }))).toContain('channel-added');
      expect(conditions(view({ channels: [channel('mic')] }))).not.toContain('level-set');
      const turned = view({ channels: [channel('mic', { faderDb: -6 })] });
      expect(conditions(turned)).toContain('level-set');
      expect(conditions(turned, { settledLevels: 'mic:-5' })).not.toContain('level-set');
    });

    it('sees the channel Properties shows, global or of a sound element, and its effects', () => {
      const channels = [channel('mic', { effects: [{ id: 'gate' }] }), channel('layer', { global: false })];
      expect(conditions(view({ channels }))).not.toContain('channel-selected');
      const mic = conditions(view({ channels, selectedGlobalChannelId: 'mic' }));
      expect(mic).toContain('channel-selected');
      expect(mic).toContain('effect-added');
      const layer = conditions(view({ channels, activeSceneId: 'c', selectedElementIds: ['sound'] }));
      expect(layer).toContain('channel-selected');
      expect(layer).not.toContain('effect-added');
    });

    it('picks the element to show: the selected one, the top one of the scene, one of another scene', () => {
      expect(tourElement(view({ activeSceneId: 'c', selectedElementIds: ['low'] }), isLivePicture)?.elementId).toBe(
        'low',
      );
      expect(tourElement(view({ activeSceneId: 'c', selectedElementIds: ['sound'] }), hasTransform)?.elementId).toBe(
        'top',
      );
      expect(tourElement(view(), isLivePicture)).toEqual({ sceneId: 'c', elementId: 'top' });
      expect(tourElement(view({ activeSceneId: 'b' }), hasTransform)).toEqual({ sceneId: 'a', elementId: 'text' });
      expect(tourElement(view({ project: null }), hasTransform)).toBeNull();
    });
  });
});
