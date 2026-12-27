import { describe, expect, it } from 'vitest';

import { bridgeLayout, type LayoutFixture, type LayoutPoint } from '../../infrastructure/pixi/bridge-layout';
import {
  createDefaultBlurEffect,
  createDefaultEffect,
  EFFECT_PIPELINE_ORDER,
  type ElementEffect,
} from '../../models/effects';
import type { AssetId, SourceId } from '../../models/ids.domain';
import type { ProjectFile } from '../../models/project.domain';
import { bridgeFixtures } from '../../serialization/bridge-fixtures';
import { layoutScaleFactor, scaleProjectLayout } from './scale-layout';

const FRAME = { width: 1920, height: 1080 };

/** The fixtures' layouts, with the awkward cases added: anchors, rotation, flips in a group. */
type Files = { transform: ProjectFile; groups: ProjectFile; effects: ProjectFile };

const files = (): Files => {
  const all = bridgeFixtures();
  const grouped = all['groups.json']!.project.scenes[0]!;
  const member = grouped.elements.find((element) => element.parentGroupId !== null)!;
  member.transform = {
    ...member.transform,
    x: 120,
    y: 60,
    width: 640,
    height: 200,
    anchorX: 0.2,
    anchorY: 0.8,
    rotation: 20,
    flipX: true,
    scaleX: 1.3,
    scaleY: 0.9,
  };
  member.effects = [createDefaultBlurEffect('blur-in-group')];
  const group = grouped.groups[0]!;
  group.transform = { ...group.transform, width: 800, height: 300, anchorX: 0.3, anchorY: 0.6, flipY: true };
  return { transform: all['transform-crop.json']!, groups: all['groups.json']!, effects: all['effects.json']! };
};

const scaled = (file: ProjectFile, to: { width: number; height: number }): ProjectFile => {
  const next = structuredClone(file);
  scaleProjectLayout(
    next.project,
    { width: file.project.settings.outputProfile.width, height: file.project.settings.outputProfile.height },
    to,
  );
  next.project.settings.outputProfile = { ...next.project.settings.outputProfile, ...to };
  return next;
};

const corners = (layout: LayoutFixture): LayoutPoint[] =>
  layout.scenes.flatMap((scene) => scene.items.flatMap((item) => [...item.box, ...(item.content?.corners ?? [])]));

const expectCornersScaled = (file: ProjectFile, to: { width: number; height: number }) => {
  const k = layoutScaleFactor(FRAME, to);
  const before = corners(bridgeLayout(file));
  const after = corners(bridgeLayout(scaled(file, to)));
  expect(after).toHaveLength(before.length);
  expect(before.length).toBeGreaterThan(0);
  before.forEach((point, index) => {
    expect(after[index]![0]).toBeCloseTo(point[0] * k, 2);
    expect(after[index]![1]).toBeCloseTo(point[1] * k, 2);
  });
};

