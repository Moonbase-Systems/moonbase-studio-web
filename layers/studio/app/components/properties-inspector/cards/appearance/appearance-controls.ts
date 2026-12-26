/** Label and field grid of the appearance card, the same column for the layer and its effects. */
export const appearanceGridClass =
  'grid w-full grid-cols-[13.2rem_minmax(0,1fr)] items-center gap-x-xxx-sm gap-y-xxx-sm';

/** Whether a pointer went down on the drag handle of a scrub field, not in its text. */
export const scrubHandlePressed = (event: PointerEvent): boolean =>
  event.button === 0 && event.target instanceof Element && event.target.closest('button') !== null;
