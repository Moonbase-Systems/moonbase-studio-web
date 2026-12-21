/* Where the rocket stands in the 3D stage. Pure functions, shared by every scene. */
import type { StageRect } from '../three/types';

export type RocketPose = {
  /** Engines, in scene units from the middle of the canvas, y up. */
  x: number;
  y: number;
  height: number;
  /** Angles in radians. */
  spin: number;
  tiltX: number;
  tiltZ: number;
};

export const STAGE_CAMERA_DISTANCE = 1800;

const IDLE_SPIN_SPEED = 0.25;

/** Vertical field of view, in degrees, that makes one unit at z = 0 one CSS pixel. */
export const stageFov = (height: number): number => (2 * Math.atan(height / 2 / STAGE_CAMERA_DISTANCE) * 180) / Math.PI;

/** The pose that fills a rectangle of the page, given in CSS pixels from the canvas corner. */
export const poseFromRect = (rect: StageRect, width: number, height: number): RocketPose => ({
  x: rect.x + rect.width / 2 - width / 2,
  y: height / 2 - (rect.y + rect.height),
  height: rect.height,
  spin: 0,
  tiltX: 0,
  tiltZ: 0,
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const mixPose = (a: RocketPose, b: RocketPose, t: number): RocketPose => ({
  x: mix(a.x, b.x, t),
  y: mix(a.y, b.y, t),
  height: mix(a.height, b.height, t),
  spin: mix(a.spin, b.spin, t),
  tiltX: mix(a.tiltX, b.tiltX, t),
  tiltZ: mix(a.tiltZ, b.tiltZ, t),
});

export const smoothstep = (t: number): number => {
  const clamped = Math.min(Math.max(t, 0), 1);
  return clamped * clamped * (3 - 2 * clamped);
};

/** Eases towards the target at the same pace whatever the frame rate; delta in seconds. */
export const damp = (current: number, target: number, lambda: number, delta: number): number =>
  target + (current - target) * Math.exp(-lambda * delta);

/** Every scene spins the rocket by the same clock, so it does not jump between them. */
export const idleSpin = (time: number): number => time * IDLE_SPIN_SPEED;
