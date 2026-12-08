import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { bridgeFixtures } from '../../serialization/bridge-fixtures';
import { bridgeLayout } from './bridge-layout';

/** `UPDATE_BRIDGE_FIXTURES=1` (set by `pnpm bridge:fixtures`) writes into the sibling Bridge checkout. */
const outDir = fileURLToPath(
  new URL('../../../../../../moonbase-bridge/crates/bridge-render/tests/fixtures/layout/', import.meta.url),
);

describe('Bridge layout fixtures', () => {
  const fixtures = bridgeFixtures();
  const layouts = Object.fromEntries(Object.entries(fixtures).map(([name, file]) => [name, bridgeLayout(file)]));

  it('is the same layout on every run', () => {
    const again = Object.fromEntries(
      Object.entries(bridgeFixtures()).map(([name, file]) => [name, bridgeLayout(file)]),
    );
    expect(JSON.stringify(again)).toBe(JSON.stringify(layouts));
  });

  it('places an unrotated, unscaled box at its transform', () => {
    const file = fixtures['groups.json']!;
    const scene = file.project.scenes[0]!;
    const outside = scene.elements.find((element) => element.name === 'Outside')!;
    const item = layouts['groups.json']!.scenes[0]!.items.find((entry) => entry.elementId === outside.id)!;
    const { x, y, width, height } = outside.transform;
    expect(item.box).toEqual([
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ]);
  });

  it('multiplies group opacity into members and leaves hidden elements out', () => {
    const grouped = layouts['groups.json']!.scenes[0]!.items;
    expect(grouped.filter((item) => item.opacity === 0.8)).toHaveLength(2);
    const placement = layouts['transform-crop.json']!.scenes[0]!.items;
    expect(placement.map((item) => item.type)).toEqual(['image', 'image', 'image', 'image']);
    expect(placement.every((item) => item.content)).toBe(true);
  });

  it.runIf(process.env.UPDATE_BRIDGE_FIXTURES)('writes the layout fixtures for Bridge', () => {
    mkdirSync(outDir, { recursive: true });
    for (const name of readdirSync(outDir)) {
      if (name.endsWith('.json')) {
        rmSync(join(outDir, name));
      }
    }
    for (const [name, layout] of Object.entries(layouts)) {
      writeFileSync(join(outDir, name), `${JSON.stringify(layout, null, 2)}\n`);
    }
  });
});
