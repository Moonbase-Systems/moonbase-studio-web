import type { SourceError, WindowInfo } from '../models/bridge/contract.generated';
import type { ScreenSource } from '../models/source.domain';

/** Every window id Bridge hands out starts with this (`window:{exe}:{class}:{hwnd}`). */
export const BRIDGE_WINDOW_PREFIX = 'window:';

/** A window Bridge listed, ready for the picker. */
export type BridgeWindowChoice = {
  id: string;
  title: string;
  app: string;
  width: number;
  height: number;
};

/** The windows of the last `windows.listed`, in Bridge's order (front to back). */
export const bridgeWindows = (list: readonly WindowInfo[] | null): BridgeWindowChoice[] =>
  (list ?? []).map((window) => ({
    id: window.id,
    title: window.title,
    app: window.app,
    width: window.width,
    height: window.height,
  }));

/** `{exe}:{class}` of a window id: what stays the same when the application restarts. */
const programOf = (id: string): string | null => {
  if (!id.startsWith(BRIDGE_WINDOW_PREFIX)) {
    return null;
  }
  const rest = id.slice(BRIDGE_WINDOW_PREFIX.length);
  const end = rest.lastIndexOf(':');
  return end > 0 ? rest.slice(0, end).toLowerCase() : null;
};

/**
 * Whether `choice` is the window `source` follows: the same id, or, after the application
 * restarted, the same program and class with the saved title.
 */
export const isCurrentWindow = (choice: BridgeWindowChoice, source: ScreenSource | null): boolean => {
  if (!source?.displayId || source.settings?.captureTarget !== 'window') {
    return false;
  }
  if (choice.id === source.displayId) {
    return true;
  }
  const program = programOf(choice.id);
  return program !== null && program === programOf(source.displayId) && choice.title === source.settings.windowTitle;
};

/** Why Bridge shows no window for a window source: several match (`ambiguous`), or none (`lost`). */
export type WindowSourceProblem = 'ambiguous' | 'lost';

export const windowSourceProblem = (
  source: ScreenSource | null,
  sourceErrors: Readonly<Record<string, SourceError>>,
): WindowSourceProblem | null => {
  if (!source || source.settings?.captureTarget !== 'window') {
    return null;
  }
  switch (sourceErrors[source.id]?.code) {
    case 'window_ambiguous':
      return 'ambiguous';
    case 'device_lost':
      return 'lost';
    default:
      return null;
  }
};

/** Name for a source that captures `choice`: its title, or the program when it has none. */
export const windowChoiceName = (choice: BridgeWindowChoice): string =>
  (choice.title.trim() || choice.app).slice(0, 128);
