import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  STUDIO_TOUR_CONDITIONS,
  STUDIO_TOUR_PREPARATIONS,
  STUDIO_TOUR_REQUIREMENTS,
} from '../../../studio/app/application/studio-tours';
import { COMMANDER_TOUR_STEPS } from '../application/commander-tour';
import { COMMANDER_TOUR } from './commander.tour';

const root = resolve(__dirname, '../../../..');
const { steps } = COMMANDER_TOUR;

const sourcesOf = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return sourcesOf(path);
    }
    return /(?<!\.spec)\.(?:ts|vue)$/.test(entry) && path !== join(__dirname, 'commander.tour.ts')
      ? [readFileSync(path, 'utf8')]
      : [];
  });
const commander = sourcesOf(join(root, 'layers/commander/app')).join('\n');
const all = commander + sourcesOf(join(root, 'layers/studio/app/components')).join('\n');

const textOf = (language: string, key: string): unknown => {
  const files = ['tour', 'commander'].map((file) =>
    JSON.parse(readFileSync(join(root, 'i18n/locales', language, `${file}.json`), 'utf8')),
  );
  return key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], {
    ...files[0],
    ...files[1],
  });
};

describe('tour "Working with the Commander"', () => {
  it('runs on the demo project, without a rehearsal of the output', () => {
    expect([COMMANDER_TOUR.id, COMMANDER_TOUR.project, COMMANDER_TOUR.rehearsal]).toEqual([
      'commander',
      'demo',
      undefined,
    ]);
    expect(new Set(steps.map(({ id }) => id)).size).toBe(12);
    expect(steps).toHaveLength(12);
  });

  it.each(['pl', 'en'])('has its texts in %s', (language) => {
    for (const key of [COMMANDER_TOUR.nameKey, ...steps.flatMap(({ titleKey, bodyKey }) => [titleKey, bodyKey])]) {
      expect(textOf(language, key), key).toEqual(expect.stringMatching(/./));
    }
    const written = Object.keys(textOf(language, 'tour.commander') as object);
    expect(written.sort()).toEqual(steps.map(({ id }) => id).sort());
  });

  it('takes the place of the live steps from the tutorial of the device, with texts of its own', () => {
    for (const [id, shared] of [
      ['scene', 'commander/live-scene'],
      ['mix', 'commander/live-mix'],
    ]) {
      const { anchor, prepare, placement } = COMMANDER_TOUR_STEPS.find((step) => step.id === shared)!;
      expect(steps.find((step) => step.id === id)).toMatchObject({
        anchor,
        prepare,
        placement,
        titleKey: `tour.commander.${id}.title`,
        bodyKey: `tour.commander.${id}.body`,
      });
    }
  });

  it('has the virtual hand in the live steps, on what the controls change', () => {
    const live = steps.filter(({ widget }) => widget === 'commander-hand');
    expect(live.map(({ id, anchor }) => [id, anchor])).toEqual([
      ['scene', 'scenes-panel'],
      ['mix', 'mixer'],
      ['encoders', 'mixer'],
    ]);
  });

  it('comes back to the connection from every step after it', () => {
    expect(steps.map(({ resumeAt }) => resumeAt)).toEqual([undefined, undefined, ...Array(10).fill('connect')]);
  });

  it('asks only for what the two layers register', () => {
    for (const { prepare, waitFor, requires = [] } of steps) {
      if (prepare) {
        expect(STUDIO_TOUR_PREPARATIONS).toContain(prepare);
      }
      if (waitFor && !(STUDIO_TOUR_CONDITIONS as readonly string[]).includes(waitFor)) {
        expect(commander).toContain(`'${waitFor}'`);
      }
      for (const name of requires.filter((item) => !(STUDIO_TOUR_REQUIREMENTS as readonly string[]).includes(item))) {
        expect(commander).toContain(`registerRequirement('${name}'`);
      }
    }
  });

  it('finds its anchors in the components', () => {
    for (const anchor of steps.flatMap((step) => [step.anchor, step.fallbackAnchor])) {
      if (anchor) {
        expect(all).toContain(`data-tour="${anchor}"`);
      }
    }
  });
});
