import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { AUDIO_TOUR } from '../tours/audio.tour';
import { BASICS_TOUR } from '../tours/basics.tour';
import { SCENES_TOUR } from '../tours/scenes.tour';
import { STUDIO_TOUR_CONDITIONS, STUDIO_TOUR_PREPARATIONS, STUDIO_TOUR_REQUIREMENTS } from './studio-tours';

const root = resolve(__dirname, '../../../..');

const filesOf = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? filesOf(path) : [path];
  });

const textsOf = (language: string): Map<string, string> => {
  const walk = (value: unknown, prefix: string): [string, string][] =>
    value !== null && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, child]) => walk(child, prefix ? `${prefix}.${key}` : key))
      : [[prefix, String(value)]];
  return new Map(walk(JSON.parse(readFileSync(join(root, 'i18n/locales', language, 'tour.json'), 'utf8')), ''));
};

/** Every `data-tour` value written in the components of Studio and of the tours, also in a bound one. */
const anchors = new Set(
  ['layers/studio/app/components', 'layers/tour/app/components']
    .flatMap((dir) => filesOf(join(root, dir)))
    .filter((file) => file.endsWith('.vue'))
    .flatMap((file) => readFileSync(file, 'utf8').match(/:?data-tour="[^"]+"/g) ?? [])
    .map((attribute) => /'([a-z-]+)'/.exec(attribute)?.[1] ?? /"([a-z-]+)"/.exec(attribute)?.[1]),
);

/** Anchors of the tours Basics, Scenes and sources, Audio mix, and of the steps the Commander shows. */
const PLACED = [
  'add-element-panel',
  'channel-effects',
  'channel-settings',
  'element-row',
  'global-sound-add',
  'global-sound-choices',
  'global-sounds',
  'help-menu',
  'mixer',
  'mixer-channel',
  'monitor-layout',
  'preview',
  'project-menu',
  'properties-panel',
  'properties-tabs',
  'scene-add',
  'scene-add-element',
  'scene-menu',
  'scene-row',
  'scene-to-program',
  'scenes-panel',
  'transport',
  'view-switch',
];

const TOURS = [BASICS_TOUR, SCENES_TOUR, AUDIO_TOUR];

describe('tours', () => {
  it('has the same texts in Polish and English', () => {
    expect([...textsOf('pl').keys()].sort()).toEqual([...textsOf('en').keys()].sort());
  });

  it('counts the steps as agreed, without the scene only an empty project needs', () => {
    const counts = TOURS.map(({ id, steps }) => [id, steps.filter((step) => !step.omitIfDone).length]);
    expect(counts).toEqual([
      ['basics', 11],
      ['scenes', 10],
      ['audio', 9],
    ]);
  });

  it.each(TOURS)('has the texts of $id', ({ id, steps }) => {
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
    for (const language of ['pl', 'en']) {
      const texts = textsOf(language);
      expect(texts.has(`tour.names.${id}`)).toBe(true);
      for (const step of steps) {
        expect(texts.get(step.titleKey), `${language} ${step.titleKey}`).toBeTruthy();
        expect(texts.get(step.bodyKey), `${language} ${step.bodyKey}`).toBeTruthy();
      }
    }
  });

  it('uses every text of a step', () => {
    const used = new Set(TOURS.flatMap(({ steps }) => steps.flatMap((step) => [step.titleKey, step.bodyKey])));
    const written = [...textsOf('pl').keys()].filter((key) => TOURS.some(({ id }) => key.startsWith(`tour.${id}.`)));
    expect([...used].sort()).toEqual(written.sort());
  });

  it.each(TOURS)('asks in $id only for what the studio layer registers', ({ steps }) => {
    for (const step of steps) {
      if (step.prepare) {
        expect(STUDIO_TOUR_PREPARATIONS).toContain(step.prepare);
      }
      if (step.waitFor) {
        expect(STUDIO_TOUR_CONDITIONS).toContain(step.waitFor);
      }
      for (const name of step.requires ?? []) {
        expect(STUDIO_TOUR_REQUIREMENTS).toContain(name);
      }
    }
  });

  it('has a component for every preparation', () => {
    const registered = filesOf(join(root, 'layers/studio/app'))
      .filter((file) => /\.(?:ts|vue)$/.test(file) && !file.endsWith('.spec.ts'))
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\buseTourPreparation\('([a-z-]+)'/g)])
      .map((match) => match[1]);
    expect(registered.sort()).toEqual([...STUDIO_TOUR_PREPARATIONS].sort());
  });

  it('finds its anchors in the components', () => {
    expect([...anchors].sort()).toEqual(PLACED);
    const missing = TOURS.flatMap(({ steps }) => steps.flatMap((step) => [step.anchor, step.fallbackAnchor])).filter(
      (anchor) => anchor !== undefined && !anchors.has(anchor),
    );
    expect(missing).toEqual([]);
  });

  it('keeps the layer free of the layers above it', () => {
    const above = /from\s+['"][^'"]*(?:layers\/|\.\.\/)(?:studio|commander)\//;
    const offenders = filesOf(join(root, 'layers/tour'))
      .filter((file) => /\.(?:ts|vue)$/.test(file))
      .filter((file) => above.test(readFileSync(file, 'utf8')))
      .map((file) => relative(root, file));
    expect(offenders).toEqual([]);
  });

  it('keeps the layer free of any tour and any anchor of Studio', () => {
    const names = [...TOURS.map(({ id }) => id), ...PLACED, 'help-menu'].map((name) => `'${name}'`);
    const offenders = filesOf(join(root, 'layers/tour'))
      .filter((file) => names.some((name) => readFileSync(file, 'utf8').includes(name)))
      .map((file) => relative(root, file));
    expect(offenders).toEqual([]);
  });
});
