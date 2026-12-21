import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PreviewWireFormat } from '../../models/preview-transport.domain';
import { type BridgePreviewFeed, createBridgePreviewFeed } from './bridge-preview-feed';

const text = (value: string) => new TextEncoder().encode(value);

/** One raw part of `width`×`height` RGBA pixels. */
const rawPart = (seq: number, width = 1, height = 1): Uint8Array => {
  const body = new Uint8Array(width * height * 4).fill(seq);
  const head = text(
    `--frame\r\nContent-Type: application/x-moonbase-rgba\r\nX-Moonbase-Width: ${width}\r\nX-Moonbase-Height: ${height}\r\nX-Moonbase-Seq: ${seq}\r\nContent-Length: ${body.length}\r\n\r\n`,
  );
  const whole = new Uint8Array(head.length + body.length + 2);
  whole.set(head, 0);
  whole.set(body, head.length);
  whole.set(text('\r\n'), head.length + body.length);
  return whole;
};

type Call = { url: string; signal: AbortSignal };

/** Answers each request with the next scripted response. A stream answer stays open until aborted. */
const scriptedFetch = (answers: (() => Response)[]) => {
  const calls: Call[] = [];
  const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), signal: init!.signal! });
    const answer = answers.shift();
    if (!answer) {
      return new Promise<Response>(() => undefined);
    }
    return Promise.resolve(answer());
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
};

/** A 200 stream that sends `parts` and stays open. */
const streaming =
  (...parts: Uint8Array[]) =>
  () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const part of parts) {
            controller.enqueue(part);
          }
        },
      }),
      { status: 200 },
    );

const status =
  (code: number, headers: Record<string, string> = {}) =>
  () =>
    new Response(null, { status: code, headers });

const url = (attempt: number, format: PreviewWireFormat) =>
  `/sources/s.${format === 'raw' ? 'rgba' : 'mjpeg'}?try=${attempt}`;

/** Lets pending promises and stream reads settle. */
const settle = async () => {
  for (let index = 0; index < 10; index += 1) {
    await Promise.resolve();
  }
};

describe('bridge preview feed', () => {
  let feed: BridgePreviewFeed | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    feed?.dispose();
    feed = null;
    vi.useRealTimers();
  });

  it('waits for setActive before it asks Bridge', async () => {
    const { calls, fetchImpl } = scriptedFetch([streaming(rawPart(1))]);
    feed = createBridgePreviewFeed({ url, format: 'raw', fetchImpl });
    await settle();
    expect(calls).toHaveLength(0);
    expect(feed.status()).toBe('idle');

    feed.setActive(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toContain('.rgba');
  });

  it('shows a raw part, then pauses without losing the picture or the id', async () => {
    const { calls, fetchImpl } = scriptedFetch([streaming(rawPart(4, 2, 1))]);
    feed = createBridgePreviewFeed({ url, format: 'raw', fetchImpl });
    const statuses: string[] = [];
    feed.subscribeStatus((value) => statuses.push(value));
    const id = feed.id;
    feed.setActive(true);
    await vi.advanceTimersByTimeAsync(0);

    expect(feed.status()).toBe('live');
    expect(feed.latest()).toMatchObject({ kind: 'rgba', seq: 4, width: 2, height: 1 });

    feed.setActive(false);
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(feed.status()).toBe('idle');
    expect(feed.latest()).toMatchObject({ seq: 4 });
    expect(feed.id).toBe(id);
    expect(statuses).toEqual(['connecting', 'live', 'idle']);

    await vi.advanceTimersByTimeAsync(20000);
    expect(calls).toHaveLength(1);
  });

  it('waits as long as a busy Bridge asks, plus a little jitter', async () => {
    const { calls, fetchImpl } = scriptedFetch([status(503, { 'Retry-After': '1' }), streaming(rawPart(1))]);
    feed = createBridgePreviewFeed({ url, format: 'raw', fetchImpl, random: () => 0.5 });
    feed.setActive(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(feed.status()).toBe('busy');

    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(251);
    expect(calls).toHaveLength(2);
    expect(feed.status()).toBe('live');
  });

  it('tries JPEG at once when raw is 404, and keeps it when JPEG shows a picture', async () => {
    const { calls, fetchImpl } = scriptedFetch([status(404), streaming(jpegPart())]);
    feed = createBridgePreviewFeed({ url, format: 'raw', fetchImpl });
    feed.setActive(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.map((call) => call.url.split('?')[0])).toEqual(['/sources/s.rgba', '/sources/s.mjpeg']);
    expect(feed.status()).toBe('live');
    expect(feed.stats()).toMatchObject({ transport: 'jpeg', fellBack: true });
  });

  it('reads a 404 on both formats as a missing source and asks for raw again later', async () => {
    const { calls, fetchImpl } = scriptedFetch([status(404), status(404), status(404)]);
    feed = createBridgePreviewFeed({ url, format: 'raw', fetchImpl });
    feed.setActive(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(feed.status()).toBe('missing');
    expect(feed.stats()).toMatchObject({ transport: 'raw', fellBack: false });
    expect(calls).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    // Raw first, and JPEG at once after its 404, as on the first try.
    expect(calls.slice(2).map((call) => call.url.split('?')[0])).toEqual(['/sources/s.rgba', '/sources/s.mjpeg']);
  });

  it('stops retrying once disposed', async () => {
    const { calls, fetchImpl } = scriptedFetch([status(503)]);
    feed = createBridgePreviewFeed({ url, format: 'raw', fetchImpl, random: () => 0 });
    feed.setActive(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(feed.status()).toBe('busy');
    feed.dispose();
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls).toHaveLength(1);
  });

  it('backs off on a refusal', async () => {
    const { calls, fetchImpl } = scriptedFetch([status(403), status(403)]);
    feed = createBridgePreviewFeed({ url, fetchImpl });
    feed.setActive(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(feed.status()).toBe('refused');
    await vi.advanceTimersByTimeAsync(9999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
  });
});

/** A JPEG part. Node cannot decode it, but a complete part is what proves the format. */
function jpegPart(): Uint8Array {
  const body = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const head = text(
    `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${body.length}\r\nX-Moonbase-Seq: 1\r\n\r\n`,
  );
  const whole = new Uint8Array(head.length + body.length + 2);
  whole.set(head, 0);
  whole.set(body, head.length);
  whole.set(text('\r\n'), head.length + body.length);
  return whole;
}
