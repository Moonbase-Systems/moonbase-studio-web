/** Content type of a raw part: tight RGBA rows, size in `X-Moonbase-Width` / `X-Moonbase-Height`. */
export const RGBA_PART_TYPE = 'application/x-moonbase-rgba';

/** One part of a `multipart/x-mixed-replace` body (a JPEG or raw RGBA), plus the headers Bridge adds. */
export type MjpegFrame = {
  /** `image/jpeg` or {@link RGBA_PART_TYPE}. A part without the header is a JPEG. */
  contentType: string;
  /** Picture size, when Bridge sent it. Raw parts always carry it. */
  width: number | null;
  height: number | null;
  seq: number | null;
  /** Capture time on the Bridge clock, nanoseconds. */
  capturedNs: bigint | null;
  /** When the small picture was ready, on the same clock. */
  readyNs: bigint | null;
  /** `gpu` or `cpu`, when Bridge says which path scaled the picture. */
  path: string | null;
  bytes: Uint8Array;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const HEADER_END = encoder.encode('\r\n\r\n');

/** Pulls complete JPEG parts out of `buffer`. The remainder is the unfinished tail. */
export function consumeMjpeg(buffer: Uint8Array): { rest: Uint8Array; frames: MjpegFrame[] } {
  const frames: MjpegFrame[] = [];
  let rest = buffer;
  while (rest.length > 0) {
    const headerEnd = findBytes(rest, HEADER_END);
    if (headerEnd < 0) {
      break;
    }
    const head = decoder.decode(rest.subarray(0, headerEnd));
    const length = headerNumber(head, 'content-length');
    if (length === null) {
      break;
    }
    const bodyStart = headerEnd + HEADER_END.length;
    if (rest.length < bodyStart + length) {
      break;
    }
    frames.push(partOf(head, rest.slice(bodyStart, bodyStart + length)));
    let next = bodyStart + length;
    if (rest[next] === 13 && rest[next + 1] === 10) {
      next += 2;
    }
    rest = rest.subarray(next);
  }
  return { rest: rest.slice(), frames };
}

const partOf = (head: string, bytes: Uint8Array): MjpegFrame => ({
  contentType: (headerText(head, 'content-type') ?? 'image/jpeg').toLowerCase(),
  width: headerNumber(head, 'x-moonbase-width'),
  height: headerNumber(head, 'x-moonbase-height'),
  seq: headerNumber(head, 'x-moonbase-seq'),
  capturedNs: headerBig(head, 'x-moonbase-captured-ns'),
  readyNs: headerBig(head, 'x-moonbase-ready-ns'),
  path: headerText(head, 'x-moonbase-path'),
  bytes,
});

/** Longest part header Bridge writes is far below this. More means the stream is not ours. */
const HEADER_LIMIT = 4096;

/**
 * Reads parts as chunks arrive, without joining the whole buffer again for every chunk. The body
 * of a part is written once into a buffer of its `Content-Length`, which matters for raw RGBA
 * parts of 2 MB that arrive in many small chunks.
 */
export class MultipartReader {
  private head = new Uint8Array(0);
  private body: Uint8Array | null = null;
  private filled = 0;
  private bodyHead = '';
  /** Bytes still to skip after a body (the CRLF before the next boundary). */
  private skip = 0;

  /** Feeds one chunk. Returns the parts it completed, oldest first. Throws on a broken stream. */
  push(chunk: Uint8Array): MjpegFrame[] {
    const done: MjpegFrame[] = [];
    let offset = 0;
    while (offset < chunk.length) {
      if (this.skip > 0) {
        const byte = chunk[offset];
        if (byte === 13 || byte === 10) {
          this.skip -= 1;
          offset += 1;
        } else {
          this.skip = 0;
        }
        continue;
      }
      if (this.body) {
        const take = Math.min(this.body.length - this.filled, chunk.length - offset);
        this.body.set(chunk.subarray(offset, offset + take), this.filled);
        this.filled += take;
        offset += take;
        if (this.filled === this.body.length) {
          done.push(partOf(this.bodyHead, this.body));
          this.body = null;
          this.filled = 0;
          this.skip = 2;
        }
        continue;
      }
      // Header: small, so joining here is cheap.
      const joined = new Uint8Array(this.head.length + chunk.length - offset);
      joined.set(this.head, 0);
      joined.set(chunk.subarray(offset), this.head.length);
      const end = findBytes(joined, HEADER_END);
      if (end < 0) {
        if (joined.length > HEADER_LIMIT) {
          throw new Error('preview part header too long');
        }
        this.head = joined;
        return done;
      }
      const head = decoder.decode(joined.subarray(0, end));
      const length = headerNumber(head, 'content-length');
      if (length === null || length < 0) {
        throw new Error('preview part without Content-Length');
      }
      const consumedFromChunk = end + HEADER_END.length - this.head.length;
      this.head = new Uint8Array(0);
      offset += consumedFromChunk;
      this.bodyHead = head;
      this.body = new Uint8Array(length);
      this.filled = 0;
      if (length === 0) {
        done.push(partOf(head, this.body));
        this.body = null;
        this.skip = 2;
      }
    }
    return done;
  }
}

function findBytes(haystack: Uint8Array, needle: Uint8Array): number {
  if (needle.length === 0 || haystack.length < needle.length) {
    return -1;
  }
  for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    let matches = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return index;
    }
  }
  return -1;
}

function headerText(head: string, name: string): string | null {
  const line = head.split('\r\n').find((entry) => entry.toLowerCase().startsWith(`${name}:`));
  if (!line) {
    return null;
  }
  const value = line.slice(line.indexOf(':') + 1).trim();
  return value.length > 0 ? value : null;
}

function headerNumber(head: string, name: string): number | null {
  const text = headerText(head, name);
  if (!text) {
    return null;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function headerBig(head: string, name: string): bigint | null {
  const text = headerText(head, name);
  if (!text || !/^\d+$/.test(text)) {
    return null;
  }
  return BigInt(text);
}
