import type { Object3D } from 'three';
import {
  BoxGeometry,
  BufferGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three';

import { gridSegments, type StudioPlanItem } from '../../application/studio-plan-model';
import { MIC_HEIGHT_M } from '../../application/studio-plan-view';
import type { StudioItemKind } from '../../models/editor.domain';
import type { FloorPoint, StudioRoom } from '../../models/studio.domain';
import type { StudioPlanColors } from './three-colors';

export const ROOM_HEIGHT_M = 2.6;
const SELECTION_RING_RADIUS_M = 0.5;
const HANDLE_DISTANCE_M = 0.8;
/** Space between the top of an item and the bottom of its label, metres. */
const LABEL_GAP_M = 0.06;

/** Turns the plan angle (0 toward +x, 90 toward +z) into a rotation about the up axis of Three.js. */
export const yawFromRotationDeg = (deg: number): number => (-deg * Math.PI) / 180;

export type StudioRef = { kind: StudioItemKind; id: string };
export type CreateLabel = (text: string) => Object3D;

const lineGeometry = (points: number[][]) =>
  new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points.flat(), 3));

/** Pairs of points, each pair one segment. */
const segments = (points: number[][], color: number) =>
  new LineSegments(lineGeometry(points), new LineBasicMaterial({ color }));

const loop = (points: number[][], color: number) =>
  new LineLoop(lineGeometry(points), new LineBasicMaterial({ color }));

/** A black solid with thin edges: the look of the mockup. No light, no shadow. */
const solidBox = (width: number, height: number, depth: number, colors: StudioPlanColors, edge: number): Mesh => {
  const geometry = new BoxGeometry(width, height, depth);
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      color: colors.surface,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  mesh.add(new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color: edge })));
  return mesh;
};

const place = (object: Object3D, x: number, y: number, z: number) => {
  object.position.set(x, y, z);
  return object;
};

const ring = (color: number): LineLoop => {
  const points: number[][] = [];
  for (let step = 0; step < 48; step += 1) {
    const angle = (step / 48) * Math.PI * 2;
    points.push([Math.cos(angle) * SELECTION_RING_RADIUS_M, 0.01, Math.sin(angle) * SELECTION_RING_RADIUS_M]);
  }
  return loop(points, color);
};

/** One camera, person or microphone, standing at the item position (y = 0) and turned by its rotation. */
export const createItemObject = (item: StudioPlanItem, colors: StudioPlanColors, createLabel: CreateLabel): Group => {
  const group = new Group();
  const edge = item.selected ? colors.accent : colors.onSurface;
  group.userData.studioRef = { kind: item.kind, id: item.id } satisfies StudioRef;
  group.position.set(item.position.x, 0, item.position.z);

  if (item.kind === 'camera') {
    group.rotation.y = yawFromRotationDeg(item.rotationDeg);
    group.add(place(solidBox(0.3, 0.2, 0.2, colors, edge), 0, item.height, 0));
    group.add(place(solidBox(0.08, 0.08, 0.08, colors, edge), 0.19, item.height, 0));
    const foot = (angle: number) => [Math.cos(angle) * 0.3, 0, Math.sin(angle) * 0.3];
    const top = [0, item.height - 0.1, 0];
    group.add(
      segments(
        [top, foot(0.5), top, foot(0.5 + 2.094), top, foot(0.5 + 4.189)],
        item.selected ? colors.accent : colors.onSurfaceDim,
      ),
    );
    group.add(place(createLabel(item.label), 0, item.height + 0.1 + LABEL_GAP_M, 0));
    if (item.selected) {
      group.add(ring(colors.accent));
      const handle = solidBox(0.12, 0.12, 0.12, colors, colors.accent);
      handle.userData.studioHandle = { cameraId: item.id };
      group.add(place(handle, HANDLE_DISTANCE_M, 0.06, 0));
    }
  } else if (item.kind === 'person') {
    group.rotation.y = yawFromRotationDeg(item.rotationDeg);
    group.add(place(solidBox(0.5, 1.2, 0.35, colors, edge), 0, 0.6, 0));
    group.add(place(solidBox(0.28, 0.28, 0.28, colors, edge), 0, 1.34, 0));
    group.add(
      segments(
        [
          [0, 0.01, 0],
          [0.4, 0.01, 0],
        ],
        colors.onSurfaceDim,
      ),
    );
    group.add(place(createLabel(item.label), 0, 1.48 + LABEL_GAP_M, 0));
    if (item.selected) {
      group.add(ring(colors.accent));
    }
  } else {
    group.add(place(solidBox(0.1, 0.1, 0.1, colors, edge), 0, MIC_HEIGHT_M, 0));
    group.add(
      segments(
        [
          [0, 0, 0],
          [0, MIC_HEIGHT_M - 0.05, 0],
        ],
        colors.onSurfaceDim,
      ),
    );
    group.add(place(createLabel(item.label), 0, MIC_HEIGHT_M + 0.05 + LABEL_GAP_M, 0));
    if (item.selected) {
      group.add(ring(colors.accent));
    }
  }
  return group;
};

/** Room box: the floor in the dim colour, walls and ceiling in the line colour. */
export const createRoomObject = (room: StudioRoom, colors: StudioPlanColors): Group => {
  const { width: w, depth: d } = room;
  const h = ROOM_HEIGHT_M;
  const group = new Group();
  group.add(
    loop(
      [
        [0, 0, 0],
        [w, 0, 0],
        [w, 0, d],
        [0, 0, d],
      ],
      colors.onSurfaceDim,
    ),
  );
  const walls: number[][] = [
    [0, h, 0],
    [w, h, 0],
    [w, h, 0],
    [w, h, d],
    [w, h, d],
    [0, h, d],
    [0, h, d],
    [0, h, 0],
    [0, 0, 0],
    [0, h, 0],
    [w, 0, 0],
    [w, h, 0],
    [w, 0, d],
    [w, h, d],
    [0, 0, d],
    [0, h, d],
  ];
  group.add(segments(walls, colors.line));
  return group;
};

export const createGridObject = (room: StudioRoom, colors: StudioPlanColors): LineSegments =>
  segments(
    gridSegments(room).flatMap(([a, b]) => [
      [a.x, 0.005, a.z],
      [b.x, 0.005, b.z],
    ]),
    colors.line,
  );

/** Dashed floor triangle of a camera cone. */
export const createConeObject = (
  cone: [FloorPoint, FloorPoint, FloorPoint],
  selected: boolean,
  colors: StudioPlanColors,
): Line => {
  const [apex, a, b] = cone;
  const geometry = new BufferGeometry().setFromPoints(
    [apex, a, b, apex].map((point) => new Vector3(point.x, 0.01, point.z)),
  );
  const line = new Line(
    geometry,
    new LineDashedMaterial({
      color: selected ? colors.accent : colors.onSurfaceDim,
      dashSize: 0.1,
      gapSize: 0.08,
    }),
  );
  line.computeLineDistances();
  return line;
};
