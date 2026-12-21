/** The two layouts of the Studio view: the desk for a live show, or a large plan for editing. */
export type StudioLayout = 'live' | 'plan';
export type StudioPlanProjection = 'perspective' | 'top';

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
