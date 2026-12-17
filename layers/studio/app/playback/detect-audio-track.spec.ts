import { describe, expect, it } from 'vitest';

import { detectAudioTrack } from './detect-audio-track';

const bytes = (...parts: (number[] | Uint8Array)[]) => Uint8Array.from(parts.flatMap((part) => [...part]));
const text = (value: string) => [...value].map((char) => char.charCodeAt(0));
const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

const box = (type: string, ...children: (number[] | Uint8Array)[]) => {
  const body = bytes(...children);
  return bytes(u32(8 + body.length), text(type), body);
};

const hdlr = (handler: string) => box('hdlr', u32(0), u32(0), text(handler), new Array(12).fill(0));
const trak = (handler: string) => box('trak', box('mdia', hdlr(handler)));

const mp4 = (tracks: string[], options: { moovLast?: boolean; mdatBytes?: number } = {}) => {
  const ftyp = box('ftyp', text('isom'), u32(0));
  const mdat = box('mdat', new Uint8Array(options.mdatBytes ?? 16));
  const moov = box('moov', box('mvhd', new Array(20).fill(0)), ...tracks.map(trak));
  return new Blob([options.moovLast ? bytes(ftyp, mdat, moov) : bytes(ftyp, moov, mdat)]);
};

const vint = (value: number) => [0x80 | value];
/** An element with a four-byte size, as the cluster of a real file has. */
const element = (id: number[], ...children: (number[] | Uint8Array)[]) => {
  const body = bytes(...children);
  return bytes(
    id,
    [0x10 | ((body.length >> 24) & 15), (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255],
    body,
  );
};
const small = (id: number[], ...children: (number[] | Uint8Array)[]) => {
  const body = bytes(...children);
  return bytes(id, vint(body.length), body);
};

const webm = (trackTypes: number[], clusterBytes = 32) => {
  const ebml = small([0x1a, 0x45, 0xdf, 0xa3], small([0x42, 0x82], text('webm')));
  const entries = trackTypes.map((type) => small([0xae], small([0xd7], [1]), small([0x83], [type])));
  const tracks = small([0x16, 0x54, 0xae, 0x6b], ...entries);
  const info = small([0x15, 0x49, 0xa9, 0x66], small([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]));
  const cluster = element([0x1f, 0x43, 0xb6, 0x75], new Uint8Array(clusterBytes));
  const segmentBody = bytes(info, tracks, cluster);
  // A segment of unknown size, as a live encoder writes it.
  return new Blob([bytes(ebml, [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], segmentBody)]);
};

describe('detectAudioTrack', () => {
  it('finds a sound track in an MP4', async () => {
    expect(await detectAudioTrack(mp4(['vide', 'soun']))).toBe('yes');
  });

  it('says no for an MP4 with only a picture', async () => {
    expect(await detectAudioTrack(mp4(['vide']))).toBe('no');
  });

  it('finds moov at the end, behind a large mdat', async () => {
    const found = await detectAudioTrack(mp4(['vide', 'soun'], { moovLast: true, mdatBytes: 600 * 1024 }));
    expect(found).toBe('yes');
    expect(await detectAudioTrack(mp4(['vide'], { moovLast: true, mdatBytes: 600 * 1024 }))).toBe('no');
  });

  it('finds a sound track in a WebM, and none when there are only pictures', async () => {
    expect(await detectAudioTrack(webm([1, 2]))).toBe('yes');
    expect(await detectAudioTrack(webm([1]))).toBe('no');
  });

  it('says unknown for what it cannot read', async () => {
    expect(await detectAudioTrack(new Blob([bytes(text('GIF89a'), [0, 0, 0, 0])]))).toBe('unknown');
    expect(await detectAudioTrack(new Blob([]))).toBe('unknown');
    expect(await detectAudioTrack(new Blob([bytes(u32(8), text('ftyp'), u32(16), text('moov'))]))).toBe('unknown');
  });
});
