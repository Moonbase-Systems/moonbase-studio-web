/**
 * The shared `<video>` of a file is kept per source: two sources with one file have two elements,
 * so each has its own sound and its own channel.
 */
export const sharedFileVideoKey = (sourceId: string, url: string): string => `file:${sourceId}:${url}`;

/**
 * A video routed through the mixer is unmuted only when the audio context is running and the page
 * has had a click or key. Before that it stays muted and keeps playing, so its picture never waits
 * for a sound the browser would not let out.
 */
export const mayUnmuteVideo = (contextState: string, hasBeenActive: boolean | undefined): boolean =>
  contextState === 'running' && (hasBeenActive ?? true);
