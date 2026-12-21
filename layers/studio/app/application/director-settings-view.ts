import type { DirectorAnalysisSetting, DirectorSettings } from '../models/studio.domain';
import type { DirectorRuleId } from './director-bar-view';

/** What Bridge uses for a rule that has no key in `analyses`. */
export const DEFAULT_RULE_SETTINGS: Record<DirectorRuleId, DirectorAnalysisSetting> = {
  speaker: { enabled: true, weight: 5 },
  shot: { enabled: true, weight: 3 },
  occlusion: { enabled: true, weight: 5 },
  face: { enabled: true, weight: 3 },
  priority: { enabled: true, weight: 1 },
};

const MAX_WEIGHT = 5;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export const ruleSetting = (settings: DirectorSettings, id: DirectorRuleId): DirectorAnalysisSetting =>
  settings.analyses[id] ?? DEFAULT_RULE_SETTINGS[id];

/** The whole `analyses` map with one rule changed. Other keys, known or not, stay as they are. */
export const withRule = (
  settings: DirectorSettings,
  id: DirectorRuleId,
  patch: Partial<DirectorAnalysisSetting>,
): Record<string, DirectorAnalysisSetting> => {
  const next = { ...ruleSetting(settings, id), ...patch };
  return { ...settings.analyses, [id]: { enabled: next.enabled, weight: clamp(next.weight, 0, MAX_WEIGHT) } };
};

/** "3,0", "−40", " 0.15 " to a number. Empty or not a number gives `null`. */
export const parseDecimal = (raw: string): number | null => {
  const text = raw.trim().replace(',', '.').replace('\u2212', '-');
  if (text === '') {
    return null;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};

export type SwitchingField = 'minShot' | 'margin' | 'hold' | 'threshold';

export const SWITCHING_FIELDS: {
  id: SwitchingField;
  min: number;
  max: number;
  digits: number;
  unit: 's' | 'dB' | null;
}[] = [
  { id: 'minShot', min: 0.5, max: 60, digits: 1, unit: 's' },
  { id: 'margin', min: 0, max: 1, digits: 2, unit: null },
  { id: 'hold', min: 0, max: 10, digits: 1, unit: 's' },
  { id: 'threshold', min: -60, max: 0, digits: 0, unit: 'dB' },
];

/** Value shown in the field: seconds for the times, as stored otherwise. */
export const switchingValue = (settings: DirectorSettings, field: SwitchingField): number => {
  switch (field) {
    case 'minShot':
      return settings.minShotMs / 1000;
    case 'margin':
      return settings.switchMargin;
    case 'hold':
      return settings.speakerHoldMs / 1000;
    case 'threshold':
      return settings.speechThresholdDb;
  }
};

/** Clamps and rounds the typed value and turns it into the document change. */
export const switchingChange = (field: SwitchingField, typed: number): Partial<DirectorSettings> => {
  switch (field) {
    case 'minShot':
      return { minShotMs: Math.round(clamp(typed, 0.5, 60) * 10) * 100 };
    case 'margin':
      return { switchMargin: Math.round(clamp(typed, 0, 1) * 100) / 100 };
    case 'hold':
      return { speakerHoldMs: Math.round(clamp(typed, 0, 10) * 10) * 100 };
    case 'threshold':
      return { speechThresholdDb: Math.round(clamp(typed, -60, 0)) };
  }
};
