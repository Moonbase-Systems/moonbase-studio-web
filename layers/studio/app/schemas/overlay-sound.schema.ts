import { z } from 'zod';

import {
  createDefaultOverlayBus,
  OVERLAY_FADER_DB_MAX,
  OVERLAY_FADER_DB_MIN,
  OVERLAY_PLAYBACK_RATE_MAX,
  OVERLAY_PLAYBACK_RATE_MIN,
  OVERLAY_VOLUME_DB_MAX,
  OVERLAY_VOLUME_DB_MIN,
} from '../models/overlay-sound.domain';
import { audioEffectSchema } from './audio-effect.schema';

const idSchema = z.string().min(1);

const endAfterStart = (
  sound: { startTimeSec: number; endTimeSec?: number },
  ctx: { addIssue: (issue: { code: 'custom'; message: string; path: (string | number)[] }) => void },
) => {
  if (sound.endTimeSec !== undefined && sound.endTimeSec <= sound.startTimeSec) {
    ctx.addIssue({
      code: 'custom',
      message: 'endTimeSec must be after startTimeSec',
      path: ['endTimeSec'],
    });
  }
};

const overlaySoundObject = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(64),
  assetId: idSchema,
  volumeDb: z.number().min(OVERLAY_VOLUME_DB_MIN).max(OVERLAY_VOLUME_DB_MAX).default(0),
  muted: z.boolean().default(false),
  loop: z.boolean().default(false),
  startTimeSec: z.number().min(0).default(0),
  endTimeSec: z.number().min(0).optional(),
  playbackRate: z.number().min(OVERLAY_PLAYBACK_RATE_MIN).max(OVERLAY_PLAYBACK_RATE_MAX).default(1),
  restartPolicy: z.enum(['allow', 'restart']).default('allow'),
});

export const overlaySoundSchema = overlaySoundObject.superRefine(endAfterStart);

/**
 * Files from before the alert system went away may hold values that no longer exist. One voice
 * stays one voice, and everything else layers: "ignore" and a limit of one voice become
 * "restart", "queue" becomes "allow". Limits, cooldown and "enabled" are dropped as unknown keys.
 * Running it twice changes nothing.
 */
const storedOverlaySoundSchema = z.preprocess((value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }
  const raw = value as Record<string, unknown>;
  if (raw.restartPolicy === 'ignore' || raw.maxInstances === 1) {
    return { ...raw, restartPolicy: 'restart' };
  }
  if (raw.restartPolicy === 'queue') {
    return { ...raw, restartPolicy: 'allow' };
  }
  return value;
}, overlaySoundSchema);

export const overlayBusSchema = z.object({
  faderDb: z.number().min(OVERLAY_FADER_DB_MIN).max(OVERLAY_FADER_DB_MAX).default(0),
  muted: z.boolean().default(false),
  solo: z.boolean().default(false),
  monitoring: z.enum(['off', 'monitor', 'monitor-and-output']).default('off'),
  effects: z.array(audioEffectSchema).default([]),
  sceneChangePolicy: z.enum(['continue', 'stop-all-overlay-sounds']).default('continue'),
  sounds: z.array(storedOverlaySoundSchema).default([]),
});

/**
 * A format-3 file that never stored the bus still parses. Each miss gets a fresh object,
 * so one project cannot mutate the default shared with the next file.
 */
export const overlayBusFieldSchema = z.preprocess((value) => {
  if (value === null || value === undefined) {
    return createDefaultOverlayBus();
  }
  // "Stop this scene's sounds" did nothing for sounds played by hand, which have no scene.
  if (typeof value === 'object' && !Array.isArray(value) && 'sceneChangePolicy' in value) {
    return value.sceneChangePolicy === 'stop-scene-sounds' ? { ...value, sceneChangePolicy: 'continue' } : value;
  }
  return value;
}, overlayBusSchema);

export const overlaySoundDraftSchema = overlaySoundObject.omit({ id: true }).superRefine(endAfterStart);

export const overlayBusChangesSchema = z
  .object({
    faderDb: z.number().min(OVERLAY_FADER_DB_MIN).max(OVERLAY_FADER_DB_MAX).optional(),
    muted: z.boolean().optional(),
    solo: z.boolean().optional(),
    monitoring: z.enum(['off', 'monitor', 'monitor-and-output']).optional(),
    sceneChangePolicy: z.enum(['continue', 'stop-all-overlay-sounds']).optional(),
  })
  .strict();
