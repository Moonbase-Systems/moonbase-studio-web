import { describe, expect, it } from 'vitest';

import { createEmptyHistory } from '../../models/history.domain';
import type { Project } from '../../models/project.domain';
import { bridgeFixtures } from '../../serialization/bridge-fixtures';
import { createEmptyStudioSession } from '../session';
import { createStudioService } from '../studio.service';
import type { AutoSetupChanges } from './project-commands';

const SECRET = 'live_secret_key_123';

const changes720: AutoSetupChanges = {
  width: 1280,
  height: 720,
  frameRate: 60,
  captureFrameRate: 60,
  video: { bitrateKbps: 4500, encoder: 'auto', keyframeIntervalSec: 2 },
  audioBitrateKbps: 128,
};

const open = () => {
  let session = createEmptyStudioSession();
  const service = createStudioService({
    state: {
      get: () => session,
      set: (next) => {
        session = next;
      },
    },
  });
  service.initialize();
  const file = bridgeFixtures()['groups.json']!;
  const project: Project = { ...structuredClone(file.project), history: createEmptyHistory() };
  project.settings.output = {
    destination: { service: 'twitch', url: 'rtmp://live.twitch.tv/app', streamKey: SECRET },
    video: { bitrateKbps: 6000, encoder: 'auto', keyframeIntervalSec: 2 },
  };
  project.scenes[0]!.elements.forEach((element) => {
    element.effects = [
      { id: `blur-${element.id}`, name: 'Blur', enabled: true, type: 'blur', parameters: { radius: 6 } },
    ];
  });
  service.openProject(project);
  return { service, get: () => session.project! };
};

describe('applyAutoSetup', () => {
  it('sets profile, capture rate, stream video, audio and scales the scenes', () => {
    const { service, get } = open();
    const before = structuredClone(get());
    expect(service.applyAutoSetup(changes720).ok).toBe(true);
    const after = get();
    expect(after.settings.outputProfile).toMatchObject({
      id: before.settings.outputProfile.id,
      width: 1280,
      height: 720,
      frameRate: 60,
    });
    expect(after.settings.capture.frameRate).toBe(60);
    expect(after.settings.output.video).toEqual(changes720.video);
    expect(after.settings.output.audio).toEqual({ bitrateKbps: 128 });
    const group = after.scenes[0]!.groups[0]!;
    expect(group.transform.scaleX).toBeCloseTo(before.scenes[0]!.groups[0]!.transform.scaleX * (2 / 3), 10);
    for (const element of after.scenes[0]!.elements) {
      const effect = element.effects[0]!;
      expect(effect.type === 'blur' && effect.parameters.radius).toBeCloseTo(4, 10);
    }
  });

  it('names the profile after a matching preset, else after its size', () => {
    const { service, get } = open();
    service.applyAutoSetup(changes720);
    expect(get().settings.outputProfile.name).toBe('1280×720');
    service.applyAutoSetup({ ...changes720, width: 1920, height: 1080 });
    expect(get().settings.outputProfile).toMatchObject({ name: 'YouTube 1080p', originPresetId: 'youtube-1080p' });
  });

  it('keeps the capture rate when the target is not 60', () => {
    const { service, get } = open();
    service.applyAutoSetup(changes720);
    service.applyAutoSetup({ ...changes720, frameRate: 30, captureFrameRate: null });
    expect(get().settings.capture.frameRate).toBe(60);
  });

  it('sets capture 60 for a 60 fps target that started at 30', () => {
    const { service, get } = open();
    expect(get().settings.capture.frameRate).toBe(30);
    service.applyAutoSetup({ ...changes720, width: 1920, height: 1080 });
    expect(get().settings.capture.frameRate).toBe(60);
  });

  it('undoes the whole change in one step and redoes it', () => {
    const { service, get } = open();
    const before = structuredClone(get());
    const past = before.history.past.length;
    service.applyAutoSetup(changes720);
    expect(get().history.past).toHaveLength(past + 1);
    const applied = structuredClone(get());
    service.undo();
    const { history: _a, metadata: _b, ...restored } = get();
    const { history: _c, metadata: _d, ...original } = before;
    expect(restored).toEqual(original);
    service.redo();
    const { history: _e, metadata: _f, ...again } = get();
    const { history: _g, metadata: _h, ...first } = applied;
    expect(again).toEqual(first);
  });

  it('goes 1080 to 720 and back to the same numbers', () => {
    const { service, get } = open();
    const start = JSON.stringify(get().scenes);
    service.applyAutoSetup(changes720);
    service.applyAutoSetup({ ...changes720, width: 1920, height: 1080 });
    const numbers = (value: unknown): number[] =>
      JSON.stringify(value)
        .match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi)!
        .map(Number);
    const x = numbers(JSON.parse(start));
    const y = numbers(JSON.parse(JSON.stringify(get().scenes)));
    expect(y).toHaveLength(x.length);
    x.forEach((value, index) => expect(Math.abs(y[index]! - value)).toBeLessThan(1e-6));
  });

  it('never touches the destination or the key', () => {
    const { service, get } = open();
    const destination = structuredClone(get().settings.output.destination);
    service.applyAutoSetup(changes720);
    expect(get().settings.output.destination).toEqual(destination);
    expect(JSON.stringify(get().settings.output.destination)).toContain(SECRET);
  });

  it('returns the same session for the same values and adds no history entry', () => {
    const { service, get } = open();
    service.applyAutoSetup(changes720);
    const past = get().history.past.length;
    const result = service.applyAutoSetup(changes720);
    expect(result.ok).toBe(true);
    expect(get().history.past).toHaveLength(past);
  });

  it('changes nothing when a value is invalid', () => {
    const { service, get } = open();
    const before = JSON.stringify(get());
    for (const bad of [
      { ...changes720, width: 0 },
      { ...changes720, frameRate: Number.NaN },
      { ...changes720, video: { ...changes720.video, bitrateKbps: 5 } },
      { ...changes720, audioBitrateKbps: 1 },
      { ...changes720, captureFrameRate: 45 as unknown as 60 },
    ]) {
      expect(service.applyAutoSetup(bad).ok).toBe(false);
    }
    expect(JSON.stringify(get())).toBe(before);
  });
});
