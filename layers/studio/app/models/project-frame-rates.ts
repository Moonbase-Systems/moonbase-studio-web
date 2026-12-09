import { browserCaptureFrameRate } from './capture-rate.domain';
import { outputFrame } from './output-profile.domain';
import { effectivePreviewFrameRate } from './preview-rate.domain';
import type { Project } from './project.domain';

/** Source preview rate of a project: the operator's 15/30/60, or Auto. Bridge MJPEG asks for it. */
export const sourcePreviewFrameRate = (project: Project | null | undefined): number =>
  effectivePreviewFrameRate(project?.settings.preview?.frameRate, outputFrame(project ?? null).frameRate);

/** Rate of browser screen and camera captures for a project. See {@link browserCaptureFrameRate}. */
export const sourceCaptureFrameRate = (project: Project | null | undefined): number =>
  browserCaptureFrameRate(sourcePreviewFrameRate(project), outputFrame(project ?? null).frameRate);
