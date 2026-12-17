import { Container, Point } from 'pixi.js';

import type { Asset } from '../../models/asset.domain';
import type { AssetId, SourceId } from '../../models/ids.domain';
import type { ProjectFile } from '../../models/project.domain';
import type { Scene } from '../../models/scene.domain';
import type { SceneElement } from '../../models/scene-element.domain';
import type { Source } from '../../models/source.domain';
import { cropFrame, fitContentRect, type Rect, type Size } from './composition-geometry';
import { planSceneSync } from './composition-scene-sync';
import { applyPlacement, createTransformNode, type TransformNode } from './pixi-placement';

/**
 * Where the preview puts every layer, in output pixels, for the Bridge renderer to match.
 *
 * `pnpm bridge:fixtures` writes one file per Studio fixture into
 * `moonbase-bridge/crates/bridge-render/tests/fixtures/layout/`. Placement goes through the same
 * `applyPlacement` and Pixi containers as the editor, so the numbers are what Pixi computes, not a
 * second implementation of its math.
 */

export type LayoutPoint = [x: number, y: number];

export type LayoutContent = {
  /** Where the content rectangle lands: its top-left, top-right, bottom-right, bottom-left. */
  corners: LayoutPoint[];
  /** Part of the source shown, as fractions: x, y, width, height. */
  uv: [number, number, number, number];
};

export type LayoutItem = {
  elementId: string;
  type: SceneElement['type'];
  /** Element opacity times the opacity of its group. */
  opacity: number;
  /** Own blend mode, else the group's, else `normal`. */
  blendMode: string;
  cornerRadius: number;
  /** Box-local (0,0), (w,0), (w,h), (0,h) in output pixels, after group, transform, and flip. */
  box: LayoutPoint[];
  /** Fitted and cropped source, for elements whose source size is known (images). */
  content?: LayoutContent;
};

export type LayoutBackground =
  | { kind: 'none' }
  | { kind: 'color'; color: string }
  | { kind: 'image'; assetId: AssetId; rect: [number, number, number, number] | null };

export type LayoutScene = {
  sceneId: string;
  background: LayoutBackground;
  /** Bottom to top. Hidden elements are left out. */
  items: LayoutItem[];
};

export type LayoutFixture = {
  frame: Size;
  scenes: LayoutScene[];
};

/** Six decimals: enough for a 0.01 px check, and free of float noise between runs. */
const round = (value: number): number => {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
};

const toGlobal = (container: Container, x: number, y: number): LayoutPoint => {
  const point = container.toGlobal(new Point(x, y));
  return [round(point.x), round(point.y)];
};

const corners = (container: Container, rect: Rect): LayoutPoint[] => [
  toGlobal(container, rect.x, rect.y),
  toGlobal(container, rect.x + rect.width, rect.y),
  toGlobal(container, rect.x + rect.width, rect.y + rect.height),
  toGlobal(container, rect.x, rect.y + rect.height),
];

const assetSize = (assets: Asset[], assetId: AssetId): Size | null => {
  const metadata = assets.find((asset) => asset.id === assetId)?.metadata;
  return metadata?.width && metadata.height ? { width: metadata.width, height: metadata.height } : null;
};

const imageSize = (file: ProjectFile, sourceId: SourceId): Size | null => {
  const source: Source | undefined = file.project.sources.find((item) => item.id === sourceId);
  return source?.type === 'image' ? assetSize(file.project.assets, source.assetId) : null;
};

const cornerRadius = (element: SceneElement): number =>
  'settings' in element && element.settings && 'cornerRadius' in element.settings ? element.settings.cornerRadius : 0;

const layoutItem = (
  file: ProjectFile,
  element: SceneElement,
  node: TransformNode,
  group: { opacity: number; blendMode: string | undefined } | null,
): LayoutItem => {
  const box = { x: 0, y: 0, width: element.transform.width, height: element.transform.height };
  const item: LayoutItem = {
    elementId: element.id,
    type: element.type,
    opacity: round(element.appearance.opacity * (group?.opacity ?? 1)),
    blendMode: element.appearance.blendMode ?? group?.blendMode ?? 'normal',
    cornerRadius: cornerRadius(element),
    box: corners(node.flip, box),
  };
  if (element.type === 'image') {
    const whole = imageSize(file, element.sourceId);
    if (whole) {
      const frame = cropFrame(element.crop, whole);
      const rect = fitContentRect(element.settings.fitMode, box, frame);
      item.content = {
        corners: corners(node.flip, rect),
        uv: [
          round(frame.x / whole.width),
          round(frame.y / whole.height),
          round(frame.width / whole.width),
          round(frame.height / whole.height),
        ],
      };
    }
  }
  return item;
};

const layoutBackground = (file: ProjectFile, scene: Scene, frame: Size): LayoutBackground => {
  const { background } = scene;
  switch (background.kind) {
    case 'none':
      return { kind: 'none' };
    case 'color':
      return { kind: 'color', color: background.color };
    case 'image': {
      const size = assetSize(file.project.assets, background.assetId);
      const rect = size ? fitContentRect('cover', frame, size) : null;
      return {
        kind: 'image',
        assetId: background.assetId,
        rect: rect ? [round(rect.x), round(rect.y), round(rect.width), round(rect.height)] : null,
      };
    }
  }
};

const layoutScene = (file: ProjectFile, scene: Scene, frame: Size): LayoutScene => {
  const stage = new Container();
  const plan = planSceneSync(scene, { elementIds: new Set(), groupIds: new Set() });
  const items: LayoutItem[] = [];

  const place = (element: SceneElement, parent: Container, group: Parameters<typeof layoutItem>[3]) => {
    if (!element.visibility) {
      return;
    }
    const node = createTransformNode();
    applyPlacement(node, element.transform, element.appearance, true);
    parent.addChild(node.root);
    items.push(layoutItem(file, element, node, group));
  };

  for (const root of plan.roots) {
    if (root.kind === 'element') {
      place(root.element, stage, null);
      continue;
    }
    const groupNode = createTransformNode();
    applyPlacement(groupNode, root.group.transform, root.group.appearance, true);
    stage.addChild(groupNode.root);
    const group = { opacity: root.group.appearance.opacity, blendMode: root.group.appearance.blendMode };
    for (const member of root.members) {
      place(member, groupNode.flip, group);
    }
  }

  stage.destroy({ children: true });
  return { sceneId: scene.id, background: layoutBackground(file, scene, frame), items };
};

export const bridgeLayout = (file: ProjectFile): LayoutFixture => {
  const { width, height } = file.project.settings.outputProfile;
  const frame = { width, height };
  return { frame, scenes: file.project.scenes.map((scene) => layoutScene(file, scene, frame)) };
};
