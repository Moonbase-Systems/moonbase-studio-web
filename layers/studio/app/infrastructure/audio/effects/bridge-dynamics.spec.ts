import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { bridgeDynamics } from './bridge-dynamics';

/** `UPDATE_BRIDGE_FIXTURES=1` (set by `pnpm bridge:fixtures`) writes into the sibling Bridge checkout. */
const outDir = fileURLToPath(
  new URL('../../../../../../../moonbase-bridge/crates/bridge-audio/tests/goldens/', import.meta.url),
);

describe('Bridge audio dynamics goldens', () => {
  const dynamics = bridgeDynamics();

  it('is the same on every run', () => {
    expect(JSON.stringify(bridgeDynamics())).toBe(JSON.stringify(dynamics));
  });

  it('holds the gate open for the hold time, then releases towards the range', () => {
    const [step] = dynamics.gate;
    const gains = step!.gains;
    expect(gains[0]).toBeGreaterThan(0.999);
    // The signal opens at frame 2400 and stays open until 4800; the hold runs on to 8640.
    expect(gains[Math.floor(8000 / dynamics.every)]).toBeGreaterThan(0.99);
    expect(gains.at(-1)).toBeLessThan(0.1);
  });

  it('cuts the limiter gain at once on a peak and releases afterwards', () => {
    const [step] = dynamics.limiter;
    const peak = step!.gains[Math.ceil(2400 / dynamics.every)]!;
    expect(peak).toBeLessThan(0.5);
    expect(step!.gains.at(-1)).toBeGreaterThan(peak);
  });

  it.runIf(process.env.UPDATE_BRIDGE_FIXTURES)('writes audio-dynamics.json for Bridge', () => {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(`${outDir}audio-dynamics.json`, `${JSON.stringify(dynamics)}\n`);
  });
});
