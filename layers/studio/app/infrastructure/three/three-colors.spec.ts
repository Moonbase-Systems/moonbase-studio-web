import { describe, expect, it } from 'vitest';

import { rgbTripletToHex } from './three-colors';

describe('rgbTripletToHex', () => {
  it('reads the token format', () => {
    expect(rgbTripletToHex('34 255 134')).toBe(0x22ff86);
    expect(rgbTripletToHex('5 0 4')).toBe(0x050004);
    expect(rgbTripletToHex(' 255 255 255 ')).toBe(0xffffff);
  });

  it.each(['', 'red', '1 2', '256 0 0', '#22ff86', '1 2 3 4'])('gives null for %j', (value) => {
    expect(rgbTripletToHex(value)).toBeNull();
  });
});
