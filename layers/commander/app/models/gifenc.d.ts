/** The part of `gifenc` that Studio uses. The package has no types. */
declare module 'gifenc' {
  export type GifColor = [number, number, number];
  export type GifEncoder = {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: {
        palette?: GifColor[];
        /** In milliseconds. */
        delay?: number;
        /** 0: for ever, -1: once. */
        repeat?: number;
        transparent?: boolean;
        transparentIndex?: number;
        dispose?: number;
      },
    ): void;
    finish(): void;
    bytes(): Uint8Array<ArrayBuffer>;
  };
  export function GIFEncoder(): GifEncoder;
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, colors: number, options?: object): GifColor[];
  export function applyPalette(rgba: Uint8Array | Uint8ClampedArray, palette: GifColor[]): Uint8Array;
}
