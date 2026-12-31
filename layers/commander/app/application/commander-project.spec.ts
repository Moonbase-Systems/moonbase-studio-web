import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildDemoProject, type DemoProject } from '../../../studio/app/application/demo-project';
import type { CommanderProfile, CommanderResult } from '../models/commander-profile.domain';
import { createCommanderProject } from './commander-project';

const demo = () =>
  buildDemoProject({
    kind: 'demo',
    hasFader: false,
    texts: {
      name: 'Demo',
      scenes: { talk: 'A', presentation: 'B', guest: 'C', pause: 'D' },
      tracks: { microphone: 'M', music: 'N', guest: 'G' },
      jingle: 'J',
      effect: 'E',
      slide: { title: 'T', points: 'P' },
      backSoon: 'S',
    },
    ctx: { generateId: () => crypto.randomUUID(), now: () => new Date().toISOString() },
  });

describe('project for the Commander', () => {
  let opening: (project: DemoProject | null) => void;
  let onAir: boolean;
  let lendAnswer: CommanderResult;
  let steering: CommanderProfile | null;
  let told: string[];
  const close = vi.fn();
  let project: ReturnType<typeof createCommanderProject>;

  beforeEach(() => {
    onAir = false;
    lendAnswer = { ok: true, value: undefined };
    steering = null;
    told = [];
    close.mockClear();
    project = createCommanderProject({
      open: () => new Promise((resolve) => (opening = resolve)),
      close,
      onAir: () => onAir,
      modules: () => [],
      tell: (kind, phase) => told.push(`${kind} ${phase}`),
      parameterName: (parameter) => parameter,
      lend: () => Promise.resolve(lendAnswer),
      onLent: (profile) => (steering = profile),
    });
  });

  const start = async () => {
    const begun = project.handle({ kind: 'demo', open: true });
    opening(demo());
    await begun;
  };

  it('answers at once, lends the profile after the project is open, and gives everything back', async () => {
    const begun = project.handle({ kind: 'demo', open: true });
    expect(told).toEqual(['demo opening']);
    expect(steering).toBeNull();
    opening(demo());
    await begun;
    expect(told).toEqual(['demo opening', 'demo ready']);
    expect(steering).not.toBeNull();
    await project.handle({ kind: 'demo', open: false });
    expect(told.at(-1)).toBe('demo closed');
    expect(steering).toBeNull();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('answers a repeated request with its state and the profile again', async () => {
    const begun = project.handle({ kind: 'demo', open: true });
    await project.handle({ kind: 'demo', open: true });
    expect(told).toEqual(['demo opening', 'demo opening']);
    opening(demo());
    await begun;
    const before = steering!.revision;
    await project.handle({ kind: 'demo', open: true });
    expect(told.at(-1)).toBe('demo ready');
    expect(steering!.revision).not.toBe(before);
    expect(close).not.toHaveBeenCalled();
  });

  it('refuses on air, and when the project does not open', async () => {
    onAir = true;
    await project.handle({ kind: 'demo', open: true });
    onAir = false;
    const begun = project.handle({ kind: 'demo', open: true });
    opening(null);
    await begun;
    expect(told).toEqual(['demo refused', 'demo opening', 'demo refused']);
  });

  it('forgets a project that opens after the end', async () => {
    const begun = project.handle({ kind: 'demo', open: true });
    await project.handle({ kind: 'demo', open: false });
    opening(demo());
    await begun;
    expect(told).toEqual(['demo opening', 'demo closed']);
    expect(steering).toBeNull();
  });

  it('ends when the device does not take the profile, and without a word when the cable is gone', async () => {
    lendAnswer = { ok: false, reason: 'not-allowed' };
    await start();
    expect(told.at(-1)).toBe('demo closed');
    lendAnswer = { ok: true, value: undefined };
    await start();
    told = [];
    project.lost();
    project.end();
    expect([told, steering, close.mock.calls.length]).toEqual([[], null, 2]);
  });
});
