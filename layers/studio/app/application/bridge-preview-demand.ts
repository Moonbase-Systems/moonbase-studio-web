import type { Device } from '../models/bridge/contract.generated';
import type { Transform2D } from '../models/common.domain';
import type { SourceId } from '../models/ids.domain';
import type { Scene } from '../models/scene.domain';
import type { SceneElement } from '../models/scene-element.domain';
import type { Source } from '../models/source.domain';
import { bridgePreviewKey, type BridgePreviewSupport, MAX_BRIDGE_PREVIEWS } from './bridge-source-preview';

export type Rect = { x: number; y: number; width: number; height: number };

export type PreviewDemandInput = {
  scene: Scene | null;
  sources: readonly Source[];
  devices: readonly Device[];
  /** Project frame in document pixels. */
  frame: { width: number; height: number };
  support: BridgePreviewSupport;
  /** Most previews to ask for. Bridge's own cap by default. */
  limit?: number;
};

/** Sources Bridge can show a preview of, with the device key each one shows now. */
export const previewableSources = (
  sources: readonly Source[],
  devices: readonly Device[],
  support: BridgePreviewSupport,
): Map<SourceId, string> => {
  const keys = new Map<SourceId, string>();
  for (const source of sources) {
    const key = bridgePreviewKey(source, devices, support);
    if (key !== null) {
      keys.set(source.id, key);
    }
  }
  return keys;
};

/**
 * Box an element covers in the project frame, before its group. Same placement as the editor:
 * `x`/`y` are the box top-left, and scale and rotation (degrees) turn around the anchor.
 */
export const elementCanvasBounds = (transform: Transform2D): Rect => {
  const pivotX = transform.anchorX * transform.width;
  const pivotY = transform.anchorY * transform.height;
  const originX = transform.x + pivotX;
  const originY = transform.y + pivotY;
  const radians = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const corners = [
    [-pivotX, -pivotY],
    [transform.width - pivotX, -pivotY],
    [-pivotX, transform.height - pivotY],
    [transform.width - pivotX, transform.height - pivotY],
  ].map(([localX = 0, localY = 0]) => {
    const scaledX = localX * transform.scaleX;
    const scaledY = localY * transform.scaleY;
    return { x: originX + scaledX * cos - scaledY * sin, y: originY + scaledX * sin + scaledY * cos };
  });
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
};

const clippedArea = (bounds: Rect, frame: { width: number; height: number }): number => {
  const width = Math.min(bounds.x + bounds.width, frame.width) - Math.max(bounds.x, 0);
  const height = Math.min(bounds.y + bounds.height, frame.height) - Math.max(bounds.y, 0);
  return width > 0 && height > 0 ? width * height : 0;
};

const previewedSourceId = (element: SceneElement, support: BridgePreviewSupport): SourceId | null => {
  if (element.type === 'screen') {
    return element.sourceId;
  }
  if (element.type === 'camera' && support.kinds.includes('camera')) {
    return element.sourceId;
  }
  return null;
};

/**
 * Sources whose Bridge preview the editor needs now, most important first, at most `limit`.
 *
 * An element counts when it is shown, not fully transparent, and covers part of the frame. A
 * grouped element is moved by its group, which this does not follow, so it always counts: a
 * preview too many is cheaper than a missing one. Larger visible area wins; on a tie the element
 * drawn on top wins. A source used twice is asked for once.
 */
export const wantedBridgePreviews = (input: PreviewDemandInput): SourceId[] => {
  if (!input.scene || !input.support.preview) {
    return [];
  }
  const keys = previewableSources(input.sources, input.devices, input.support);
  const candidates: { sourceId: SourceId; area: number; order: number }[] = [];
  input.scene.elements.forEach((element, order) => {
    const sourceId = previewedSourceId(element, input.support);
    if (sourceId === null || !keys.has(sourceId) || !element.visibility || !(element.appearance.opacity > 0)) {
      return;
    }
    const area = clippedArea(elementCanvasBounds(element.transform), input.frame);
    if (area <= 0 && element.parentGroupId === null) {
      return;
    }
    candidates.push({ sourceId, area, order });
  });
  candidates.sort((a, b) => b.area - a.area || b.order - a.order);

  const wanted: SourceId[] = [];
  for (const candidate of candidates) {
    if (!wanted.includes(candidate.sourceId)) {
      wanted.push(candidate.sourceId);
    }
  }
  return wanted.slice(0, Math.max(0, input.limit ?? MAX_BRIDGE_PREVIEWS));
};
