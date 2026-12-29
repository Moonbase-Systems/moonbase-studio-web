import { ref } from 'vue';

import type { TextElementSettings } from '../../models/scene-elements/text-element.domain';

type FaceSettings = Pick<TextElementSettings, 'fontFamily' | 'fontWeight' | 'fontStyle'>;
/** The part of `document.fonts` the loader needs. */
type FontSource = { load(font: string): Promise<readonly unknown[]> };

/** The families Studio serves itself. Any other family is the system's and needs no loading. */
const FAMILIES = ['Inter', 'Roboto'];

/**
 * How long the editor waits for the files, counted from the start of the boot screen. Its steps before the
 * first picture take over 3 s anyway. The eight files are 2 MB: on a link of 3 Mbit/s they came in 4.5 s.
 */
export const PROGRAM_FONTS_TIMEOUT_MS = 5000;

const faceKey = (family: string, bold: boolean, italic: boolean): string =>
  `${italic ? 'italic' : 'normal'} ${bold ? 700 : 400} 16px ${family}`;

const FACES = FAMILIES.flatMap((family) =>
  [false, true].flatMap((bold) => [false, true].map((italic) => faceKey(family, bold, italic))),
);

/** The browser takes the bold file for a weight above 500. */
const isBold = (weight: string | number): boolean => weight === 'bold' || Number(weight) > 500;

export const createProgramFonts = (source: () => FontSource) => {
  const loaded = new Set<string>();
  /** Grows with every file that arrives, so the canvas draws the text again with it. */
  const revision = ref(0);
  /** The wait of `load` is over: every file has settled or the time is up. */
  const settled = ref(false);
  let waiting: Promise<void> | null = null;

  const loadFace = async (face: string): Promise<void> => {
    try {
      const found = await source().load(face);
      if (found.length > 0) {
        loaded.add(face);
        revision.value += 1;
      }
    } catch (error) {
      console.warn(`[studio] Font file not loaded: ${face}`, error);
    }
  };

  return {
    revision,
    settled,

    /** Asks for every file once. Resolves when all have settled or the time is up; late files still count. */
    load: (timeoutMs = PROGRAM_FONTS_TIMEOUT_MS): Promise<void> => {
      waiting ??= new Promise((resolve) => {
        const settle = () => {
          settled.value = true;
          resolve();
        };
        const timer = setTimeout(settle, timeoutMs);
        void Promise.all(FACES.map(loadFace)).then(() => {
          clearTimeout(timer);
          settle();
        });
      });
      return waiting;
    },

    /** Whether text with these settings is measured and drawn with its own typeface. */
    isReady: (settings: FaceSettings): boolean =>
      !FAMILIES.includes(settings.fontFamily) ||
      loaded.has(faceKey(settings.fontFamily, isBold(settings.fontWeight), settings.fontStyle === 'italic')),
  };
};

export const programFonts = createProgramFonts(() => document.fonts);
