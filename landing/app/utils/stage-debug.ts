/* Address parameters that only make screenshots of the 3D stage repeatable. */
import type { StageQuality } from '../three/types';

export type StageDebug = {
  /** `?landing-quality=`: forces a quality step, or turns the stage off. */
  quality?: StageQuality | 'off';
  /** `?landing-time=`: freezes the clock of the scenes, in seconds. */
  time?: number;
};

const QUALITIES = ['high', 'medium', 'low', 'off'] as const;

export const readStageDebug = (search: string): StageDebug => {
  const params = new URLSearchParams(search);
  const debug: StageDebug = {};

  const quality = QUALITIES.find((value) => value === params.get('landing-quality'));
  if (quality) debug.quality = quality;

  const time = params.get('landing-time');
  const seconds = Number(time);
  if (time?.trim() && Number.isFinite(seconds) && seconds >= 0) debug.time = seconds;

  return debug;
};
