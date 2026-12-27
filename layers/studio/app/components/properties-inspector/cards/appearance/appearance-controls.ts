/** Label and field grid of the appearance card, the same column for the layer and its effects. */
export const appearanceGridClass =
  'grid w-full grid-cols-[13.2rem_minmax(0,1fr)] items-center gap-x-xxx-sm gap-y-xxx-sm';

/** Whether a pointer went down on the drag handle of a scrub field, not in its text. */
export const scrubHandlePressed = (event: PointerEvent): boolean =>
  event.button === 0 && event.target instanceof Element && event.target.closest('button') !== null;

/** `BaseScrubField` drops a comma, so "1,5" would read as 15: type a point for it. */
export const commaAsDecimalPoint = (event: Event): void => {
  const { data } = event as InputEvent;
  const input = event.target;
  if (data !== ',' || !(input instanceof HTMLInputElement)) {
    return;
  }
  event.preventDefault();
  input.setRangeText('.', input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

/** A `.cube` file of the project, as the LUT field offers it. */
export type LutFileChoice = {
  id: string;
  name: string;
  /** The project names it, but this session does not have its bytes. */
  missing: boolean;
};
