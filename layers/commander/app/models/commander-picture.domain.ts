/** Side of the screen of a deck key, in pixels. */
export const KEY_SIDE = 128;

/** The nine pictures of a page share the memory of the deck, so one of them stays well under the limit of a file. */
export const PICTURE_BYTES = 512 * 1024;

/** Bytes a second between `core` and a deck without its own cable. The cable of the deck is faster. */
const BUS_BYTES_PER_SECOND = 9000;

/** The longest time a file takes on its way to the deck. */
export const sendSeconds = (bytes: number): number => Math.max(1, Math.round(bytes / BUS_BYTES_PER_SECOND));

/** A picture in the memory of the deck. */
export type CommanderKeyFile = {
  /** First 8 bytes of SHA-256 of the content, as hexadecimal text. The same picture is kept once. */
  id: string;
  format: 'jpeg' | 'gif';
  name: string;
  length: number;
};

export type CommanderStorage = { files: CommanderKeyFile[]; freeBytes: number };

/** A picture with its content, as Studio made it. */
export type CommanderPicture = CommanderKeyFile & { content: Uint8Array<ArrayBuffer> };

export const pictureOf = async (
  format: CommanderKeyFile['format'],
  name: string,
  content: Uint8Array<ArrayBuffer>,
): Promise<CommanderPicture> => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
  const id = Array.from(digest.subarray(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { id, format, name, length: content.length, content };
};
