import { z } from 'zod';

import { STREAM_LIMITS, STREAM_SERVICES } from '../models/stream-output.domain';

/**
 * `settings.output` pieces (FR-02).
 *
 * The address may be empty or not RTMP yet: the operator is still typing it. Bridge refuses
 * `stream.start` with `stream_not_configured`, and Studio says so before that
 * (`application/stream-settings.ts`).
 */
export const streamDestinationSchema = z.object({
  service: z.enum(STREAM_SERVICES),
  url: z.string().max(STREAM_LIMITS.urlMaxLength),
  streamKey: z.string().max(STREAM_LIMITS.keyMaxLength),
});

export const streamVideoBitrateSchema = z
  .number()
  .int()
  .min(STREAM_LIMITS.videoBitrateKbps.min)
  .max(STREAM_LIMITS.videoBitrateKbps.max);

export const streamAudioBitrateSchema = z
  .number()
  .int()
  .min(STREAM_LIMITS.audioBitrateKbps.min)
  .max(STREAM_LIMITS.audioBitrateKbps.max);

export const keyframeIntervalSchema = z
  .number()
  .finite()
  .min(STREAM_LIMITS.keyframeIntervalSec.min)
  .max(STREAM_LIMITS.keyframeIntervalSec.max);

export const streamVideoSchema = z.object({
  bitrateKbps: streamVideoBitrateSchema,
  encoder: z.string().min(1).max(64),
  keyframeIntervalSec: keyframeIntervalSchema,
});

export const streamAudioSchema = z.object({
  bitrateKbps: streamAudioBitrateSchema,
});
