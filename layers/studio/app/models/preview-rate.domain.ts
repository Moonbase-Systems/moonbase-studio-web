/** Editor preview of a Bridge source. Not the capture clock and not Program Output. */
export const PREVIEW_FRAME_RATES = [15, 30, 60] as const;

export type PreviewFrameRate = (typeof PREVIEW_FRAME_RATES)[number];

/** `null` follows the project, and never asks Bridge for more than the standard 30. */
export type PreviewFrameRateSetting = PreviewFrameRate | null;

export const isPreviewFrameRate = (value: unknown): value is PreviewFrameRate =>
  value === 15 || value === 30 || value === 60;

/**
 * Automatic preview rate. 60 is only a manual choice: a 30 and a 60 program both preview at 30,
 * and a rate above 60 does not raise the preview.
 */
export const automaticPreviewFrameRate = (programFrameRate: number): PreviewFrameRate => {
  if (Number.isFinite(programFrameRate) && programFrameRate > 0 && programFrameRate < 22.5) {
    return 15;
  }
  return 30;
};

/** Manual choice wins. Changing the program rate does not replace it. */
export const effectivePreviewFrameRate = (
  stored: PreviewFrameRateSetting | undefined,
  programFrameRate: number,
): PreviewFrameRate => (isPreviewFrameRate(stored) ? stored : automaticPreviewFrameRate(programFrameRate));
