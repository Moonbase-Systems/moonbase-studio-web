import { describe, expect, it } from 'vitest';

import { declutterPlanLabels, type PlanLabelBox } from './studio-plan-labels';

const box = (left: number, top: number, rank = 1): PlanLabelBox => ({ left, top, width: 60, height: 14, rank });

describe('declutterPlanLabels', () => {
  it('leaves labels that do not touch', () => {
    expect(declutterPlanLabels([box(0, 0), box(100, 0), box(0, 40)])).toEqual([0, 0, 0]);
  });

  it('lifts a covering label and hides it when no step is free', () => {
    expect(declutterPlanLabels([box(0, 100), box(10, 100), box(20, 100), box(30, 100)])).toEqual([0, 15, 30, null]);
  });

  it('places the lower rank first, whatever the order', () => {
    const lifts = declutterPlanLabels([box(0, 100, 3), box(0, 100, 0)]);
    expect(lifts).toEqual([15, 0]);
  });

  it('keeps off the areas that are taken', () => {
    const button = { left: 0, top: 80, width: 60, height: 14 };
    expect(declutterPlanLabels([box(0, 80)], [button])).toEqual([15]);
    expect(declutterPlanLabels([box(0, 80)], [{ ...button, top: 50, height: 44 }])).toEqual([null]);
  });
});
