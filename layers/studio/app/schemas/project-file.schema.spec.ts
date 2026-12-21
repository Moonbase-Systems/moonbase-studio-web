import { describe, expect, it } from 'vitest';

import { createDefaultAudioChannel } from '../models/audio.domain';
import type { ProjectFile } from '../models/project.domain';
import { parseProjectFile } from '../serialization/project-file';
import { createProjectFileWithSources, createValidProjectFile } from '../test-utils/project-fixtures';
import { projectFileSchema } from './project-file.schema';

describe('projectFileSchema', () => {
  it('accepts a valid empty project file', () => {
    const result = projectFileSchema.safeParse(createValidProjectFile());
    expect(result.success).toBe(true);
  });

  it('rejects an invalid project file missing required fields', () => {
    const result = projectFileSchema.safeParse({
      formatVersion: 2,
      project: { id: 'x' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown sourceId on scene elements', () => {
    const file = createProjectFileWithSources();
    const element = file.project.scenes[0]!.elements[0]!;
    expect(element.type).not.toBe('overlay');
    if (element.type === 'overlay' || element.type === 'audioVisual') {
      throw new Error('expected source-backed element');
    }
    element.sourceId = 'missing-source';

    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('unknownSource'))).toBe(true);
    }
  });

  it('rejects unknown assetId on image sources', () => {
    const file = createProjectFileWithSources();
    const imageSource = file.project.sources.find((s) => s.type === 'image');
    expect(imageSource).toBeDefined();
    if (imageSource?.type === 'image') {
      imageSource.assetId = 'missing-asset';
    }

    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('unknownAsset'))).toBe(true);
    }
  });

  it('rejects unknown defaultTransitionId', () => {
    const file = createValidProjectFile();
    file.project.scenes[0]!.settings.defaultTransitionId = 'missing-transition';

    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('unknownTransition'))).toBe(true);
    }
  });

  it('validates typed source configs', () => {
    const file = createValidProjectFile();
    file.project.sources = [
      {
        id: 'camera-1',
        name: 'Webcam',
        type: 'camera',
        deviceId: 'dev-1',
      },
      {
        id: 'screen-1',
        name: 'Display',
        type: 'screen',
        displayId: 'display-1',
      },
      {
        id: 'browser-1',
        name: 'Browser',
        type: 'browser',
        url: 'https://example.com',
        width: 1280,
        height: 720,
        refreshSettings: {
          intervalMs: null,
          refreshOnActivate: true,
          bypassCache: false,
        },
      },
      {
        id: 'audio-1',
        name: 'Mic',
        type: 'audio',
        deviceId: 'mic-1',
      },
    ];

    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(true);
    if (!result.success) {
      return;
    }
    const browser = result.data.project.sources.find((item) => item.type === 'browser');
    expect(browser?.type === 'browser' && browser.audio).toBe(false);
  });

  it('keeps browser page audio when the file sets it', () => {
    const file = createValidProjectFile();
    file.project.sources = [
      {
        id: 'browser-1',
        name: 'Browser',
        type: 'browser',
        url: 'https://example.com',
        width: 1280,
        height: 720,
        audio: true,
        refreshSettings: {
          intervalMs: null,
          refreshOnActivate: true,
          bypassCache: false,
        },
      },
    ];

    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(true);
    if (!result.success) {
      return;
    }
    const browser = result.data.project.sources[0];
    expect(browser?.type === 'browser' && browser.audio).toBe(true);
  });

  it('rejects invalid browser source url', () => {
    const file = createValidProjectFile();
    file.project.sources = [
      {
        id: 'browser-1',
        name: 'Browser',
        type: 'browser',
        url: 'not-a-url',
        width: 1280,
        height: 720,
        refreshSettings: {
          intervalMs: null,
          refreshOnActivate: false,
          bypassCache: false,
        },
      },
    ];

    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(false);
  });

  it('accepts typed element effects and crop on element', () => {
    const file = createProjectFileWithSources();
    const element = file.project.scenes[0]!.elements[0]!;
    element.crop = { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 };
    element.effects = [
      {
        id: 'fx-chroma',
        name: 'Chroma key',
        type: 'chroma-key',
        enabled: true,
        parameters: { keyColor: '#00ff00', similarity: 0.4, smoothness: 0.1, spill: 0.05 },
      },
      {
        id: 'fx-color',
        name: 'Color',
        type: 'color-correction',
        enabled: false,
        parameters: { brightness: 0.1, contrast: 0, saturation: 0.2, hue: 15, gamma: 1, temperature: 0 },
      },
      {
        id: 'fx-blur',
        name: 'Blur',
        type: 'blur',
        enabled: true,
        parameters: { radius: 4 },
      },
    ];

    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(true);
  });

  it('rejects unsupported effect types and invalid crop', () => {
    const file = createProjectFileWithSources();
    file.project.scenes[0]!.elements[0]!.effects = [
      {
        id: 'fx-bad',
        name: 'Bad',
        type: 'glow',
        enabled: true,
        parameters: {},
      } as never,
    ];

    const unsupported = projectFileSchema.safeParse(file);
    expect(unsupported.success).toBe(false);

    file.project.scenes[0]!.elements[0]!.effects = [];
    file.project.scenes[0]!.elements[0]!.crop = { top: 2, right: 0, bottom: 0, left: 0 };

    const invalidParams = projectFileSchema.safeParse(file);
    expect(invalidParams.success).toBe(false);
  });

  it('accepts dissolve transition and rejects unknown transition type', () => {
    const file = createValidProjectFile();
    file.project.transitions = [
      {
        id: 'tr-1',
        type: 'dissolve',
        durationMs: 500,
        easing: 'linear',
        settings: { softEdge: 0.2 },
      },
    ];

    expect(projectFileSchema.safeParse(file).success).toBe(true);

    file.project.transitions = [
      {
        id: 'tr-2',
        type: 'wipe',
        durationMs: 500,
        easing: 'linear',
        settings: {},
      } as never,
    ];

    expect(projectFileSchema.safeParse(file).success).toBe(false);
  });

  it('treats a channel without a global flag as a scene channel', () => {
    const raw = structuredClone(createValidProjectFile()) as {
      project: { audioMixer: { channels: Record<string, unknown>[] } };
    };
    raw.project.audioMixer.channels.push({
      id: 'ch-global',
      name: 'Mic',
      sourceIds: [],
      trimDb: 0,
      faderDb: 0,
      pan: 0,
      muted: false,
      solo: false,
      monitoring: 'off',
      syncOffsetMs: 0,
      filters: [],
      effects: [],
    });

    const result = projectFileSchema.safeParse(raw);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.project.audioMixer.channels[0]?.global).toBe(false);
    }
  });

  it('keeps the monitor output and accepts a document without it', () => {
    const file = createValidProjectFile();
    expect(projectFileSchema.safeParse(file).success).toBe(true);
    file.project.settings.audio.monitorDeviceId = '{out}';
    const result = projectFileSchema.safeParse(file);
    expect(result.success && result.data.project.settings.audio.monitorDeviceId).toBe('{out}');
  });
});

