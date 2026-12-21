/* Facts about public/models/saturn-v.bin: int16, two points per line segment, height 1, y up. */
export const ROCKET_MODEL_URL = '/models/saturn-v.bin';

export const ROCKET_SEGMENTS = 2363;

/* Segment ranges in the file, from the bottom of the rocket to the top. */
export const ROCKET_GROUPS = [
  { id: 'stage-1', start: 0, count: 1487 },
  { id: 'stage-2', start: 1487, count: 248 },
  { id: 'stage-3', start: 1735, count: 120 },
  { id: 'spacecraft', start: 1855, count: 508 },
] as const;

/* Heights of the three separation planes, in model units. */
export const ROCKET_CUTS = [0.38392, 0.66112, 0.85886] as const;

export const ROCKET_NOZZLES = [
  { x: -0.03568, y: 0, z: -0.02574, radius: 0.01779 },
  { x: 0.02542, y: 0, z: -0.03504, radius: 0.01779 },
  { x: 0.03514, y: 0, z: 0.02564, radius: 0.01779 },
  { x: -0.00013, y: 0, z: 0.00009, radius: 0.01779 },
  { x: -0.02571, y: 0, z: 0.03505, radius: 0.01779 },
] as const;