describe('scaleProjectLayout', () => {
  it.each([
    ['1280x720', { width: 1280, height: 720 }],
    ['2560x1440', { width: 2560, height: 1440 }],
  ])('moves every corner to k times the old corner at %s', (_label, to) => {
    for (const [name, file] of Object.entries(files())) {
      expect(() => expectCornersScaled(file, to), name).not.toThrow();
    }
  });

  it('covers rotated, flipped, off-centre anchor, grouped and cropped elements', () => {
    const { transform, groups } = files();
    const items = transform.project.scenes[0]!.elements;
    expect(items.some((element) => element.transform.rotation !== 0)).toBe(true);
    expect(items.some((element) => element.transform.flipX)).toBe(true);
    expect(items.some((element) => element.transform.anchorX === 0)).toBe(true);
    expect(items.some((element) => element.crop.left > 0)).toBe(true);
    expect(groups.project.scenes[0]!.groups).toHaveLength(1);
  });

  it('scales a portrait frame by its short side', () => {
    const portrait = files().transform;
    portrait.project.settings.outputProfile = { ...portrait.project.settings.outputProfile, width: 1080, height: 1920 };
    const to = { width: 720, height: 1280 };
    const k = layoutScaleFactor({ width: 1080, height: 1920 }, to);
    expect(k).toBeCloseTo(2 / 3, 10);
    const before = corners(bridgeLayout(portrait));
    const after = corners(bridgeLayout(scaled(portrait, to)));
    before.forEach((point, index) => {
      expect(after[index]![0]).toBeCloseTo(point[0] * k, 2);
      expect(after[index]![1]).toBeCloseTo(point[1] * k, 2);
    });
  });

  it('does not scale group members a second time', () => {
    const file = files().groups;
    const next = scaled(file, { width: 1280, height: 720 });
    const before = file.project.scenes[0]!;
    const after = next.project.scenes[0]!;
    for (const element of before.elements.filter((item) => item.parentGroupId !== null)) {
      const other = after.elements.find((item) => item.id === element.id)!;
      expect(other.transform).toEqual(element.transform);
    }
    expect(after.groups[0]!.transform.scaleX).toBeCloseTo(before.groups[0]!.transform.scaleX * (2 / 3), 10);
  });

  it('scales every blur radius, grouped or not', () => {
    const { effects, groups } = files();
    const radiusOf = (file: ProjectFile): number[] =>
      file.project.scenes.flatMap((scene) =>
        scene.elements.flatMap((element) =>
          element.effects.flatMap((effect) => (effect.type === 'blur' ? [effect.parameters.radius] : [])),
        ),
      );
    for (const file of [effects, groups]) {
      const before = radiusOf(file);
      expect(before.length).toBeGreaterThan(0);
      const after = radiusOf(scaled(file, { width: 1280, height: 720 }));
      after.forEach((radius, index) => expect(radius).toBeCloseTo(before[index]! * (2 / 3), 10));
    }
  });

  const everyEffect = (): ElementEffect[] =>
    EFFECT_PIPELINE_ORDER.map((type) =>
      type === 'mask'
        ? createDefaultEffect(type, type, 'source-1' as SourceId)
        : type === 'lut'
          ? createDefaultEffect(type, type, 'asset-1' as AssetId)
          : createDefaultEffect(type, type),
    );
  const withEffects = (effects: ElementEffect[], to: { width: number; height: number }) => {
    const file = files().transform;
    file.project.scenes[0]!.elements[0]!.effects = effects;
    return scaled(file, to).project.scenes[0]!.elements[0]!.effects;
  };

  it('scales every effect length in output pixels and nothing else', () => {
    const before = everyEffect();
    const after = withEffects(everyEffect(), { width: 1280, height: 720 });
    const changed = after.flatMap((effect, index) =>
      Object.entries(effect.parameters).flatMap(([key, value]) => {
        const old = (before[index]!.parameters as Record<string, unknown>)[key];
        if (value === old) {
          return [];
        }
        expect(value, `${effect.type}.${key}`).toBeCloseTo((old as number) * (2 / 3), 10);
        return [`${effect.type}.${key}`];
      }),
    );
    expect(changed.sort()).toEqual([
      'backdrop-blur.radius',
      'blur.radius',
      'feather.amount',
      'glow.blur',
      'outline.width',
      'pixelate.size',
      'shadow.blur',
      'shadow.offsetX',
      'shadow.offsetY',
    ]);
  });

  it('keeps a scaled length in its range', () => {
    const feather = createDefaultEffect('feather', 'f');
    feather.parameters.amount = 500;
    const pixelate = createDefaultEffect('pixelate', 'p');
    pixelate.parameters.size = 1;
    const shadow = createDefaultEffect('shadow', 's');
    shadow.parameters.offsetX = -500;
    expect(withEffects([feather, shadow], { width: 3840, height: 2160 }).map((effect) => effect.parameters)).toEqual([
      expect.objectContaining({ amount: 500 }),
      expect.objectContaining({ offsetX: -500 }),
    ]);
    expect(withEffects([pixelate], { width: 1280, height: 720 })[0]!.parameters).toEqual({ size: 1 });
  });

  it('leaves corner radius, crop and the box size alone', () => {
    const file = files().transform;
    const next = scaled(file, { width: 1280, height: 720 });
    const before = bridgeLayout(file).scenes[0]!.items;
    const after = bridgeLayout(next).scenes[0]!.items;
    expect(after.map((item) => item.cornerRadius)).toEqual(before.map((item) => item.cornerRadius));
    next.project.scenes[0]!.elements.forEach((element, index) => {
      const old = file.project.scenes[0]!.elements[index]!;
      expect(element.crop).toEqual(old.crop);
      expect(element.transform.width).toBe(old.transform.width);
      expect(element.transform.height).toBe(old.transform.height);
    });
  });

  it('returns the numbers after 1080 to 720 and back', () => {
    for (const file of Object.values(files())) {
      const down = scaled(file, { width: 1280, height: 720 });
      const back = structuredClone(down);
      scaleProjectLayout(back.project, { width: 1280, height: 720 }, FRAME);
      back.project.settings.outputProfile = file.project.settings.outputProfile;
      const flat = (value: unknown): number[] =>
        JSON.stringify(value)
          .match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi)!
          .map(Number);
      const a = flat(file.project.scenes);
      const b = flat(back.project.scenes);
      expect(b).toHaveLength(a.length);
      a.forEach((value, index) => expect(Math.abs(b[index]! - value)).toBeLessThan(1e-6));
    }
  });

  it('changes nothing when the short side stays', () => {
    const file = files().transform;
    const next = structuredClone(file);
    scaleProjectLayout(next.project, { width: 1920, height: 1080 }, { width: 1080, height: 1920 });
    expect(next.project.scenes).toEqual(file.project.scenes);
  });
});
