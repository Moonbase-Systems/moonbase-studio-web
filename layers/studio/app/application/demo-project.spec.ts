import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { outputFrame } from '../models/output-profile.domain';
import { buildDemoProject, DEMO_FILES, type DemoProjectTexts } from './demo-project';
import { validateProject } from './session';

const texts: DemoProjectTexts = {
  name: 'Sesja demo',
  scenes: { talk: 'Rozmowa', presentation: 'Prezentacja', guest: 'Gość', pause: 'Przerwa' },
  tracks: { microphone: 'Mikrofon', music: 'Muzyka', guest: 'Gość' },
  jingle: 'Dżingiel',
  effect: 'Barwa głosu',
  slide: { title: 'Prezentacja', points: 'Sceny\nDźwięk' },
  backSoon: 'Zaraz wracamy',
};
const build = (kind: 'demo' | 'tour', hasFader = true) => {
  let count = 0;
  const generateId = () => `00000000-0000-4000-8000-${String((count += 1)).padStart(12, '0')}`;
  return buildDemoProject({ kind, texts, hasFader, ctx: { generateId, now: () => '2026-12-30T00:00:00.000Z' } });
};

describe('demo project', () => {
  it('has four scenes, three tracks with a sound of their own, an effect and a jingle', () => {
    const { project, parts, assets } = build('demo');
    expect(validateProject(project).ok).toBe(true);
    expect(parts.scenes.map(({ name }) => name)).toEqual(['Rozmowa', 'Prezentacja', 'Gość', 'Przerwa']);
    expect(project.audioMixer.channels.map(({ name }) => name)).toEqual(['Mikrofon', 'Muzyka', 'Gość']);
    expect(parts.channels.map(({ id }) => id)).toEqual(project.audioMixer.channels.map(({ id }) => id));
    expect(project.audioMixer.channels[0]!.effects[0]!.id).toBe(parts.effectId);
    expect(project.audioMixer.overlay.sounds[0]!.id).toBe(parts.soundId);
    expect(project.assets.map(({ id }) => id)).toEqual(assets.map(({ id }) => id));
    expect(assets.map(({ file }) => file)).toEqual(['microphone', 'music', 'guest', 'jingle']);
  });

  it('takes nothing from the user and has nowhere to stream', () => {
    const { project } = build('demo');
    expect(new Set(project.sources.map(({ type }) => type))).toEqual(new Set(['video', 'text']));
    expect(project.settings.output.destination).toBeUndefined();
  });

  it('keeps every layer inside the frame', () => {
    const { project } = build('demo');
    const frame = outputFrame(project);
    for (const { transform, name } of project.scenes.flatMap(({ elements }) => elements)) {
      expect([name, transform.x >= 0, transform.y >= 0]).toEqual([name, true, true]);
      expect([name, transform.x + transform.width <= frame.width]).toEqual([name, true]);
      expect([name, transform.y + transform.height <= frame.height]).toEqual([name, true]);
    }
  });

  it('gives the tutorial two scenes, and a track only with a fader', () => {
    expect(build('tour').parts).toMatchObject({
      scenes: [{ name: 'Rozmowa' }, { name: 'Prezentacja' }],
      channels: [{ name: 'Mikrofon' }],
      effectId: null,
      soundId: null,
    });
    expect(build('tour', false).parts.channels).toEqual([]);
  });

  it('has its files in the public folder', () => {
    for (const { path } of Object.values(DEMO_FILES)) {
      expect(existsSync(resolve(import.meta.dirname, `../../public${path}`))).toBe(true);
    }
  });
});
