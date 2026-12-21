import type { SceneEntryTransition, sceneEntryTransition } from './commands/scene-commands';

/** Fade lengths the scene menu offers, in ms. */
export const FADE_PRESETS_MS = [300, 500, 1000] as const;

export type SceneTransitionChoice = {
  /** Stable key for lists and radio values. */
  key: string;
  choice: SceneEntryTransition;
  checked: boolean;
};

/**
 * What the Transition submenu of a scene lists: Cut, the preset fades, and a fade of another
 * length when the document has one. A type the menu cannot set (`other`) checks nothing.
 */
export const sceneTransitionChoices = (current: ReturnType<typeof sceneEntryTransition>): SceneTransitionChoice[] => {
  const lengths: number[] = [...FADE_PRESETS_MS];
  if (current.kind === 'fade' && !lengths.includes(current.durationMs)) {
    lengths.push(current.durationMs);
  }
  return [
    { key: 'cut', choice: { kind: 'cut' }, checked: current.kind === 'cut' },
    ...lengths.map((durationMs) => ({
      key: `fade-${durationMs}`,
      choice: { kind: 'fade', durationMs } as const,
      checked: current.kind === 'fade' && current.durationMs === durationMs,
    })),
  ];
};
