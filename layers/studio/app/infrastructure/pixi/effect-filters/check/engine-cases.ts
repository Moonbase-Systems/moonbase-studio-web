/**
 * The real composition engine: an element with effects, in the output frame and in the scaled
 * preview, so opacity, blend mode, group opacity and the mapping to output pixels are checked where
 * they are used.
 */
import type { ElementEffect } from '../../../../models/effects';
import type { ElementId, GroupId, SceneId, SourceId } from '../../../../models/ids.domain';
import { createEmptyScene, type Scene } from '../../../../models/scene.domain';
import type { SceneElement } from '../../../../models/scene-element.domain';
import { createDefaultShapeElementSettings } from '../../../../models/scene-elements/shape-element.domain';
import { createPixiCompositionEngine } from '../../pixi-composition-engine';
import { type CaseResult, effect, type Probe, transform, worst } from './check-kit';

export const COMPOSITION = { width: 320, height: 180 };
/** The preview shows the frame at half size, with bars above and below. */
const VIEWPORT = { width: 160, height: 110 };
const OFFSET_Y = (VIEWPORT.height - COMPOSITION.height / 2) / 2;

export const shape = (
  id: string,
  color: string,
  placed: Parameters<typeof transform>[0],
  effects: ElementEffect[],
  changes: { opacity?: number; groupId?: string } = {},
): SceneElement =>
  ({
    id: id as ElementId,
    name: id,
    type: 'shape',
    sourceId: id as SourceId,
    visibility: true,
    locked: false,
    zIndex: 0,
    parentGroupId: (changes.groupId ?? null) as GroupId | null,
    transform: transform({ anchorX: 0, anchorY: 0, ...placed }),
    appearance: { opacity: changes.opacity ?? 1 },
    crop: { left: 0, right: 0, top: 0, bottom: 0 },
    effects,
    animations: { onEnter: null, onExit: null },
    settings: { ...createDefaultShapeElementSettings(), fillColor: color },
  }) as unknown as SceneElement;

