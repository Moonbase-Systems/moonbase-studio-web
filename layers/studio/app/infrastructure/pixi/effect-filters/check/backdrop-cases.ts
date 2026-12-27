/**
 * `backdrop-blur` through the real engine, every output pixel against the spec's formula over a
 * model of the frame: gray pictures, blurred by the passes of `BlurKernel::gaussian` with the edge
 * repeated, mixed by the box coverage times the opacity.
 */
import type { Scene } from '../../../../models/scene.domain';
import type { SceneElement } from '../../../../models/scene-element.domain';
import { createPixiCompositionEngine } from '../../pixi-composition-engine';
import { type CaseResult, effect, transform } from './check-kit';
import { COMPOSITION, OFFSET_Y, scene, shape, VIEWPORT } from './engine-cases';

const { width: W, height: H } = COMPOSITION;
const WEIGHTS = [0.153388, 0.221461, 0.250301, 0.221461, 0.153388];

/** A canvas read back once: a read per pixel takes too long over a whole frame. */
const pixelsOf = (canvas: HTMLCanvasElement, width: number, height: number) => {
  const copy = document.createElement('canvas');
  copy.width = width;
  copy.height = height;
  const context = copy.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(canvas, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  return (x: number, y: number) => data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4);
};

/** One gray value per output pixel. */
type Frame = Float64Array;

const blurred = (frame: Frame, sigma: number): Frame => {
  let out = Float64Array.from(frame);
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ] as const) {
    let step = sigma / 1.29229 / Math.sqrt(1.328125);
    for (let pass = 0; pass < 4; pass += 1) {
      const from = out;
      const at = (x: number, y: number) => from[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))]!;
      const next = new Float64Array(W * H);
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          let sum = 0;
          for (let k = 0; k < 5; k += 1) {
            const move = (k - 2) * step;
            const low = Math.floor(move);
            const t = move - low;
            sum +=
              WEIGHTS[k]! * (at(x + dx * low, y + dy * low) * (1 - t) + at(x + dx * (low + 1), y + dy * (low + 1)) * t);
          }
          // The passes round at 8 bits, as the textures do.
          next[y * W + x] = Math.round(sum);
        }
      }
      out = next;
      step /= 2;
    }
  }
  return out;
};

const paint = (frame: Frame, inside: (x: number, y: number) => boolean, value: number, alpha = 1): Frame =>
  frame.map((under, i) => (inside(i % W, Math.floor(i / W)) ? under + (value - under) * alpha : under));

const rect = (x: number, y: number, width: number, height: number) => (px: number, py: number) =>
  px >= x && px < x + width && py >= y && py < y + height;

/** Coverage of a box at a pixel center: `point` takes the center into box coordinates. */
type Coverage = (x: number, y: number) => number;

const roundedBox =
  (width: number, height: number, radius: number, point: (x: number, y: number) => [number, number]): Coverage =>
  (x, y) => {
    const [bx, by] = point(x + 0.5, y + 0.5);
    const qx = Math.abs(bx - width / 2) - width / 2 + radius;
    const qy = Math.abs(by - height / 2) - height / 2 + radius;
    const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    // The distance changes by one per pixel along an axis; on a slant the GPU's derivatives differ
    // a little, and the edge pixels are left out there.
    return Math.min(1, Math.max(0, 0.5 - d));
  };

const boxAt = (x: number, y: number, width: number, height: number, radius = 0): Coverage =>
  roundedBox(width, height, radius, (px, py) => [px - x, py - y]);

const glassed = (frame: Frame, coverage: Coverage, sigma: number, opacity = 1): Frame => {
  const soft = blurred(frame, sigma);
  return frame.map((under, i) => under + (soft[i]! - under) * coverage(i % W, Math.floor(i / W)) * opacity);
};

/** The frame's background and the white shapes on it, as a scene and as the model. */
const white = (id: string, x: number, y: number, width: number, height: number) =>
  shape(id, '#ffffff', { x, y, width, height }, []);

/** An element that draws nothing but its backdrop blur. */
const pane = (
  id: string,
  placed: Parameters<typeof transform>[0],
  radius: number,
  changes: { opacity?: number; groupId?: string; cornerRadius?: number } = {},
): SceneElement => {
  const element = shape(id, '#000000', placed, [effect('backdrop-blur', { radius })], changes);
  Object.assign((element as Extract<SceneElement, { type: 'shape' }>).settings, {
    fillColor: null,
    cornerRadius: changes.cornerRadius ?? 0,
  });
  return element;
};

const black = new Float64Array(W * H);
/** White from x = 160 on. */
const edge = (at: number) => paint(black, rect(at, 0, W - at, H), 255);
const edgeShape = (at: number) => white('edge', at, 0, W - at, H);

