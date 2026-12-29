/** Place of an anchor in the window, in CSS pixels. */
export type TourRect = { x: number; y: number; width: number; height: number };

export type TourAnchorTarget<E = Element> = { element: E; rect: TourRect };

/** What the anchor search needs from the page. */
export type TourAnchorPage<E = Element> = {
  /** Elements with this `data-tour`, in document order. */
  find: (anchor: string) => E[];
  /** The rectangle of an element the user can see, `null` for one that is hidden or has no size. */
  visibleRect: (element: E) => TourRect | null;
  /** Calls back when something was added, removed, shown, hidden or moved. */
  observePage: (onChange: () => void) => () => void;
  /** Calls back when one of the elements changes its size, also to nothing. */
  observeSize: (elements: readonly E[], onChange: () => void) => () => void;
  /** Runs the callback once, before the next paint. */
  nextFrame: (callback: () => void) => () => void;
};

const sameTarget = <E>(one: TourAnchorTarget<E> | null, other: TourAnchorTarget<E> | null): boolean =>
  one === other ||
  (one !== null &&
    other !== null &&
    one.element === other.element &&
    one.rect.x === other.rect.x &&
    one.rect.y === other.rect.y &&
    one.rect.width === other.rect.width &&
    one.rect.height === other.rect.height);

const sameElements = <E>(one: readonly E[], other: readonly E[]): boolean =>
  one.length === other.length && one.every((element, index) => element === other[index]);

/**
 * Follows the element of the anchors, given from the most wanted one: the first one the user can see. Calls `onChange` at once and then
 * only when the element or its rectangle is another one. `null`: there is no such element now, and it
 * may still come. Returns the way to stop.
 */
export const followTourAnchor = <E>(
  anchors: readonly string[],
  page: TourAnchorPage<E>,
  onChange: (target: TourAnchorTarget<E> | null) => void,
): (() => void) => {
  let shown: TourAnchorTarget<E> | null = null;
  let observed: E[] = [];
  let stopSizes: (() => void) | null = null;
  let cancelFrame: (() => void) | null = null;

  const locate = (): TourAnchorTarget<E> | null => {
    const elements = anchors.flatMap((anchor) => page.find(anchor));
    // The hidden ones are observed too: getting a size is how they appear.
    if (!sameElements(elements, observed)) {
      stopSizes?.();
      observed = elements;
      stopSizes = elements.length > 0 ? page.observeSize(elements, schedule) : null;
    }
    for (const element of elements) {
      const rect = page.visibleRect(element);
      if (rect) {
        return { element, rect };
      }
    }
    return null;
  };

  const update = (): void => {
    cancelFrame = null;
    const next = locate();
    if (!sameTarget(shown, next)) {
      shown = next;
      onChange(next);
    }
  };

  /** Many changes in one frame are one search. */
  function schedule(): void {
    cancelFrame ??= page.nextFrame(update);
  }

  const stopPage = page.observePage(schedule);
  shown = locate();
  onChange(shown);

  return () => {
    stopPage();
    stopSizes?.();
    cancelFrame?.();
    cancelFrame = null;
  };
};
