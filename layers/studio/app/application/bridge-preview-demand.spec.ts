import { describe, expect, it } from 'vitest';

import { placementForTransform } from '../infrastructure/pixi/composition-geometry';
import type { Device } from '../models/bridge/contract.generated';
import type { Transform2D } from '../models/common.domain';
import { createEmptyScene, type Scene } from '../models/scene.domain';
import type { SceneElement } from '../models/scene-element.domain';
import { createDefaultScreenElementSettings } from '../models/scene-elements/screen-element.domain';
import type { Source } from '../models/source.domain';
import { elementCanvasBounds, previewableSources, wantedBridgePreviews } from './bridge-preview-demand';
import type { BridgePreviewSupport } from './bridge-source-preview';

const FRAME = { width: 1920, height: 1080 };
const SUPPORT: BridgePreviewSupport = { preview: true, kinds: ['screen'] };

const transform = (changes: Partial<Transform2D> = {}): Transform2D => ({
  x: 0,
  y: 0,
  width: 400,
  height: 300,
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

const screenElement = (
  id: string,
  sourceId: string,
  changes: { transform?: Partial<Transform2D>; visibility?: boolean; opacity?: number; group?: string } = {},
): SceneElement => ({
  id,
  name: id,
  type: 'screen',
  sourceId,
  parentGroupId: changes.group ?? null,
  transform: transform(changes.transform),
  crop: { left: 0, top: 0, right: 0, bottom: 0 },
  appearance: { opacity: changes.opacity ?? 1 },
  effects: [],
  visibility: changes.visibility ?? true,
  locked: false,
  settings: createDefaultScreenElementSettings(),
});

const display = (id: string): Device => ({ id, name: id, kind: 'display', isDefault: false }) as Device;
const screenSource = (id: string, displayId = `d-${id}`): Source => ({ id, name: id, type: 'screen', displayId });

const sceneWith = (elements: SceneElement[]): Scene => ({
  ...createEmptyScene({ id: 'scene', name: 'Scene' }),
  elements,
});

const wanted = (elements: SceneElement[], sources: Source[], devices?: Device[], limit?: number) =>
  wantedBridgePreviews({
    scene: sceneWith(elements),
    sources,
    devices: devices ?? sources.map((source) => display(source.type === 'screen' ? source.displayId! : '')),
    frame: FRAME,
    support: SUPPORT,
    limit,
  });

describe('bridge preview demand', () => {
  it('keys only the sources Bridge can show', () => {
    const sources = [screenSource('a'), screenSource('b'), { id: 't', name: 't', type: 'text', content: '' } as Source];
    expect([...previewableSources(sources, [display('d-a')], SUPPORT)]).toEqual([['a', 'display:d-a']]);
  });

  it('places a rotated box the way the editor does', () => {
    const value = transform({ x: 100, y: 50, rotation: 30, scaleX: 1.5, anchorX: 0.25, anchorY: 0.75 });
    const placement = placementForTransform(value);
    const corners = [
      [0, 0],
      [value.width, 0],
      [0, value.height],
      [value.width, value.height],
    ].map(([x = 0, y = 0]) => {
      const localX = (x - placement.pivotX) * placement.scaleX;
      const localY = (y - placement.pivotY) * placement.scaleY;
      return {
        x: placement.x + localX * Math.cos(placement.rotation) - localY * Math.sin(placement.rotation),
        y: placement.y + localX * Math.sin(placement.rotation) + localY * Math.cos(placement.rotation),
      };
    });
    const bounds = elementCanvasBounds(value);
    expect(bounds.x).toBeCloseTo(Math.min(...corners.map((corner) => corner.x)));
    expect(bounds.y).toBeCloseTo(Math.min(...corners.map((corner) => corner.y)));
    expect(bounds.x + bounds.width).toBeCloseTo(Math.max(...corners.map((corner) => corner.x)));
    expect(bounds.y + bounds.height).toBeCloseTo(Math.max(...corners.map((corner) => corner.y)));
  });

  it('skips hidden, transparent and off-canvas elements and keeps one partly on the frame', () => {
    const sources = ['hidden', 'clear', 'off', 'edge'].map((id) => screenSource(id));
    const elements = [
      screenElement('e1', 'hidden', { visibility: false }),
      screenElement('e2', 'clear', { opacity: 0 }),
      screenElement('e3', 'off', { transform: { x: 2000, y: 100 } }),
      screenElement('e4', 'edge', { transform: { x: -350, y: -250 } }),
    ];
    expect(wanted(elements, sources)).toEqual(['edge']);
  });

  it('counts a rotated element whose corner crosses into the frame', () => {
    // The box ends 20 px left of the frame. Turned by 45°, its corners reach past the edge.
    const element = screenElement('e', 'a', { transform: { x: -420, y: 400, width: 400, height: 300 } });
    expect(wanted([element], [screenSource('a')])).toEqual([]);
    const rotated = screenElement('e', 'a', { transform: { x: -420, y: 400, width: 400, height: 300, rotation: 45 } });
    expect(wanted([rotated], [screenSource('a')])).toEqual(['a']);
  });

  it('keeps a grouped element even off the frame, because its group may move it', () => {
    const element = screenElement('e', 'a', { transform: { x: 5000 }, group: 'g' });
    expect(wanted([element], [screenSource('a')])).toEqual(['a']);
  });

  it('asks once for a source two elements show', () => {
    const elements = [screenElement('e1', 'a'), screenElement('e2', 'a', { transform: { x: 500 } })];
    expect(wanted(elements, [screenSource('a')])).toEqual(['a']);
  });

  it('skips a source Bridge does not list', () => {
    expect(wanted([screenElement('e', 'a')], [screenSource('a')], [display('other')])).toEqual([]);
  });

  it('keeps the largest visible ones up to the limit, the top one first on a tie', () => {
    const ids = Array.from({ length: 10 }, (_, index) => `s${index}`);
    const sources = ids.map((id) => screenSource(id));
    // s0..s7 grow with the index, s8 and s9 are the same size as s7 and drawn above it.
    const elements = ids.map((id, index) =>
      screenElement(`e${index}`, id, { transform: { width: 100 + Math.min(index, 7) * 10, height: 100 } }),
    );
    expect(wanted(elements, sources)).toEqual(['s9', 's8', 's7', 's6', 's5', 's4', 's3', 's2']);
    expect(wanted(elements, sources, undefined, 2)).toEqual(['s9', 's8']);
  });

  it('asks for nothing without a scene or without source previews', () => {
    expect(
      wantedBridgePreviews({
        scene: null,
        sources: [screenSource('a')],
        devices: [display('d-a')],
        frame: FRAME,
        support: SUPPORT,
      }),
    ).toEqual([]);
    expect(
      wantedBridgePreviews({
        scene: sceneWith([screenElement('e', 'a')]),
        sources: [screenSource('a')],
        devices: [display('d-a')],
        frame: FRAME,
        support: { preview: false, kinds: ['screen'] },
      }),
    ).toEqual([]);
  });

  it('counts a camera only when Bridge captures cameras', () => {
    const cameraElement = {
      ...screenElement('cam-el', 'cam'),
      type: 'camera',
      settings: { ...createDefaultScreenElementSettings(), mirror: false, preferredAspectRatio: null },
    } as unknown as SceneElement;
    const source: Source = { id: 'cam', name: 'cam', type: 'camera', deviceId: 'c1' };
    const devices = [{ id: 'c1', name: 'Cam', kind: 'camera', isDefault: true } as Device];
    const input = { scene: sceneWith([cameraElement]), sources: [source], devices, frame: FRAME };
    expect(wantedBridgePreviews({ ...input, support: SUPPORT })).toEqual([]);
    expect(wantedBridgePreviews({ ...input, support: { preview: true, kinds: ['screen', 'camera'] } })).toEqual([
      'cam',
    ]);
  });
});
