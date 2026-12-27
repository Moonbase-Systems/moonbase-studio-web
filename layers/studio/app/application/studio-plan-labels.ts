/** Which labels of the 3D plan stay, move or hide when they would cover each other. Screen pixels, y down. */
export type PlanLabelBox = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Lower keeps its place first. */
  rank: number;
};

/** A label steps up this many times its height before it is hidden: further away it no longer reads as its item's. */
export const PLAN_LABEL_MAX_LIFT = 2;
const GAP_PX = 1;

const covers = (a: Omit<PlanLabelBox, 'rank'>, b: Omit<PlanLabelBox, 'rank'>) =>
  a.left < b.left + b.width + GAP_PX &&
  b.left < a.left + a.width + GAP_PX &&
  a.top < b.top + b.height + GAP_PX &&
  b.top < a.top + a.height + GAP_PX;

/**
 * For every box, in the order given: how many pixels to lift it, or `null` to hide it. Boxes are placed by rank,
 * equal ranks in the order given. `taken` are areas no label may cover, such as the buttons over the view.
 */
export const declutterPlanLabels = (
  boxes: readonly PlanLabelBox[],
  taken: readonly Omit<PlanLabelBox, 'rank'>[] = [],
): (number | null)[] => {
  const lifts: (number | null)[] = boxes.map(() => null);
  const placed: Omit<PlanLabelBox, 'rank'>[] = [...taken];
  const order = boxes.map((box, index) => ({ box, index })).sort((a, b) => a.box.rank - b.box.rank);
  for (const { box, index } of order) {
    for (let step = 0; step <= PLAN_LABEL_MAX_LIFT; step += 1) {
      const lift = step * (box.height + GAP_PX);
      const moved = { ...box, top: box.top - lift };
      if (!placed.some((other) => covers(moved, other))) {
        placed.push(moved);
        lifts[index] = lift;
        break;
      }
    }
  }
  return lifts;
};
