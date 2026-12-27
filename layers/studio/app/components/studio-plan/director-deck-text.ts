import {
  DIRECTOR_RULES,
  type DirectorBarView,
  type DirectorReason,
  type DirectorStatus,
} from '../../application/director-bar-view';
import type { DeckLane, DeckPickEffect, DeckSatellite, DirectorDeckView } from '../../application/director-deck-view';
import type { DirectorMode } from '../../models/bridge/contract.generated';

export type Translate = (key: string, params?: Record<string, unknown>) => string;

const STATUS_KEYS: Partial<Record<DirectorStatus, string>> = {
  offline: 'offline',
  incompatible: 'incompatible',
  'no-director': 'noDirector',
  'not-loaded': 'notLoaded',
  'other-project': 'otherProject',
  'no-scenes': 'noScenes',
  failed: 'failed',
};

/** The sentence for a director that shows nothing (offline, failed, no scenes, ...). */
export const deckStatusText = (t: Translate, bar: DirectorBarView, bridgeVersion: string | null): string => {
  const key = STATUS_KEYS[bar.status];
  return key ? t(`studio.director.status.${key}`, { version: bridgeVersion ?? '?' }) : '';
};

/** The mode Bridge runs. With `no-scenes` only the enabled button tells: it can leave `auto` and not `manual`. */
export const deckCurrentMode = (bar: DirectorBarView): DirectorMode | null => {
  if (bar.status === 'auto' || bar.status === 'manual') {
    return bar.status;
  }
  if (bar.status === 'no-scenes') {
    return bar.canSetMode.manual ? 'auto' : 'manual';
  }
  return null;
};

export const deckFrameTone = (bar: DirectorBarView | null): 'accent' | 'warning' | 'error' => {
  if (!bar) {
    return 'accent';
  }
  if (bar.status === 'failed') {
    return 'error';
  }
  return deckCurrentMode(bar) === 'manual' || bar.paused ? 'warning' : 'accent';
};

export const deckBadge = (
  t: Translate,
  bar: DirectorBarView,
): { state: 'live' | 'warning' | 'error' | 'offline'; label: string } => {
  if (bar.status === 'failed') {
    return { state: 'error', label: t('studio.director.mode.failed') };
  }
  if (bar.paused) {
    return { state: 'warning', label: t('studio.director.mode.paused') };
  }
  switch (deckCurrentMode(bar)) {
    case 'auto':
      return { state: 'live', label: t('studio.director.mode.auto') };
    case 'manual':
      return { state: 'warning', label: t('studio.director.mode.manual') };
    default:
      return { state: 'offline', label: t('studio.director.mode.unavailable') };
  }
};

export const deckSceneTitle = (t: Translate, bar: DirectorBarView): string => {
  const program = bar.program;
  if (!program) {
    return t('studio.director.program.none');
  }
  return program.name ?? t('studio.director.program.unknownScene');
};

const duration = (t: Translate, seconds: number) =>
  seconds < 60
    ? t('studio.director.program.seconds', { s: seconds })
    : t('studio.director.program.minutes', { m: Math.floor(seconds / 60), s: String(seconds % 60).padStart(2, '0') });

export const deckProgramCaption = (t: Translate, bar: DirectorBarView): string => {
  const program = bar.program;
  if (!program) {
    return '';
  }
  const parts = [program.onAir ? t('studio.director.program.onAir') : t('studio.director.program.onProgram')];
  if (program.shot) {
    parts.push(t(`studio.plan.shot.${program.shot}`));
  }
  if (program.seconds !== null) {
    parts.push(duration(t, program.seconds));
  }
  return parts.join(' · ');
};

export const decimalFormat = (locale: string, digits: number) =>
  new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const deckMinShotSeconds = (locale: string, bar: DirectorBarView): string =>
  decimalFormat(locale, 1).format(bar.limits.minShotMs / 1000);

