import type { SourceId } from '../ids.domain';
import type { SourceMetadata } from '../source.domain';

export type ScreenCaptureTarget = 'display' | 'window';

export type ScreenSourceSettings = {
  captureTarget?: ScreenCaptureTarget;
  /**
   * Title of the window when the operator picked it (`captureTarget: 'window'`). Bridge finds the
   * window again by it after the application restarted, and shows nothing when it is unsure.
   */
  windowTitle?: string;
};

export type ScreenSource = {
  id: SourceId;
  name: string;
  type: 'screen';
  displayId?: string;
  /** Capture resolution, when the chosen display or window reports one. */
  width?: number;
  height?: number;
  settings?: ScreenSourceSettings;
  metadata?: SourceMetadata;
};
