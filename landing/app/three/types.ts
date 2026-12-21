/* Contract between the stage and its scenes. Types only, so Vue components may import it. */
import type { Scene } from 'three';

import type { LandingSceneId } from '../constants/scenes';
import type { SceneProgressKey } from '../models/motion.domain';
import type { StageDebug } from '../utils/stage-debug';

/** `viewport`: one canvas fixed over the page. `anchor`: the canvas sits inside the hero. */
export type StageMode = 'viewport' | 'anchor';
export type StageQuality = 'high' | 'medium' | 'low';

/** CSS px from the canvas corner. */
export type StageRect = { x: number; y: number; width: number; height: number };

/** 0..1, sRGB, no conversion. */
export type Rgb = readonly [number, number, number];

export type StagePalette = Record<'accent' | 'accentDim' | 'onSurface' | 'line' | 'raised' | 'surface', Rgb>;

export type StageAssets = {
  /** 6 numbers per segment. */
  rocketSegments: Int16Array;
  palette: StagePalette;
};

export type StageFrame = {
  /** Seconds. */
  time: number;
  delta: number;
  /** Canvas, CSS px. */
  width: number;
  height: number;
  scrollY: number;
  mode: StageMode;
  quality: StageQuality;
  /** -1..1, zero without a mouse. */
  pointer: { x: number; y: number };
  progress: (key: SceneProgressKey) => number;
  anchor: (id: LandingSceneId) => StageRect | null;
  /** The `[data-scene-rocket]` element inside the anchor. */
  rocket: (id: LandingSceneId) => StageRect | null;
};

export interface LandingScene {
  readonly id: LandingSceneId;
  readonly root: Scene;
  isActive(frame: StageFrame): boolean;
  update(frame: StageFrame): void;
  /** Scissor rectangle; null = whole canvas. */
  clip?(frame: StageFrame): StageRect | null;
  dispose(): void;
}

export type LandingSceneFactory = (assets: StageAssets) => LandingScene;

export type LandingStageHandle = { dispose(): void };

export type LandingStageOptions = {
  host: HTMLElement;
  mode: StageMode;
  debug: StageDebug;
  onUnavailable: () => void;
};
