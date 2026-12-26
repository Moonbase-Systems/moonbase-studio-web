/**
 * `pnpm effects:check --bench`: what glass elements cost per paint, on a 1920 x 1080 frame with a
 * layer that moves under them. The GPU is waited for by reading a pixel back.
 */
import { createPixiCompositionEngine } from '../../pixi-composition-engine';
import type { CaseResult } from './check-kit';
import { effect } from './check-kit';
import { scene, shape } from './engine-cases';

const FRAME = { width: 1920, height: 1080 };
const VIEWPORT = { width: 960, height: 540 };
const PAINTS = 60;

const withGlasses = (count: number, x: number) =>
  scene([
    shape('moving', '#ffffff', { x, y: 200, width: 500, height: 600 }, []),
    ...Array.from({ length: count }, (_, i) =>
      shape(`g${i}`, '#000000', { x: 100 + i * 560, y: 340, width: 520, height: 360 }, [
        effect('backdrop-blur', { radius: 24 }),
      ]),
    ),
  ]);

const flushed = (canvas: HTMLCanvasElement): void => {
  const probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const context = probe.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(canvas, 0, 0, 1, 1);
  context.getImageData(0, 0, 1, 1);
};

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** Reported in the table of the check: `error` is milliseconds, with no limit. */
export const backdropBench = async (): Promise<CaseResult[]> => {
  const results: CaseResult[] = [];
  const gl = document.createElement('canvas').getContext('webgl2')!;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  console.log(`renderer: ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'}`);
  for (const count of [0, 1, 3]) {
    const host = document.createElement('div');
    host.style.cssText = `position:relative;width:${VIEWPORT.width}px;height:${VIEWPORT.height}px`;
    document.body.appendChild(host);
    const engine = createPixiCompositionEngine({
      getHost: () => host,
      getCompositionSize: () => FRAME,
      getRetainedSceneIds: () => [],
      resolveSourceAssetId: () => null,
      resolveAssetUrl: () => null,
      resolveScreenStream: () => null,
      getCreatorFrameRate: () => 1_000_000,
    });
    await engine.initialize(VIEWPORT);
    const preview: number[] = [];
    for (let i = 0; i < PAINTS; i += 1) {
      const start = performance.now();
      await engine.render(withGlasses(count, 100 + i * 20));
      flushed(host.querySelector('canvas')!);
      preview.push(performance.now() - start);
    }
    // An output frame of a picture that did not change: the blurred copies are kept.
    const still: number[] = [];
    for (let i = 0; i < PAINTS / 3; i += 1) {
      const start = performance.now();
      engine.setOutputCaptureActive(true);
      flushed(engine.getOutputCanvas()!);
      engine.setOutputCaptureActive(false);
      still.push(performance.now() - start);
    }
    for (const [name, values] of [
      ['preview paint', preview],
      ['output, unchanged', still],
    ] as const) {
      results.push({
        group: `${count} glass`,
        name,
        error: median(values),
        tolerance: Number.POSITIVE_INFINITY,
        detail: 'median ms',
      });
    }
    await engine.dispose();
    host.remove();
  }
  return results;
};