const render = async (scenes: Scene[]) => {
  const host = document.createElement('div');
  host.style.cssText = `position:relative;width:${VIEWPORT.width}px;height:${VIEWPORT.height}px`;
  document.body.appendChild(host);
  const diagnostics: string[] = [];
  const engine = createPixiCompositionEngine({
    getHost: () => host,
    getCompositionSize: () => COMPOSITION,
    getRetainedSceneIds: () => [scenes[0]!.id],
    resolveSourceAssetId: () => null,
    resolveAssetUrl: () => null,
    resolveScreenStream: () => null,
    onDiagnostic: (error) => diagnostics.push(JSON.stringify(error)),
  });
  await engine.initialize(VIEWPORT);
  for (const edit of scenes) {
    await engine.render(edit);
    await new Promise((done) => setTimeout(done, 50));
  }
  engine.setOutputCaptureActive(true);
  const output = pixelsOf(engine.getOutputCanvas()!, W, H);
  engine.setOutputCaptureActive(false);
  engine.previewCrop?.(null);
  const preview = pixelsOf(host.querySelector('canvas')!, VIEWPORT.width, VIEWPORT.height);
  await engine.dispose();
  host.remove();
  return { output, preview, diagnostics };
};

/**
 * The output against `model` at every pixel not left out, and the preview, at half size, against
 * the mean of the model's four pixels where they are about alike.
 */
const frameCase = async (
  name: string,
  scenes: Scene | Scene[],
  model: Frame,
  { skip = (() => false) as (x: number, y: number) => boolean, channel = 0, tolerance = 3 } = {},
): Promise<CaseResult[]> => {
  const { output, preview, diagnostics } = await render(Array.isArray(scenes) ? scenes : [scenes]);
  const worstOf = (
    width: number,
    height: number,
    read: (x: number, y: number) => ArrayLike<number>,
    want: (x: number, y: number) => number | null,
  ) => {
    let error = 0;
    let detail = '';
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const expected = want(x, y);
        if (expected === null) {
          continue;
        }
        const got = read(x, y)[channel]!;
        if (Math.abs(got - expected) >= error) {
          error = Math.abs(got - expected);
          detail = `worst (${x},${y}) got ${got} want ${expected.toFixed(1)}`;
        }
      }
    }
    return { error, detail: [detail, ...diagnostics].join('; ') };
  };
  const full = worstOf(W, H, output, (x, y) => (skip(x, y) ? null : model[y * W + x]!));
  const border = (x: number, y: number) => x === 0 || y === 0 || x === W / 2 - 1 || y === H / 2 - 1;
  const half = worstOf(
    W / 2,
    H / 2,
    (x, y) => preview(x, y + OFFSET_Y),
    (x, y) => {
      const four = [0, 1, W, W + 1].map((d) => model[2 * y * W + 2 * x + d]!);
      const flat = Math.max(...four) - Math.min(...four) <= 4;
      const left = [0, 1].some((dx) => [0, 1].some((dy) => skip(2 * x + dx, 2 * y + dy)));
      return flat && !left && !border(x, y) ? four.reduce((sum, v) => sum + v, 0) / 4 : null;
    },
  );
  return [
    { group: 'backdrop-blur', name: `${name}, output`, tolerance, ...full },
    { group: 'backdrop-blur', name: `${name}, preview`, tolerance, ...half },
  ];
};

