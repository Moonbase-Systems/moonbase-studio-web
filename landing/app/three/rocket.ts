/* The hologram of the Saturn V. Still a stub with the final signature: it draws nothing. */
import { Group, type Object3D } from 'three';

import type { RocketPose } from '../utils/rocket-pose';
import type { Rgb, StageAssets } from './types';

export type Offset3 = readonly [number, number, number];

export type RocketStyle = { front: Rgb; back: Rgb; scan: Rgb; outline?: Rgb; width: number };

export type RocketObject = {
  /** Height 1, engines at the origin, y up. */
  readonly object: Object3D;
  setPose(pose: RocketPose): void;
  /** One offset per group of ROCKET_GROUPS, in model units. */
  setStageOffsets(offsets: readonly [Offset3, Offset3, Offset3, Offset3]): void;
  /** 0..1, draws the lines from the bottom. */
  setReveal(value: number): void;
  /** Height of the scan band, or null without one. */
  setScan(value: number | null): void;
  setViewport(width: number, height: number): void;
  dispose(): void;
};

export const createRocket = (_assets: StageAssets, _style: RocketStyle): RocketObject => ({
  object: new Group(),
  setPose: () => {},
  setStageOffsets: () => {},
  setReveal: () => {},
  setScan: () => {},
  setViewport: () => {},
  dispose: () => {},
});
