import { describe, expect, it } from 'vitest';

import { parseProjectFile, serializeExportedProjectFile } from '../serialization/project-file';
import { buildSimulationProject } from './simulation-project';

const pack = {
  schema: 1,
  source: { meeting: 'test', startSecondsInSource: 0 },
  durationSeconds: 10,
  fps: 25,
  people: [
    { id: 1, label: 'Osoba 1' },
    { id: 2, label: 'Osoba 2' },
  ],
  cameras: [
    { file: 'kamery/a.mp4', shot: 'close', people: [1], width: 768, height: 576 },
    { file: 'kamery/b.mp4', shot: 'close', people: [2], width: 768, height: 576 },
    { file: 'kamery/w.mp4', shot: 'wide', people: [1, 2], width: 768, height: 576 },
  ],
  microphones: [
    { file: 'mikrofony/1.wav', person: 1 },
    { file: 'mikrofony/2.wav', person: 2 },
  ],
};
const build = (input: unknown = pack) => buildSimulationProject({ pack: input, name: 'Symulacja test' });

describe('buildSimulationProject', () => {
  it('gives a document that passes the schema', () => {
    const parsed = parseProjectFile(serializeExportedProjectFile(build()));
    expect(parsed.ok).toBe(true);
  });

  it('binds sources to the device ids of the simulated studio', () => {
    const project = build();
    expect(project.sources.flatMap((source) => ('deviceId' in source ? [source.deviceId] : []))).toEqual([
      'sim:kamery/a.mp4',
      'sim:kamery/b.mp4',
      'sim:kamery/w.mp4',
      'sim:mikrofony/1.wav',
      'sim:mikrofony/2.wav',
    ]);
    expect(project.sources[0]).toMatchObject({ settings: { width: 768, height: 576, frameRate: 25 } });
    expect(project.audioMixer.channels.map((channel) => [channel.name, channel.global, channel.muted])).toEqual([
      ['Mikrofon 1', true, false],
      ['Mikrofon 2', true, false],
    ]);
  });

  it('gives the director every camera scene and not the break', () => {
    const project = build();
    expect(project.scenes.map((scene) => [scene.name, scene.settings.director?.enabled ?? false])).toEqual([
      ['Osoba 1', true],
      ['Osoba 2', true],
      ['Ogólna 1', true],
      ['Przerwa', false],
    ]);
    expect(project.settings.director).toEqual({ plugin: 'moonbase.podcast', values: {} });
  });

  it('describes the studio of the pack', () => {
    const studio = build().studio!;
    const [first, second] = studio.people;
    expect(studio.cameras.map((camera) => [camera.shot, camera.priority, camera.target.personIds])).toEqual([
      ['close', 3, [first!.id]],
      ['close', 3, [second!.id]],
      ['wide', 3, [first!.id, second!.id]],
    ]);
    expect(studio.microphones.map((microphone) => microphone.personId)).toEqual([first!.id, second!.id]);
  });

  it('keeps the ids between runs and changes them with the recording', () => {
    expect(serializeExportedProjectFile(build())).toBe(serializeExportedProjectFile(build()));
    expect(build({ ...pack, durationSeconds: 20 }).id).not.toBe(build().id);
  });

  it('refuses a pack that names an unknown person', () => {
    expect(() => build({ ...pack, microphones: [{ file: 'mikrofony/1.wav', person: 9 }] })).toThrow('unknown person');
  });
});
