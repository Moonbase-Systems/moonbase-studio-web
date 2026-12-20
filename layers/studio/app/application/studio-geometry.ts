import type { FloorPoint, StudioCamera, StudioPerson, StudioRoom, VirtualStudio } from '../models/studio.domain';

/**
 * Floor geometry of the studio plan. Origin (0, 0) is a room corner, x runs to `room.width`,
 * z to `room.depth`. An angle of 0 degrees looks toward +x and 90 toward +z, so the direction
 * is (cos, sin) in the (x, z) plane. No Three.js here: the same rule lives in tests.
 */
export const MIN_VIEW_DISTANCE_M = 0.1;
export const ANGLE_EPSILON_DEG = 1e-6;

type Cone = Pick<StudioCamera, 'position' | 'rotationDeg' | 'fovDeg'>;

const RAD = Math.PI / 180;

/** Degrees in [0, 360). Not a number gives 0. */
export const normalizeDeg = (deg: number): number => {
  if (!Number.isFinite(deg)) {
    return 0;
  }
  return ((deg % 360) + 360) % 360;
};

export const headingDeg = (from: FloorPoint, to: FloorPoint): number =>
  normalizeDeg(Math.atan2(to.z - from.z, to.x - from.x) / RAD);

/** Smallest difference between two directions, in [0, 180]. */
export const angleBetweenDeg = (a: number, b: number): number => {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return Math.min(diff, 360 - diff);
};

export const isInCone = (camera: Cone, point: FloorPoint): boolean => {
  const distance = Math.hypot(point.x - camera.position.x, point.z - camera.position.z);
  if (distance <= MIN_VIEW_DISTANCE_M) {
    return false;
  }
  return (
    angleBetweenDeg(headingDeg(camera.position, point), camera.rotationDeg) <= camera.fovDeg / 2 + ANGLE_EPSILON_DEG
  );
};

/** Ids of the people inside the cone, in `people` order. */
export const peopleInView = (camera: Cone, people: StudioPerson[]): string[] =>
  people.filter((person) => isInCone(camera, person.position)).map((person) => person.id);

/** Fills `personIds` of the `auto` cameras from their cones. Manual cameras stay. The input is not changed. */
export const refreshAutoTargets = (studio: VirtualStudio): VirtualStudio => ({
  ...studio,
  cameras: studio.cameras.map((camera) =>
    camera.target.mode === 'auto'
      ? { ...camera, target: { mode: 'auto', personIds: peopleInView(camera, studio.people) } }
      : camera,
  ),
});

export const clampToRoom = (point: FloorPoint, room: StudioRoom): FloorPoint => ({
  x: Math.min(Math.max(point.x, 0), room.width),
  z: Math.min(Math.max(point.z, 0), room.depth),
});

/** Nearest multiple of `step`, in [0, 360). */
export const snapDeg = (deg: number, step: number): number => normalizeDeg(Math.round(deg / step) * step);

const AXIS_EPSILON = 1e-9;

/** How far a ray from `origin` goes before it leaves the room. `null` when the origin is outside. */
export const rayExitDistance = (origin: FloorPoint, dirDeg: number, room: StudioRoom): number | null => {
  if (origin.x < 0 || origin.x > room.width || origin.z < 0 || origin.z > room.depth) {
    return null;
  }
  const dx = Math.cos(dirDeg * RAD);
  const dz = Math.sin(dirDeg * RAD);
  let distance = Number.POSITIVE_INFINITY;
  if (dx > AXIS_EPSILON) {
    distance = Math.min(distance, (room.width - origin.x) / dx);
  } else if (dx < -AXIS_EPSILON) {
    distance = Math.min(distance, -origin.x / dx);
  }
  if (dz > AXIS_EPSILON) {
    distance = Math.min(distance, (room.depth - origin.z) / dz);
  } else if (dz < -AXIS_EPSILON) {
    distance = Math.min(distance, -origin.z / dz);
  }
  return Math.max(distance, 0) + 0;
};

/** Camera position and the two edge points of its cone on the floor, cut at the room walls. */
export const coneFloorTriangle = (camera: Cone, room: StudioRoom): [FloorPoint, FloorPoint, FloorPoint] => {
  const half = camera.fovDeg / 2;
  const edge = (deg: number): FloorPoint => {
    const length = rayExitDistance(camera.position, deg, room) ?? Math.max(room.width, room.depth);
    return {
      x: camera.position.x + Math.cos(deg * RAD) * length,
      z: camera.position.z + Math.sin(deg * RAD) * length,
    };
  };
  return [{ ...camera.position }, edge(camera.rotationDeg - half), edge(camera.rotationDeg + half)];
};

/** Where a ray meets the floor (y = 0). `null` when it does not point down. */
export const floorPointFromRay = (
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
): FloorPoint | null => {
  if (dir.y >= 0) {
    return null;
  }
  const t = -origin.y / dir.y;
  return { x: origin.x + t * dir.x + 0, z: origin.z + t * dir.z + 0 };
};

/** Orthographic bounds around the room centre that fit the room plus a margin into the aspect ratio. */
export const topViewFrustum = (
  room: StudioRoom,
  aspect: number,
  marginM: number,
): { left: number; right: number; top: number; bottom: number } => {
  const contentWidth = room.width + 2 * marginM;
  const contentDepth = room.depth + 2 * marginM;
  const halfHeight = aspect > contentWidth / contentDepth ? contentDepth / 2 : contentWidth / 2 / aspect;
  const halfWidth = halfHeight * aspect;
  return { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight };
};

/** The plan's 0.6 / 0.75 / 1.0 offsets frame the room too tightly: it is looked at from 1.4 times as far. */
const PERSPECTIVE_DISTANCE_FACTOR = 1.4;

/** Start pose of the perspective view: from the front left, above, looking at the room centre. */
export const perspectivePose = (
  room: StudioRoom,
): { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } } => {
  const size = Math.max(room.width, room.depth) * PERSPECTIVE_DISTANCE_FACTOR;
  const target = { x: room.width / 2, y: 0, z: room.depth / 2 };
  return {
    position: { x: target.x - 0.6 * size, y: 0.75 * size, z: target.z + 1.0 * size },
    target,
  };
};
