import { describe, expect, it, vi } from 'vitest';

import { followTourAnchor, type TourAnchorPage, type TourRect } from './tour-anchor';

type FakeElement = { name: string; rect: TourRect | null };

const rect = (x: number, width = 10): TourRect => ({ x, y: 0, width, height: 10 });

/** A page whose elements and changes the test controls. Frames run only when told. */
const fakePage = (elements: Record<string, FakeElement[]>) => {
  let pageChanged: (() => void) | null = null;
  let sizeChanged: (() => void) | null = null;
  let observed: readonly FakeElement[] = [];
  let frame: (() => void) | null = null;
  const nextFrame = vi.fn((callback: () => void) => {
    frame = callback;
    return () => {
      frame = null;
    };
  });
  const page: TourAnchorPage<FakeElement> = {
    find: (anchor) => [...(elements[anchor] ?? [])],
    visibleRect: (element) => element.rect,
    observePage: (onChange) => {
      pageChanged = onChange;
      return () => {
        pageChanged = null;
      };
    },
    observeSize: (next, onChange) => {
      observed = next;
      sizeChanged = onChange;
      return () => {
        observed = [];
        sizeChanged = null;
      };
    },
    nextFrame,
  };
  return {
    page,
    nextFrame,
    changePage: () => pageChanged?.(),
    changeSize: () => sizeChanged?.(),
    paint: () => {
      const run = frame;
      frame = null;
      run?.();
    },
    observed: () => observed.map((element) => element.name),
    active: () => pageChanged !== null || sizeChanged !== null || frame !== null,
  };
};

describe('following an anchor', () => {
  it('gives the element at once', () => {
    const first = { name: 'first', rect: rect(1) };
    const onChange = vi.fn();
    followTourAnchor(['list'], fakePage({ list: [first] }).page, onChange);
    expect(onChange.mock.calls).toEqual([[{ element: first, rect: rect(1) }]]);
  });

  it('gives nothing for a missing element, then finds it when it appears and loses it when it goes', () => {
    const elements: Record<string, FakeElement[]> = {};
    const fake = fakePage(elements);
    const onChange = vi.fn();
    followTourAnchor(['list'], fake.page, onChange);
    expect(onChange).toHaveBeenLastCalledWith(null);

    const late = { name: 'late', rect: rect(1) };
    elements.list = [late];
    fake.changePage();
    fake.paint();
    expect(onChange).toHaveBeenLastCalledWith({ element: late, rect: rect(1) });

    elements.list = [];
    fake.changePage();
    fake.paint();
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('stands on the second anchor only while the first cannot be seen', () => {
    const button = { name: 'button', rect: rect(1) };
    const list = { name: 'list', rect: null as TourRect | null };
    const fake = fakePage({ button: [button], list: [list] });
    const onChange = vi.fn();
    followTourAnchor(['list', 'button'], fake.page, onChange);
    expect(onChange).toHaveBeenLastCalledWith({ element: button, rect: rect(1) });

    list.rect = rect(7);
    fake.changeSize();
    fake.paint();
    expect(onChange).toHaveBeenLastCalledWith({ element: list, rect: rect(7) });

    list.rect = null;
    fake.changeSize();
    fake.paint();
    expect(onChange).toHaveBeenLastCalledWith({ element: button, rect: rect(1) });
  });

  it('takes the first element that can be seen', () => {
    const hidden = { name: 'hidden', rect: null as TourRect | null };
    const seen = { name: 'seen', rect: rect(5) };
    const fake = fakePage({ row: [hidden, seen] });
    const onChange = vi.fn();
    followTourAnchor(['row'], fake.page, onChange);
    expect(onChange).toHaveBeenLastCalledWith({ element: seen, rect: rect(5) });
    expect(fake.observed()).toEqual(['hidden', 'seen']);

    // A hidden element gets a size when its panel opens.
    hidden.rect = rect(2);
    fake.changeSize();
    fake.paint();
    expect(onChange).toHaveBeenLastCalledWith({ element: hidden, rect: rect(2) });
  });

  it('follows a new size, and is silent when nothing moved', () => {
    const panel = { name: 'panel', rect: rect(0, 100) };
    const fake = fakePage({ panel: [panel] });
    const onChange = vi.fn();
    followTourAnchor(['panel'], fake.page, onChange);

    fake.changePage();
    fake.paint();
    expect(onChange).toHaveBeenCalledTimes(1);

    panel.rect = rect(0, 200);
    fake.changeSize();
    fake.paint();
    expect(onChange).toHaveBeenLastCalledWith({ element: panel, rect: rect(0, 200) });
  });

  it('searches once for many changes in a frame', () => {
    const fake = fakePage({});
    followTourAnchor(['panel'], fake.page, () => {});
    fake.changePage();
    fake.changePage();
    fake.changePage();
    expect(fake.nextFrame).toHaveBeenCalledTimes(1);
    fake.paint();
    fake.changePage();
    expect(fake.nextFrame).toHaveBeenCalledTimes(2);
  });

  it('observes nothing after the stop', () => {
    const fake = fakePage({ panel: [{ name: 'panel', rect: rect(0) }] });
    const onChange = vi.fn();
    const stop = followTourAnchor(['panel'], fake.page, onChange);
    fake.changePage();
    stop();
    expect(fake.active()).toBe(false);
    fake.paint();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