export const backdropCases = async (): Promise<CaseResult[]> => {
  const box = { x: 100, y: 40, width: 120, height: 100 };
  const boxed = boxAt(box.x, box.y, box.width, box.height);
  const results: CaseResult[] = [];
  const add = async (...args: Parameters<typeof frameCase>) => void results.push(...(await frameCase(...args)));

  // At a corner of a sharp box the two derivatives of the distance add up, over the 2x2 pixels the
  // GPU takes them from, and the box covers less there than in the model: so it does in Program
  // Output's shader.
  const corners = (x: number, y: number) =>
    Math.min(Math.abs(x - box.x), Math.abs(x - (box.x + box.width - 1))) < 4 &&
    Math.min(Math.abs(y - box.y), Math.abs(y - (box.y + box.height - 1))) < 4;

  for (const radius of [4, 24, 80]) {
    await add(
      `edge, radius ${radius}`,
      scene([edgeShape(160), pane('g', box, radius)]),
      glassed(edge(160), boxed, radius),
      { skip: corners },
    );
  }
  await add('radius 0', scene([edgeShape(160), pane('g', box, 0)]), edge(160), { tolerance: 0 });
  await add(
    'opacity 0.5',
    scene([edgeShape(160), pane('g', box, 24, { opacity: 0.5 })]),
    glassed(edge(160), boxed, 24, 0.5),
  );
  await add(
    'rounded corners',
    scene([edgeShape(110), pane('g', box, 24, { cornerRadius: 40 })]),
    glassed(edge(110), boxAt(box.x, box.y, box.width, box.height, 40), 24),
    {
      // Where the circle crosses a pixel on a slant.
      skip: (x, y) => {
        const k = boxAt(box.x, box.y, box.width, box.height, 40)(x, y);
        return k > 0 && k < 1;
      },
    },
  );

  // A square of 100 turned by 45 degrees around its middle, (160, 90).
  const turn = Math.SQRT1_2;
  const diamond = roundedBox(100, 100, 0, (x, y) => [
    (x - 160) * turn + (y - 90) * turn + 50,
    -(x - 160) * turn + (y - 90) * turn + 50,
  ]);
  await add(
    'rotated box',
    scene([
      edgeShape(160),
      pane('g', { x: 110, y: 40, width: 100, height: 100, rotation: 45, anchorX: 0.5, anchorY: 0.5 }, 16),
    ]),
    glassed(edge(160), diamond, 16),
    {
      skip: (x, y) => {
        const k = diamond(x, y);
        return k > 0 && k < 1;
      },
    },
  );

  // The upper one blurs what the lower one left, and the white square drawn over it.
  const lower = boxAt(60, 20, 140, 120);
  const upper = boxAt(130, 60, 140, 100);
  const stacked = glassed(paint(glassed(edge(160), lower, 12), rect(140, 70, 30, 30), 255), upper, 8);
  await add(
    'two overlapping',
    scene([
      edgeShape(160),
      pane('a', { x: 60, y: 20, width: 140, height: 120 }, 12),
      white('w', 140, 70, 30, 30),
      pane('b', { x: 130, y: 60, width: 140, height: 100 }, 8),
    ]),
    stacked,
  );

  const all = new Float64Array(W * H).fill(255);
  await add(
    'white frame stays white',
    scene([white('all', 0, 0, W, H), pane('g', { x: 0, y: 0, width: W, height: H }, 60)]),
    all,
    { tolerance: 1 },
  );
  const corner = paint(black, rect(0, 0, 12, 180), 255);
  await add(
    'edge pixels repeat at the border',
    scene([white('w', 0, 0, 12, 180), pane('g', { x: 0, y: 0, width: 80, height: 80 }, 30)]),
    glassed(corner, boxAt(0, 0, 80, 80), 30),
  );
  await add(
    'partly outside the frame',
    scene([edgeShape(30), pane('g', { x: -50, y: 120, width: 120, height: 100 }, 20)]),
    glassed(edge(30), boxAt(-50, 120, 120, 100), 20),
  );
  await add('wholly outside the frame', scene([edgeShape(160), pane('g', { ...box, x: 400 }, 24)]), edge(160), {
    tolerance: 0,
  });

  const group = {
    id: 'g' as never,
    name: 'g',
    type: 'group' as const,
    elementIds: ['p' as never],
    transform: transform({ width: W, height: H, anchorX: 0, anchorY: 0 }),
    appearance: { opacity: 0.5 },
  };
  await add(
    'in a group with opacity',
    scene([edgeShape(160), pane('p', box, 24, { groupId: 'g' })], [group]),
    glassed(edge(160), boxed, 24, 0.5),
  );

  // The element itself, with an effect of its own, goes over the blur.
  const tinted = shape(
    't',
    '#ffffff',
    box,
    [
      effect('backdrop-blur', { radius: 24 }),
      effect('color-correction', {
        brightness: -0.5,
        contrast: 0,
        saturation: 0,
        hue: 0,
        gamma: 1,
        temperature: 0,
      }),
    ],
    { opacity: 0.5 },
  );
  await add(
    'element with an effect over its blur',
    scene([edgeShape(160), tinted]),
    paint(glassed(edge(160), boxed, 24, 0.5), rect(box.x, box.y, box.width, box.height), 127.5, 0.5),
  );

  await add(
    'what is under it changes',
    [scene([edgeShape(160), pane('g', box, 24)]), scene([edgeShape(120), pane('g', box, 24)])],
    glassed(edge(120), boxed, 24),
  );
  await add(
    'effect removed',
    [scene([edgeShape(160), pane('g', box, 24)]), scene([edgeShape(160), pane('g', box, 0)])],
    edge(160),
    { tolerance: 0 },
  );

  // Without a background the frame is clear: the blur mixes its alpha too.
  const clear = { ...scene([edgeShape(160), pane('g', box, 24)]), background: { kind: 'none' as const } };
  await add('alpha of a clear frame', clear, glassed(edge(160), boxed, 24), { channel: 3 });

  return results;
};
