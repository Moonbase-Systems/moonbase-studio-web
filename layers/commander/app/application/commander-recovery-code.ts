/** The recovery code as the device shows it: two groups of four digits. */
const GROUP = 4;
const DIGITS = 2 * GROUP;
const EMPTY = '____-____';

const digitsOf = (text: string) => text.replace(/\D/g, '');
/** The dash comes with the fourth digit, so nobody types it. */
const written = (digits: string) =>
  digits.length < GROUP ? digits : `${digits.slice(0, GROUP)}-${digits.slice(GROUP)}`;
const placeAfter = (count: number) => (count < GROUP ? count : count + 1);

export const isRecoveryCode = (text: string) => digitsOf(text).length === DIGITS;

/** What the field still shows behind the typed digits. The dash is in its place from the start. */
export const recoveryCodeRest = (text: string) => EMPTY.slice(text.length);

/** The field after a change by the person: `text` with the caret at `caret`, before it `before`. */
export function editRecoveryCode(before: string, text: string, caret: number, forward = false) {
  let digits = digitsOf(text);
  let count = digitsOf(text.slice(0, caret)).length;
  if (digits.length > DIGITS && isRecoveryCode(before)) {
    // No room: the last digits must not fall off without a word.
    return { text: before, caret: placeAfter(Math.max(0, count - (digits.length - DIGITS))) };
  }
  if (digits === digitsOf(before) && before.includes('-') && !text.includes('-') && text.length < before.length) {
    // Only the dash was deleted. It is not a character of the person, so the digit beside it goes.
    const at = forward ? GROUP : GROUP - 1;
    digits = digits.slice(0, at) + digits.slice(at + 1);
    count = at;
  }
  digits = digits.slice(0, DIGITS);
  return { text: written(digits), caret: placeAfter(Math.min(count, digits.length)) };
}
