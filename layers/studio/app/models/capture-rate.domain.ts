/** Project-wide ceiling for camera and screen capture. Independent of Program Output. */
export const CAPTURE_FRAME_RATES = [15, 30, 60] as const;

export type CaptureFrameRate = (typeof CAPTURE_FRAME_RATES)[number];

export const DEFAULT_CAPTURE_FRAME_RATE: CaptureFrameRate = 30;

export type CaptureSettings = {
  frameRate: CaptureFrameRate;
};

export const isCaptureFrameRate = (value: unknown): value is CaptureFrameRate =>
  value === 15 || value === 30 || value === 60;

/** Capture rate stored on the project. Missing or foreign values read as 30. */
export const captureFrameRateOf = (
  project: { settings?: { capture?: { frameRate?: number } | null } | null } | null | undefined,
): CaptureFrameRate => {
  const rate = project?.settings?.capture?.frameRate;
  return isCaptureFrameRate(rate) ? rate : DEFAULT_CAPTURE_FRAME_RATE;
};

/**
 * A camera that already names a frame rate in the document keeps that request.
 * Every other live source uses the project capture rate.
 */
export const requestedCaptureFrameRate = (
  source: { settings?: { frameRate?: number } | null } | null | undefined,
  projectRate: number,
): number => {
  const own = source?.settings?.frameRate;
  if (typeof own === 'number' && Number.isFinite(own) && own > 0) {
    return own;
  }
  return projectRate;
};

/**
 * Rate the browser asks of its own screen and camera captures (Studio without Bridge, and
 * cameras). It is not a separate setting: the source preview rate, raised to the program rate so
 * a local recording is never fed fewer frames than it writes, and never above 60.
 */
export const browserCaptureFrameRate = (previewFrameRate: number, programFrameRate: number): number => {
  const preview = Number.isFinite(previewFrameRate) && previewFrameRate > 0 ? previewFrameRate : 30;
  const program = Number.isFinite(programFrameRate) && programFrameRate > 0 ? Math.round(programFrameRate) : 30;
  return Math.min(60, Math.max(preview, program));
};