const reader = (canvas: HTMLCanvasElement, width: number, height: number) => {
  const copy = document.createElement('canvas');
  copy.width = width;
  copy.height = height;
  const context = copy.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(canvas, 0, 0, width, height);
  // Straight alpha; the cases probe opaque or empty pixels, over an opaque background.
  return (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
};

/** Renders the scene and compares probes, given in output pixels, in the output and in the preview. */
export const engineCase = async (
  group: string,
  name: string,
  scene: Scene,
  probes: readonly Probe[],
  { previewTolerance = 2, assets = {} as Record<string, string> } = {},
): Promise<CaseResult[]> => {
  const host = document.createElement('div');
  host.style.cssText = `position:relative;width:${VIEWPORT.width}px;height:${VIEWPORT.height}px`;
  document.body.appendChild(host);
  const diagnostics: string[] = [];
  const engine = createPixiCompositionEngine({
    getHost: () => host,
    getCompositionSize: () => COMPOSITION,
    getRetainedSceneIds: () => [scene.id],
    resolveSourceAssetId: (sourceId) => (assets[sourceId] ? (sourceId as never) : null),
    resolveAssetUrl: (assetId) => assets[assetId] ?? null,
    resolveScreenStream: () => null,
    onDiagnostic: (error) => diagnostics.push(JSON.stringify(error)),
  });
  await engine.initialize(VIEWPORT);
  await engine.render(scene);
  // Mask pictures load after the first render.
  await new Promise((done) => setTimeout(done, Object.keys(assets).length ? 300 : 50));

  engine.setOutputCaptureActive(true);
  const output = reader(engine.getOutputCanvas()!, COMPOSITION.width, COMPOSITION.height);
  engine.setOutputCaptureActive(false);
  // Draws the preview at once, so the canvas can be read in the same task.
  engine.previewCrop?.(null);
  const preview = reader(host.querySelector('canvas')!, VIEWPORT.width, VIEWPORT.height);

  const targets: [string, (x: number, y: number) => number[]][] = [
    ['output', output],
    ['preview', (x: number, y: number) => preview(Math.floor(x / 2), Math.floor(y / 2 + OFFSET_Y))],
  ];
  const results = targets.map(([target, read]) => {
    const { error, detail } = worst(read, probes);
    const tolerance = target === 'preview' ? previewTolerance : 2;
    return { group, name: `${name}, ${target}`, error, tolerance, detail: [detail, ...diagnostics].join('; ') };
  });
  await engine.dispose();
  host.remove();
  return results;
};

export const scene = (elements: SceneElement[], groups: Scene['groups'] = []): Scene => ({
  ...createEmptyScene({ id: 'check' as SceneId, name: 'check' }),
  background: { kind: 'color', color: '#000000' },
  elements,
  groups,
});

/** A picture of one color, as an image asset. */
export const colorImage = (color: string): string => {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const context = canvas.getContext('2d')!;
  context.fillStyle = color;
  context.fillRect(0, 0, 4, 4);
  return canvas.toDataURL();
};

export const gray = (value: number) => [value, value, value, 255];

const smooth = (t: number) => t * t * (3 - 2 * t);

export const engineCases = async (): Promise<CaseResult[]> => {
  const box = { x: 80, y: 40, width: 160, height: 100 };
  const darker = effect('color-correction', {
    brightness: -0.2,
    contrast: 0,
    saturation: 0,
    hue: 0,
    gamma: 1,
    temperature: 0,
  });
  const group = {
    id: 'g' as GroupId,
    name: 'g',
    type: 'group',
    elementIds: ['a' as ElementId],
    transform: transform({ width: 320, height: 180, anchorX: 0, anchorY: 0 }),
    appearance: { opacity: 0.5 },
  };
  const value = (255 - 51) * 0.5;
  const mask = effect('mask', { sourceId: 'm', mode: 'alpha', inverted: false });
  return [
    ...(await engineCase(
      'engine',
      'color step, element opacity',
      scene([shape('a', '#ffffff', box, [darker], { opacity: 0.5 })]),
      [
        [160, 90, gray(value)],
        [40, 90, gray(0)],
      ],
    )),
    ...(await engineCase(
      'engine',
      'group opacity',
      scene([shape('a', '#ffffff', box, [darker], { groupId: 'g' })], [group]),
      [[160, 90, gray(value)]],
    )),
    ...(await engineCase(
      'engine',
      'mask on a rotated box',
      // A quarter turn around the top left corner: the box covers x 100..200, y 40..140.
      scene([shape('a', '#ffffff', { x: 200, y: 40, width: 100, height: 100, rotation: 90 }, [mask])]),
      [
        [150, 90, gray(200)],
        [104, 44, gray(200)],
        [94, 90, gray(0)],
        [206, 90, gray(0)],
      ],
      { assets: { m: colorImage('#c80000') } },
    )),
    // The preview is at half size: the soft edge is still 40 output pixels wide.
    ...(await engineCase(
      'engine',
      'feather',
      scene([shape('a', '#ffffff', box, [effect('feather', { amount: 40 })])]),
      [
        [160, 90, gray(255)],
        // 21 of 40 pixels in from the left edge.
        [101, 91, gray(255 * smooth(21.5 / 40))],
      ],
      // The preview shows the mean of two output pixels each way.
      { previewTolerance: 6 },
    )),
    // Blocks of 32 start at the frame's corner: the box is white, the background black.
    ...(await engineCase(
      'engine',
      'pixelate',
      scene([
        shape('a', '#ffffff', box, [effect('pixelate', { size: 32 })]),
        shape('b', '#ff0000', { x: 0, y: 0, width: 32, height: 32 }, [effect('pixelate', { size: 32 })]),
      ]),
      [
        [84, 44, gray(255)],
        [236, 136, gray(255)],
        [76, 90, gray(0)],
        [16, 16, [255, 0, 0, 255]],
      ],
    )),
  ];
};
