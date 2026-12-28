import type { TourAnchorPage } from '../application/tour-anchor';

/** Attributes that show, hide or move an element without adding or removing one. */
const WATCHED_ATTRIBUTES = ['data-tour', 'class', 'style', 'hidden'];

export const createBrowserTourAnchorPage = (): TourAnchorPage => ({
  // Compared as a value, not put into a selector, so any text is a safe anchor.
  find: (anchor) =>
    Array.from(document.querySelectorAll('[data-tour]')).filter(
      (element) => element.getAttribute('data-tour') === anchor,
    ),
  visibleRect(element) {
    const { x, y, width, height } = element.getBoundingClientRect();
    // `visibilityProperty`: a monitor pane that is not shown keeps its size and is only invisible.
    if (width === 0 || height === 0 || !element.checkVisibility({ visibilityProperty: true })) {
      return null;
    }
    return { x, y, width, height };
  },
  observePage(onChange) {
    const mutations = new MutationObserver(onChange);
    mutations.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: WATCHED_ATTRIBUTES,
    });
    window.addEventListener('resize', onChange);
    // Scrolling does not bubble. The capture phase sees every scrolled panel.
    window.addEventListener('scroll', onChange, { capture: true, passive: true });
    return () => {
      mutations.disconnect();
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, { capture: true });
    };
  },
  observeSize(elements, onChange) {
    const sizes = new ResizeObserver(onChange);
    for (const element of elements) {
      sizes.observe(element);
    }
    return () => sizes.disconnect();
  },
  nextFrame(callback) {
    const frame = requestAnimationFrame(callback);
    return () => cancelAnimationFrame(frame);
  },
});
