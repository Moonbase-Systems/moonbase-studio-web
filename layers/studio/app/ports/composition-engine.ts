import type { ElementId } from '../models/ids.domain';
import type { Scene } from '../models/scene.domain';
import type { PortResult } from './result';

export type CompositionEngineError =
  | { kind: 'not-initialized' }
  | { kind: 'render-failed'; message: string }
  | { kind: 'io'; message: string };

export type CompositionViewport = {
  width: number;
  height: number;
};

/** Frames copied to the profile-sized output canvas. */
export type FrameDelivery = {
  deliveredFrames: number;
  firstDeliveredAt: number | null;
  lastDeliveredAt: number | null;
  width: number;
  height: number;
};

/** Creator-canvas pace. `achievedFps` is null while the canvas is idle. */
export type CreatorPace = {
  cap: number;
  achievedFps: number | null;
};

/**
 * Renders a scene composition independently of the Vue UI.
 * Implementations must not leak renderer types (e.g. PixiJS) into this contract.
 */
export type CompositionEngine = {
  initialize(viewport?: CompositionViewport): Promise<PortResult<void, CompositionEngineError>>;
  render(scene: Scene): Promise<PortResult<void, CompositionEngineError>>;
  resize?(viewport: CompositionViewport): Promise<PortResult<void, CompositionEngineError>>;
  /** Faintly shows the cropped-away picture and its full outline for one element; null hides it. */
  previewCrop?(elementId: ElementId | null): void;
  /** Profile-sized canvas. It is not part of the editor layout. */
  getOutputCanvas(): HTMLCanvasElement | null;
  /** While active, the output canvas is published on the program clock, not the creator clock. */
  setOutputCaptureActive(active: boolean): void;
  readFrameDelivery(): FrameDelivery;
  /** Cap and recent paint rate of the editor canvas. */
  readCreatorPace(): CreatorPace;
  dispose(): Promise<PortResult<void, CompositionEngineError>>;
};
