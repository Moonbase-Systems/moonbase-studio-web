import { describe, expect, it } from 'vitest';

import { handFilmChannels } from './film-steering';

const films = [
  { channelId: 'c1', sourceIds: ['s1'] },
  { channelId: 'c2', sourceIds: ['s2'] },
];

describe('handFilmChannels', () => {
  it('steers the films Bridge plays with their position, and releases the others', () => {
    const calls: [string, number | null][] = [];
    handFilmChannels({
      films,
      current: new Set(['c1']),
      next: new Set(['c1']),
      positions: new Map([
        ['c1', 4210],
        ['c2', 99],
      ]),
      steer: (sourceId, positionMs) => calls.push([sourceId, positionMs]),
      publish: () => {
        throw new Error('nothing changed');
      },
    });
    expect(calls).toEqual([
      ['s1', 4210],
      ['s2', null],
    ]);
  });

  it('releases a film that Bridge plays without a position', () => {
    const calls: [string, number | null][] = [];
    handFilmChannels({
      films,
      current: new Set(['c1']),
      next: new Set(['c1']),
      positions: new Map([['c1', undefined]]),
      steer: (sourceId, positionMs) => calls.push([sourceId, positionMs]),
      publish: () => undefined,
    });
    expect(calls[0]).toEqual(['s1', null]);
  });

  it('gives the rate back before the browser may unmute its copy', () => {
    const log: string[] = [];
    handFilmChannels({
      films,
      current: new Set(['c1']),
      next: new Set(),
      positions: null,
      steer: (sourceId, positionMs) => log.push(`steer ${sourceId} ${positionMs}`),
      publish: () => log.push('publish'),
    });
    expect(log).toEqual(['steer s1 null', 'steer s2 null', 'publish']);
  });

  it('leaves a film that Bridge plays alone when no new reading came', () => {
    const calls: string[] = [];
    handFilmChannels({
      films,
      current: new Set(['c1']),
      next: new Set(['c1']),
      positions: null,
      steer: (sourceId) => calls.push(sourceId),
      publish: () => undefined,
    });
    expect(calls).toEqual(['s2']);
  });
});
