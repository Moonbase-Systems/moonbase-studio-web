import type { AudioTrackPresence } from '../models/audio.domain';

/**
 * Whether an MP4 or WebM file has a sound track, from its boxes or elements and nothing else. It
 * reads small pieces of the file, so a long clip is no cost. `unknown` (a format it does not know,
 * a damaged file) is treated as "has sound" by the caller.
 */

const MAX_STEPS = 20_000;
/** A `moov` or `Tracks` larger than this is not read: the answer is `unknown`. */
const MAX_HEADER_BYTES = 64 * 1024 * 1024;

const readRange = async (blob: Blob, start: number, length: number): Promise<Uint8Array> =>
  new Uint8Array(await blob.slice(start, Math.min(blob.size, start + length)).arrayBuffer());

const ascii = (bytes: Uint8Array, offset: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(offset, offset + length));

const uint32 = (bytes: Uint8Array, offset: number): number =>
  (bytes[offset] ?? 0) * 0x1000000 +
  (((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0));

const MP4_CONTAINERS = new Set(['moov', 'trak', 'mdia']);

/** Looks for a `hdlr` of type `soun` inside `bytes`, walking `moov`, `trak` and `mdia`. */
const mp4HasSoundHandler = (bytes: Uint8Array, start: number, end: number, depth: number): boolean => {
  let offset = start;
  while (offset + 8 <= end && depth < 8) {
    let size = uint32(bytes, offset);
    const type = ascii(bytes, offset + 4, 4);
    let header = 8;
    if (size === 1) {
      size = uint32(bytes, offset + 8) * 0x100000000 + uint32(bytes, offset + 12);
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header) {
      return false;
    }
    const boxEnd = Math.min(end, offset + size);
    if (type === 'hdlr' && boxEnd - offset >= header + 12 && ascii(bytes, offset + header + 8, 4) === 'soun') {
      return true;
    }
    if (MP4_CONTAINERS.has(type) && mp4HasSoundHandler(bytes, offset + header, boxEnd, depth + 1)) {
      return true;
    }
    offset += size;
  }
  return false;
};

const detectMp4 = async (blob: Blob): Promise<AudioTrackPresence> => {
  let offset = 0;
  for (let step = 0; step < MAX_STEPS && offset + 8 <= blob.size; step += 1) {
    const head = await readRange(blob, offset, 16);
    let size = uint32(head, 0);
    const type = ascii(head, 4, 4);
    let header = 8;
    if (size === 1) {
      size = uint32(head, 8) * 0x100000000 + uint32(head, 12);
      header = 16;
    } else if (size === 0) {
      size = blob.size - offset;
    }
    if (size < header) {
      return 'unknown';
    }
    if (type === 'moov') {
      if (size > MAX_HEADER_BYTES) {
        return 'unknown';
      }
      const moov = await readRange(blob, offset, size);
      if (moov.length < size) {
        return 'unknown';
      }
      return mp4HasSoundHandler(moov, header, moov.length, 0) ? 'yes' : 'no';
    }
    offset += size;
  }
  return 'unknown';
};

const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACK_ENTRY = 0xae;
const ID_TRACK_TYPE = 0x83;

/** An EBML element id, with its marker bits, or null when the bytes do not start one. */
const readId = (bytes: Uint8Array, offset: number): { id: number; length: number } | null => {
  const first = bytes[offset];
  if (first === undefined || first === 0) {
    return null;
  }
  const length = Math.clz32(first) - 24 + 1;
  if (length > 4 || offset + length > bytes.length) {
    return null;
  }
  let id = 0;
  for (let index = 0; index < length; index += 1) {
    id = id * 256 + (bytes[offset + index] ?? 0);
  }
  return { id, length };
};

/** An EBML size. `size` is -1 for "unknown". */
const readSize = (bytes: Uint8Array, offset: number): { size: number; length: number } | null => {
  const first = bytes[offset];
  if (first === undefined || first === 0) {
    return null;
  }
  const length = Math.clz32(first) - 24 + 1;
  if (offset + length > bytes.length) {
    return null;
  }
  let value = first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let index = 1; index < length; index += 1) {
    const byte = bytes[offset + index] ?? 0;
    allOnes = allOnes && byte === 0xff;
    value = value * 256 + byte;
  }
  return { size: allOnes ? -1 : value, length };
};

/** Looks through the entries of a `Tracks` element for one of type 2 (audio). */
const webmTracksHaveAudio = (bytes: Uint8Array): boolean => {
  let offset = 0;
  while (offset < bytes.length) {
    const id = readId(bytes, offset);
    const size = id ? readSize(bytes, offset + id.length) : null;
    if (!id || !size || size.size < 0) {
      return false;
    }
    const body = offset + id.length + size.length;
    const end = Math.min(bytes.length, body + size.size);
    if (id.id === ID_TRACK_ENTRY) {
      let inner = body;
      while (inner < end) {
        const innerId = readId(bytes, inner);
        const innerSize = innerId ? readSize(bytes, inner + innerId.length) : null;
        if (!innerId || !innerSize || innerSize.size < 0) {
          break;
        }
        const innerBody = inner + innerId.length + innerSize.length;
        if (innerId.id === ID_TRACK_TYPE && bytes[innerBody] === 2) {
          return true;
        }
        inner = innerBody + innerSize.size;
      }
    }
    offset = end;
  }
  return false;
};

const detectWebm = async (blob: Blob): Promise<AudioTrackPresence> => {
  const head = await readRange(blob, 0, 16);
  const ebml = readId(head, 0);
  const ebmlSize = ebml ? readSize(head, ebml.length) : null;
  if (!ebml || ebml.id !== ID_EBML || !ebmlSize || ebmlSize.size < 0) {
    return 'unknown';
  }
  let offset = ebml.length + ebmlSize.length + ebmlSize.size;
  const segmentHead = await readRange(blob, offset, 16);
  const segment = readId(segmentHead, 0);
  const segmentSize = segment ? readSize(segmentHead, segment.length) : null;
  if (!segment || segment.id !== ID_SEGMENT || !segmentSize) {
    return 'unknown';
  }
  offset += segment.length + segmentSize.length;
  for (let step = 0; step < MAX_STEPS && offset + 2 <= blob.size; step += 1) {
    const bytes = await readRange(blob, offset, 16);
    const id = readId(bytes, 0);
    const size = id ? readSize(bytes, id.length) : null;
    if (!id || !size || size.size < 0) {
      return 'unknown';
    }
    if (id.id === ID_TRACKS) {
      if (size.size > MAX_HEADER_BYTES) {
        return 'unknown';
      }
      const tracks = await readRange(blob, offset + id.length + size.length, size.size);
      if (tracks.length < size.size) {
        return 'unknown';
      }
      return webmTracksHaveAudio(tracks) ? 'yes' : 'no';
    }
    offset += id.length + size.length + size.size;
  }
  return 'unknown';
};

export const detectAudioTrack = async (blob: Blob): Promise<AudioTrackPresence> => {
  try {
    const head = await readRange(blob, 0, 12);
    if (head.length >= 8 && ascii(head, 4, 4) === 'ftyp') {
      return await detectMp4(blob);
    }
    if (uint32(head, 0) === ID_EBML) {
      return await detectWebm(blob);
    }
  } catch {
    return 'unknown';
  }
  return 'unknown';
};
