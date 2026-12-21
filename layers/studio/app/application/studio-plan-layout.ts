import type { StudioItemRef } from '../models/editor.domain';

/** The two layouts of the Studio view: the desk for a live show, or a large plan for editing. */
export type StudioLayout = 'live' | 'plan';
export type StudioPlanProjection = 'perspective' | 'top';
export type StudioPanelTab = 'element' | 'director' | 'packages';

/** Keys of the choices of the Studio view kept in `localStorage` on this computer. */
export const STUDIO_PLAN_STORAGE = {
  view: 'moonbase.studioPlan.view',
  grid: 'moonbase.studioPlan.grid',
  cones: 'moonbase.studioPlan.cones',
  layout: 'moonbase.studioPlan.layout',
  panel: 'moonbase.studioPlan.panel',
} as const;

/** Anything but `plan` (also nothing stored) opens the desk. */
export const parseStudioLayout = (stored: string | null): StudioLayout => (stored === 'plan' ? 'plan' : 'live');
export const parsePlanProjection = (stored: string | null): StudioPlanProjection =>
  stored === 'top' ? 'top' : 'perspective';

/** A layer switch of the plan (grid, cones) is on unless `off` is stored. */
export const parsePlanSwitch = (stored: string | null): 'on' | 'off' => (stored === 'off' ? 'off' : 'on');

export const STUDIO_PANEL_TABS: readonly StudioPanelTab[] = ['element', 'director', 'packages'];

export const parseStudioPanelTab = (stored: string | null): StudioPanelTab =>
  STUDIO_PANEL_TABS.find((tab) => tab === stored) ?? 'element';

/**
 * The tab after the plan selection changed: picking an item (on the plan or in the list) opens
 * "Element"; clearing the selection or the same item again keeps the tab.
 */
export const panelTabAfterSelection = (
  current: StudioPanelTab,
  previous: StudioItemRef | null,
  next: StudioItemRef | null,
): StudioPanelTab => {
  if (!next) {
    return current;
  }
  if (previous && previous.kind === next.kind && previous.id === next.id) {
    return current;
  }
  return 'element';
};