describe('virtual studio', () => {
  const withStudio = (): ProjectFile => {
    const file = createProjectFileWithSources();
    const sourceId = file.project.sources[0]!.id;
    file.project.audioMixer.channels.push(createDefaultAudioChannel({ id: 'channel-1', name: 'Host mic' }));
    file.project.studio = {
      room: { width: 6, depth: 4 },
      cameras: [
        {
          id: 'cam-1',
          name: 'Wide',
          sourceId,
          position: { x: 3, z: 0.3 },
          height: 1.5,
          rotationDeg: 90,
          fovDeg: 70,
          shot: 'wide',
          priority: 3,
          target: { mode: 'auto', personIds: ['p-1'] },
        },
      ],
      people: [{ id: 'p-1', name: 'Host', position: { x: 3, z: 2.5 }, rotationDeg: 270 }],
      microphones: [
        { id: 'm-1', name: 'Host mic', channelId: 'channel-1', personId: 'p-1', position: { x: 3, z: 2.2 } },
      ],
    };
    file.project.settings.director = {
      minShotMs: 4000,
      switchMargin: 0.2,
      speakerHoldMs: 500,
      speechThresholdDb: -35,
      analyses: { speaker: { enabled: true, weight: 1.5 } },
    };
    file.project.scenes[0]!.settings.director = { enabled: true };
    return file;
  };

  const fails = (mutate: (file: ProjectFile) => void, fragment?: string) => {
    const file = withStudio();
    mutate(file);
    const result = projectFileSchema.safeParse(file);
    expect(result.success).toBe(false);
    if (!result.success && fragment) {
      expect(result.error.issues.some((issue) => issue.message.includes(fragment))).toBe(true);
    }
    return result;
  };

  it('accepts a valid studio and keeps every field', () => {
    const file = withStudio();
    expect(projectFileSchema.safeParse(file).success).toBe(true);
    const parsed = parseProjectFile(file);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.studio).toEqual(file.project.studio);
      expect(parsed.project.settings.director).toEqual(file.project.settings.director);
      expect(parsed.project.scenes[0]!.settings.director).toEqual({ enabled: true });
    }
  });

  it('rejects values out of range, each on its own path', () => {
    const cases: [string, (file: ProjectFile) => void][] = [
      ['priority', (f) => ((f.project.studio!.cameras[0] as { priority: number }).priority = 6)],
      ['shot', (f) => ((f.project.studio!.cameras[0] as { shot: string }).shot = 'dolly')],
      ['width', (f) => (f.project.studio!.room.width = 0)],
      ['fovDeg', (f) => (f.project.studio!.cameras[0]!.fovDeg = 5)],
      ['weight', (f) => (f.project.settings.director!.analyses.speaker!.weight = -1)],
      ['minShotMs', (f) => (f.project.settings.director!.minShotMs = 100)],
    ];
    for (const [path, mutate] of cases) {
      const result = fails(mutate);
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path.includes(path)),
          path,
        ).toBe(true);
      }
    }
  });

  it('rejects duplicate studio ids', () => {
    fails((f) => f.project.studio!.cameras.push({ ...f.project.studio!.cameras[0]! }), 'duplicateId:studio-camera');
  });

  it('rejects two studio cameras on one source', () => {
    fails(
      (f) => f.project.studio!.cameras.push({ ...f.project.studio!.cameras[0]!, id: 'cam-2' }),
      'duplicateStudioCameraSource',
    );
  });

  it('does not reject references to a source, channel or person that is gone', () => {
    const file = withStudio();
    file.project.studio!.cameras[0]!.sourceId = 'gone';
    file.project.studio!.cameras[0]!.target.personIds = ['nobody'];
    file.project.studio!.microphones[0]!.channelId = 'gone';
    file.project.studio!.microphones[0]!.personId = 'nobody';
    expect(projectFileSchema.safeParse(file).success).toBe(true);
  });

  it('knows only format 5; older files go through the migration', () => {
    const file = withStudio() as unknown as { formatVersion: number };
    file.formatVersion = 4;
    expect(projectFileSchema.safeParse(file).success).toBe(false);
  });
});
