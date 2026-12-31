import { describe, expect, it } from 'vitest';

import { placesOf, warningOf } from './commander-places';

describe('placesOf', () => {
  it('stands the modules around core and the inside of a Bay by its slots', () => {
    const at = (uid: string, edge: 'left' | 'right' | null, position: number, slot?: number) => ({
      uid,
      edge,
      position,
      bay: slot === undefined ? null : { uid: 'bay', slot },
    });
    const places = placesOf([
      at('core', null, 0),
      at('right', 'right', 1),
      at('b', 'left', 1, 1),
      at('a', 'left', 1, 0),
      at('bay', 'left', 1),
    ]);
    expect(places.map(({ module, inside }) => [module.uid, inside.map(({ uid }) => uid)])).toEqual([
      ['bay', ['a', 'b']],
      ['core', []],
      ['right', []],
    ]);
  });
});

describe('warningOf', () => {
  it('names the fault before the state, and is silent for a module that works', () => {
    expect(warningOf({ state: 'fault', fault: 'bay-fuse' })).toBe('commander.fault.bay-fuse');
    expect(warningOf({ state: 'updating', fault: null })).toBe('commander.moduleState.updating');
    expect(warningOf({ state: 'ready', fault: null })).toBeNull();
  });
});
