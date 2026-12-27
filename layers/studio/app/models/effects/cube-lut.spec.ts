import { describe, expect, it } from 'vitest';

import { parseCubeLut, sampleCubeLut } from './cube-lut';

const rows = (size: number, value: (r: number, g: number, b: number) => readonly number[]): string[] => {
  const out: string[] = [];
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        out.push(value(r / (size - 1), g / (size - 1), b / (size - 1)).join(' '));
      }
    }
  }
  return out;
};
const identity = rows(2, (r, g, b) => [r, g, b]);
const file = (header: string[], data: string[] = identity) => [...header, ...data].join('\n');

describe('parseCubeLut', () => {
  it('reads a table, red changing fastest, on the default domain', () => {
    const lut = parseCubeLut(file(['LUT_3D_SIZE 2']))!;
    expect(lut.size).toBe(2);
    expect(lut.domainMin).toEqual([0, 0, 0]);
    expect(lut.domainMax).toEqual([1, 1, 1]);
    expect([...lut.table.slice(0, 9)]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  });

  it('takes a title, comments, a domain, CRLF, a BOM and spare whitespace', () => {
    const text = `\uFEFF# made by hand\r\nTITLE "Two words"\r\n\r\n  LUT_3D_SIZE\t2  \r\nDOMAIN_MIN -0.5 0 0\r\nDOMAIN_MAX 1.5 2 1e0\r\n# data\r\n${identity.map((row) => `  ${row.replaceAll(' ', '   ')}  `).join('\r\n')}\r\n`;
    const lut = parseCubeLut(text)!;
    expect(lut.domainMin).toEqual([-0.5, 0, 0]);
    expect(lut.domainMax).toEqual([1.5, 2, 1]);
    expect(lut.table).toHaveLength(24);
  });

  it.each([
    ['empty text', ''],
    ['no size', file([])],
    ['a 1D LUT', 'LUT_1D_SIZE 2\n0 0 0\n1 1 1'],
    ['a 1D size beside a 3D one', file(['LUT_1D_SIZE 2', 'LUT_3D_SIZE 2'])],
    ['an unknown keyword', file(['LUT_3D_SIZE 2', 'LUT_IN_VIDEO_RANGE'])],
    ['a 1D input range', file(['LUT_3D_SIZE 2', 'LUT_1D_INPUT_RANGE 0 1'])],
    ['an input range beside DOMAIN_MIN', file(['LUT_3D_SIZE 2', 'LUT_3D_INPUT_RANGE 0 1', 'DOMAIN_MIN 0 0 0'])],
    ['an input range after DOMAIN_MAX', file(['LUT_3D_SIZE 2', 'DOMAIN_MAX 1 1 1', 'LUT_3D_INPUT_RANGE 0 1'])],
    ['an input range twice', file(['LUT_3D_SIZE 2', 'LUT_3D_INPUT_RANGE 0 1', 'LUT_3D_INPUT_RANGE 0 1'])],
    ['a short input range', file(['LUT_3D_SIZE 2', 'LUT_3D_INPUT_RANGE 1'])],
    ['an empty input range', file(['LUT_3D_SIZE 2', 'LUT_3D_INPUT_RANGE 1 1'])],
    ['a keyword twice', file(['LUT_3D_SIZE 2', 'LUT_3D_SIZE 2'])],
    ['a keyword after the data', `${file(['LUT_3D_SIZE 2'])}\nTITLE late`],
    ['a row too few', file(['LUT_3D_SIZE 2'], identity.slice(1))],
    ['a row too many', file(['LUT_3D_SIZE 2'], [...identity, '1 1 1'])],
    ['N below the range', file(['LUT_3D_SIZE 1'], ['0 0 0'])],
    ['N above the range', file(['LUT_3D_SIZE 66'])],
    ['a fractional N', file(['LUT_3D_SIZE 2.0'])],
    ['two numbers in a row', file(['LUT_3D_SIZE 2'], [...identity.slice(1), '1 1'])],
    ['four numbers in a row', file(['LUT_3D_SIZE 2'], [...identity.slice(1), '1 1 1 1'])],
    ['NaN', file(['LUT_3D_SIZE 2'], [...identity.slice(1), 'NaN 1 1'])],
    ['infinity', file(['LUT_3D_SIZE 2'], [...identity.slice(1), 'inf 1 1'])],
    ['an overflow', file(['LUT_3D_SIZE 2'], [...identity.slice(1), '1e99 1 1'])],
    ['a hex number', file(['LUT_3D_SIZE 2'], [...identity.slice(1), '0x1 1 1'])],
    ['an empty domain', file(['LUT_3D_SIZE 2', 'DOMAIN_MIN 0 1 0'])],
    ['a short domain', file(['LUT_3D_SIZE 2', 'DOMAIN_MAX 1 1'])],
  ])('refuses %s', (_name, text) => {
    expect(parseCubeLut(text)).toBeNull();
  });

  it('reads the input range of DaVinci Resolve as one domain for all channels', () => {
    const lut = parseCubeLut(file(['LUT_3D_SIZE 2', 'LUT_3D_INPUT_RANGE -0.25 1.5']))!;
    expect(lut.domainMin).toEqual([-0.25, -0.25, -0.25]);
    expect(lut.domainMax).toEqual([1.5, 1.5, 1.5]);
  });

  it('takes the largest size', () => {
    expect(
      parseCubeLut(
        file(
          ['LUT_3D_SIZE 65'],
          rows(65, (r, g, b) => [r, g, b]),
        ),
      )?.size,
    ).toBe(65);
  });
});

describe('sampleCubeLut', () => {
  // Each corner of the table has its own value, so a wrong row order shows.
  const lut = parseCubeLut(
    file(['LUT_3D_SIZE 2'], ['0 0 0', '1 0 0', '0 0.5 0', '1 1 0', '0 0 0.25', '1 0 1', '0 1 1', '0.5 0.5 0.5']),
  )!;

  it('returns the lattice points', () => {
    expect(sampleCubeLut(lut, [1, 0, 0])).toEqual([1, 0, 0]);
    expect(sampleCubeLut(lut, [0, 1, 0])).toEqual([0, 0.5, 0]);
    expect(sampleCubeLut(lut, [0, 0, 1])).toEqual([0, 0, 0.25]);
    expect(sampleCubeLut(lut, [1, 1, 1])).toEqual([0.5, 0.5, 0.5]);
  });

  it('interpolates on three axes', () => {
    // Halfway along red at g = b = 0.
    expect(sampleCubeLut(lut, [0.5, 0, 0])).toEqual([0.5, 0, 0]);
    // The middle is the mean of the eight corners: (3.5, 3, 2.75) / 8.
    expect(sampleCubeLut(lut, [0.5, 0.5, 0.5])).toEqual([0.4375, 0.375, 0.34375]);
    // r = 0.25, g = 1, b = 0: 0.75 * (0, 0.5, 0) + 0.25 * (1, 1, 0).
    expect(sampleCubeLut(lut, [0.25, 1, 0])).toEqual([0.25, 0.625, 0]);
  });

  it('maps the domain and clamps what is outside it', () => {
    const wide = parseCubeLut(file(['LUT_3D_SIZE 2', 'DOMAIN_MIN -1 -1 -1', 'DOMAIN_MAX 3 1 1']))!;
    expect(sampleCubeLut(wide, [0, 0, 0])).toEqual([0.25, 0.5, 0.5]);
    expect(sampleCubeLut(wide, [9, -9, 0])).toEqual([1, 0, 0.5]);
  });
});
