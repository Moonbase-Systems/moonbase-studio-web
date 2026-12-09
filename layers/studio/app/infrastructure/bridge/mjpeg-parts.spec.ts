import { describe, expect, it } from 'vitest';

import { consumeMjpeg, MultipartReader, RGBA_PART_TYPE } from './mjpeg-parts';

const text = (value: string) => new TextEncoder().encode(value);

describe('mjpeg parts', () => {
  it('keeps an unfinished part and reads the clock headers of a finished one', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    const head = text(
      `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\nX-Moonbase-Seq: 7\r\nX-Moonbase-Captured-Ns: 1000\r\nX-Moonbase-Ready-Ns: 2500\r\nX-Moonbase-Path: gpu\r\n\r\n`,
    );
    const partial = consumeMjpeg(head);
    expect(partial.frames).toHaveLength(0);

    const whole = new Uint8Array(head.length + jpeg.length + 2);
    whole.set(head, 0);
    whole.set(jpeg, head.length);
    whole.set(text('\r\n'), head.length + jpeg.length);
    const done = consumeMjpeg(whole);
    expect(done.frames).toHaveLength(1);
    expect(done.frames[0]?.seq).toBe(7);
    expect(done.frames[0]?.capturedNs).toBe(1000n);
    expect(done.frames[0]?.readyNs).toBe(2500n);
    expect(done.frames[0]?.path).toBe('gpu');
    expect(done.frames[0]?.bytes).toEqual(jpeg);
    expect(done.rest).toHaveLength(0);
  });

  it('returns only the newest complete part when two arrive together', () => {
    const one = part(1, [1]);
    const two = part(2, [2, 2]);
    const both = new Uint8Array(one.length + two.length);
    both.set(one, 0);
    both.set(two, one.length);
    const parsed = consumeMjpeg(both);
    expect(parsed.frames.map((frame) => frame.seq)).toEqual([1, 2]);
  });
});

function part(seq: number, bytes: number[]): Uint8Array {
  const body = Uint8Array.from(bytes);
  const head = text(
    `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${body.length}\r\nX-Moonbase-Seq: ${seq}\r\n\r\n`,
  );
  const out = new Uint8Array(head.length + body.length + 2);
  out.set(head, 0);
  out.set(body, head.length);
  out.set(text('\r\n'), head.length + body.length);
  return out;
}

describe('MultipartReader', () => {
  const part = (headers: string, body: Uint8Array): Uint8Array => {
    const head = text(`--frame\r\n${headers}Content-Length: ${body.length}\r\n\r\n`);
    const whole = new Uint8Array(head.length + body.length + 2);
    whole.set(head, 0);
    whole.set(body, head.length);
    whole.set(text('\r\n'), head.length + body.length);
    return whole;
  };

  it('assembles a raw part that arrives one byte at a time', () => {
    const pixels = Uint8Array.from({ length: 2 * 2 * 4 }, (_, index) => index);
    const bytes = part(
      'Content-Type: application/x-moonbase-rgba\r\nX-Moonbase-Width: 2\r\nX-Moonbase-Height: 2\r\nX-Moonbase-Seq: 3\r\n',
      pixels,
    );
    const reader = new MultipartReader();
    const frames = [];
    for (const byte of bytes) {
      frames.push(...reader.push(Uint8Array.of(byte)));
    }
    expect(frames).toHaveLength(1);
    expect(frames[0]?.contentType).toBe(RGBA_PART_TYPE);
    expect(frames[0]?.width).toBe(2);
    expect(frames[0]?.height).toBe(2);
    expect(frames[0]?.seq).toBe(3);
    expect(frames[0]?.bytes).toEqual(pixels);
  });

  it('reads several parts from one chunk and a JPEG without a size', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    const first = part('Content-Type: image/jpeg\r\n', jpeg);
    const second = part('Content-Type: image/jpeg\r\nX-Moonbase-Seq: 9\r\n', jpeg);
    const both = new Uint8Array(first.length + second.length);
    both.set(first, 0);
    both.set(second, first.length);
    const frames = new MultipartReader().push(both);
    expect(frames.map((frame) => frame.contentType)).toEqual(['image/jpeg', 'image/jpeg']);
    expect(frames[1]?.seq).toBe(9);
    expect(frames[0]?.width).toBeNull();
  });
});
