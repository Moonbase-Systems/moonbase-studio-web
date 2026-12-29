import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createProgramFonts } from './program-fonts';

/** Files that arrive, or fail, when the test says so. */
const fakeSource = () => {
  const asked = new Map<string, { arrive: () => void; fail: () => void }>();
  return {
    asked,
    load: (font: string) =>
      new Promise<readonly unknown[]>((resolve, reject) => {
        asked.set(font, { arrive: () => resolve([{}]), fail: () => reject(new Error('network')) });
      }),
  };
};

const text = (fontFamily: string, fontWeight: string | number, fontStyle: 'normal' | 'italic' = 'normal') => ({
  fontFamily,
  fontWeight,
  fontStyle,
});

describe('program fonts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const setup = () => {
    const source = fakeSource();
    const fonts = createProgramFonts(() => source);
    const done = vi.fn();
    void fonts.load(5000).then(done);
    return { source, fonts, done };
  };

  it('asks once for all eight files and waits for the last one', async () => {
    const { source, fonts, done } = setup();
    void fonts.load(5000);
    expect(source.asked.size).toBe(8);

    const files = [...source.asked.values()];
    files.slice(1).forEach((file) => file.arrive());
    await vi.advanceTimersByTimeAsync(0);
    expect(done).not.toHaveBeenCalled();

    files[0]!.arrive();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toHaveBeenCalledOnce();
  });

  it('knows which file a text needs', async () => {
    const { source, fonts } = setup();
    source.asked.get('normal 700 16px Inter')!.arrive();
    await vi.advanceTimersByTimeAsync(0);

    expect(fonts.isReady(text('Inter', 700))).toBe(true);
    expect(fonts.isReady(text('Inter', '600'))).toBe(true);
    expect(fonts.isReady(text('Inter', 'bold'))).toBe(true);
    expect(fonts.isReady(text('Inter', 500))).toBe(false);
    expect(fonts.isReady(text('Inter', 700, 'italic'))).toBe(false);
    expect(fonts.isReady(text('Roboto', 700))).toBe(false);
    expect(fonts.isReady(text('Arial', 700))).toBe(true);
  });

  it('stops waiting when the time is up and still takes a late file', async () => {
    const { source, fonts, done } = setup();
    await vi.advanceTimersByTimeAsync(4999);
    expect(done).not.toHaveBeenCalled();
    expect(fonts.settled.value).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledOnce();
    expect(fonts.settled.value).toBe(true);
    expect(fonts.isReady(text('Inter', 400))).toBe(false);

    const before = fonts.revision.value;
    source.asked.get('normal 400 16px Inter')!.arrive();
    await vi.advanceTimersByTimeAsync(0);
    expect(fonts.isReady(text('Inter', 400))).toBe(true);
    expect(fonts.revision.value).toBe(before + 1);
  });

  it('does not wait for a file that failed', async () => {
    const { source, fonts, done } = setup();
    [...source.asked.values()].forEach((file, index) => (index === 0 ? file.fail() : file.arrive()));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toHaveBeenCalledOnce();
    expect(fonts.isReady(text('Inter', 400))).toBe(false);
    expect(fonts.isReady(text('Roboto', 400))).toBe(true);
  });
});
