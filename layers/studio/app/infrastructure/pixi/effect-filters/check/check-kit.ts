/** What the cases of the browser check share: one renderer, drawing through a chain, reading pixels. */
import 'pixi.js/unsafe-eval';

import {
  autoDetectRenderer,
  Container,
  type Filter,
  Graphics,
  RenderTexture,
  type Texture,
  type WebGLRenderer,
} from 'pixi.js';

import type { BlendMode, Transform2D } from '../../../../models/common.domain';
import type { ElementEffect, ElementEffectType } from '../../../../models/effects';
import { applyPlacement, createTransformNode } from '../../pixi-placement';
import { EffectChain } from '../effect-chain';
import { planEffects } from '../effect-plan';
import type { LutTexture } from '../lut-texture';

export type CaseResult = { group: string; name: string; error: number; tolerance: number; detail?: string };

export const effect = <T extends ElementEffectType>(type: T, parameters: object, enabled = true): ElementEffect =>
  ({ id: `${type}-check`, name: type, enabled, type, parameters }) as unknown as ElementEffect;

export const transform = (changes: Partial<Transform2D> = {}): Transform2D => ({
  x: 0,
  y: 0,
  width: 64,
  height: 64,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  anchorX: 0.5,
  anchorY: 0.5,
  flipX: false,
  flipY: false,
  keepAspectRatio: false,
  ...changes,
});

let renderer: WebGLRenderer | null = null;

export const getRenderer = async (): Promise<WebGLRenderer> => {
  renderer ??= (await autoDetectRenderer({
    preference: 'webgl',
    width: 16,
    height: 16,
    backgroundAlpha: 0,
    antialias: false,
  })) as WebGLRenderer;
  return renderer;
};

export type Rgba8 = [number, number, number, number];

/** Premultiplied bytes of a render texture, top row first. */
export type Pixels = { width: number; height: number; at(x: number, y: number): Rgba8 };

export const readPixels = (target: RenderTexture): Pixels => {
  const gl = renderer!.gl;
  renderer!.renderTarget.bind({ target, clear: false });
  const { width, height } = target;
  const data = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  return {
    width,
    height,
    at: (x, y) => {
      const i = (y * width + x) * 4;
      return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
    },
  };
};

export type Drawing = {
  /** The output frame. */
  width: number;
  height: number;
  /** The element's content, in box coordinates. */
  content: (content: Container) => void;
  effects: ElementEffect[];
  /** The element box; the frame by default. */
  transform?: Partial<Transform2D>;
  opacity?: number;
  blendMode?: BlendMode;
  mask?: Texture;
  lut?: LutTexture;
  clippedToBox?: boolean;
  /** Drawn under the element. */
  background?: number;
  /** Replaces the chain, to compare with another way of drawing. */
  filters?: Container['filters'];
};

/** Draws one element into a frame of output pixels, as `publishOutput` does, and reads it back. */
export const draw = async (drawing: Drawing): Promise<Pixels> => {
  const gpu = await getRenderer();
  const frame = new Container();
  if (drawing.background !== undefined) {
    frame.addChild(new Graphics().rect(0, 0, drawing.width, drawing.height).fill(drawing.background));
  }
  const node = createTransformNode();
  const content = new Container();
  node.flip.addChild(content);
  frame.addChild(node.root);
  const placed = transform({ width: drawing.width, height: drawing.height, ...drawing.transform });
  applyPlacement(node, placed, { opacity: 1 }, true);
  drawing.content(content);

  const chain = new EffectChain(content);
  const plan = planEffects(drawing.effects);
  if (drawing.filters) {
    content.filters = drawing.filters as Filter[];
  } else if (plan) {
    chain.update({
      plan,
      opacity: drawing.opacity ?? 1,
      blendMode: drawing.blendMode ?? 'normal',
      mask: drawing.mask ?? null,
      lut: drawing.lut ?? null,
      box: { width: placed.width, height: placed.height },
      clippedToBox: drawing.clippedToBox ?? false,
    });
    chain.prepare(frame);
  }
  const target = RenderTexture.create({ width: drawing.width, height: drawing.height, resolution: 1 });
  gpu.render({ container: frame, target, clear: true });
  const pixels = readPixels(target);
  chain.destroy();
  frame.destroy({ children: true });
  target.destroy(true);
  return pixels;
};

/** Largest difference of any channel between a pixel and premultiplied bytes. */
export const difference = (actual: readonly number[], expected: readonly number[]): number =>
  Math.max(...expected.map((value, i) => Math.abs(actual[i]! - value)));

export type Probe = readonly [x: number, y: number, expected: readonly number[]];

/** The largest error over some probes, and what was read. */
export const worst = (read: (x: number, y: number) => readonly number[], probes: readonly Probe[]) => {
  let error = 0;
  const seen: string[] = [];
  for (const [x, y, expected] of probes) {
    const actual = read(x, y);
    error = Math.max(error, difference(actual, expected));
    seen.push(`(${x},${y}) got ${actual.join()} want ${expected.map((v) => v.toFixed(1)).join()}`);
  }
  return { error, detail: seen.join('; ') };
};

/** Straight 0..1 RGBA as premultiplied bytes. */
export const premultiplied = ([r, g, b, a]: readonly number[]): number[] => [
  r! * a! * 255,
  g! * a! * 255,
  b! * a! * 255,
  a! * 255,
];
