/**
 * The wanted scene must hold this long before it is sent, so a quick change of mind stays in Studio.
 * Not for a scene the director announced: the plugin filtered those already, and the notice is short.
 */
export const SCENE_PREVIEW_SETTLE_MS = 300;

/**
 * Shortest time between two `preview.setScene` commands. An announced scene does not wait it out after
 * "no preview": that command opens nothing, and it is sent a second after the scene before at the earliest,
 * so Bridge still opens at most one scene a second.
 */
export const SCENE_PREVIEW_INTERVAL_MS = 1000;

export type ScenePreviewStep = { kind: 'none' } | { kind: 'send' } | { kind: 'wait'; ms: number };

/** When to tell Bridge which scene to preview. `null` is "no preview". */
export const scenePreviewStep = (input: {
  wanted: string | null;
  /** `wanted` is the scene of a director announcement (`director.state.next`). */
  announced: boolean;
  /** The value Bridge last got from this tab, `undefined` when not known (nothing sent, or a new connection). */
  sent: string | null | undefined;
  sentAt: number | null;
  /** When `wanted` last changed. */
  changedAt: number;
  now: number;
}): ScenePreviewStep => {
  if (input.wanted === input.sent) {
    return { kind: 'none' };
  }
  const settled = input.changedAt + (input.announced ? 0 : SCENE_PREVIEW_SETTLE_MS);
  const afterOff = input.announced && input.sent === null;
  const spaced = input.sentAt === null || afterOff ? input.now : input.sentAt + SCENE_PREVIEW_INTERVAL_MS;
  const ms = Math.max(settled, spaced) - input.now;
  return ms > 0 ? { kind: 'wait', ms } : { kind: 'send' };
};