const reasonText = (t: Translate, locale: string, bar: DirectorBarView, reason: DirectorReason): string => {
  switch (reason.key) {
    case 'speaker':
      return reason.camera
        ? t('studio.director.reason.speakerCamera', { person: reason.person, camera: reason.camera })
        : t('studio.director.reason.speaker', { person: reason.person });
    case 'cameraOccluded':
      return t('studio.director.reason.cameraOccluded', { camera: reason.camera });
    case 'faceMissing':
      return t('studio.director.reason.faceMissing', { camera: reason.camera });
    case 'operatorPick':
      return t('studio.director.reason.operatorPick', { seconds: deckMinShotSeconds(locale, bar) });
    default:
      return t(`studio.director.reason.${reason.key}`);
  }
};

/** Why the Program scene is on Program, as a sentence. */
export const deckReasonLine = (t: Translate, locale: string, bar: DirectorBarView): string => {
  if (bar.status === 'no-scenes') {
    return t('studio.director.status.noScenes');
  }
  return bar.reason ? reasonText(t, locale, bar, bar.reason) : '';
};

export const deckLimitsText = (t: Translate, locale: string, bar: DirectorBarView): string =>
  t('studio.director.scores.limits', {
    seconds: deckMinShotSeconds(locale, bar),
    margin: decimalFormat(locale, 2).format(bar.limits.switchMargin),
  });

export const deckRuleName = (t: Translate, rule: string): string =>
  (DIRECTOR_RULES as readonly string[]).includes(rule) ? t(`studio.director.ruleShort.${rule}`) : rule;

/** The note under "Next". */
export const deckNoteText = (t: Translate, locale: string, deck: DirectorDeckView): string =>
  deck.note ? t(`studio.director.deck.note.${deck.note}`, { gap: decimalFormat(locale, 2).format(deck.gap ?? 0) }) : '';

/** "Until the change" in seconds with a tenth. Rounded up, so 0.0 shows only when the change happens. */
export const deckCountdownText = (locale: string, countdownMs: number | null): string =>
  countdownMs === null ? '—' : decimalFormat(locale, 1).format(Math.ceil(countdownMs / 100) / 10);

/** What the collapsed desk says under "Next". */
export const deckBarNote = (t: Translate, locale: string, deck: DirectorDeckView): string => {
  if (deck.countdownMs !== null) {
    return t('studio.director.deck.bar.in', { seconds: deckCountdownText(locale, deck.countdownMs) });
  }
  if (deck.note === 'short') {
    return t('studio.director.deck.bar.short', { gap: decimalFormat(locale, 2).format(deck.gap ?? 0) });
  }
  if (deck.note === 'pausedOutside' || deck.note === 'pausedReady' || deck.note === 'pausedShort') {
    return t('studio.director.deck.bar.waits');
  }
  return '';
};

/** The "Cut now" label, with the scene when there is one. */
export const deckCutLabel = (t: Translate, deck: DirectorDeckView): string =>
  deck.next ? t('studio.director.deck.cutTo', { scene: deck.next.name }) : t('studio.director.deck.cutNow');

const effectText = (t: Translate, effect: DeckPickEffect) => t(`studio.director.deck.effect.${effect}`);

/** "{name}. {state}. {score}. {effect}" for a rocket. */
export const deckLaneLabel = (t: Translate, locale: string, lane: DeckLane): string => {
  const parts = [lane.name];
  if (lane.state === 'program') {
    parts.push(t('studio.director.program.onProgram'));
  } else if (lane.state === 'ready') {
    parts.push(t('studio.director.deck.lane.ready'));
  }
  parts.push(
    lane.score === null
      ? t('studio.director.deck.lane.noScore')
      : t('studio.director.deck.lane.score', { score: decimalFormat(locale, 2).format(lane.score) }),
  );
  parts.push(effectText(t, lane.effect));
  return parts.join('. ');
};

/** "{name}. {state}. {effect}" for a satellite (no score). */
export const deckSatelliteLabel = (t: Translate, satellite: DeckSatellite): string => {
  const parts = [satellite.name];
  if (satellite.onProgram) {
    parts.push(t('studio.director.program.onProgram'));
  }
  parts.push(effectText(t, satellite.effect));
  return parts.join('. ');
};
