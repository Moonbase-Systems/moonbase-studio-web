import type { DirectorBarView, DirectorStatus } from '../../application/director-bar-view';
import type { DeckLane, DeckPickEffect, DeckSatellite, DirectorDeckView } from '../../application/director-deck-view';
import { type DirectorReasonView, pluginReasonLabel } from '../../application/director-reason';
import type { DirectorMode } from '../../models/bridge/contract.generated';

export type Translate = (key: string, params?: Record<string, unknown>) => string;

const STATUS_KEYS: Partial<Record<DirectorStatus, string>> = {
  offline: 'offline',
  incompatible: 'incompatible',
  'old-bridge': 'oldBridge',
  'not-loaded': 'notLoaded',
  'other-project': 'otherProject',
  'no-plugin': 'noPlugin',
  'plugin-missing': 'pluginMissing',
  'plugin-unsupported': 'pluginUnsupported',
  'plugin-starting': 'pluginStarting',
  'no-scenes': 'noScenes',
  failed: 'failed',
};

/** The sentence for a director that shows nothing (offline, none chosen, failed, no scenes, ...). */
export const deckStatusText = (t: Translate, bar: DirectorBarView, bridgeVersion: string | null): string => {
  const key = STATUS_KEYS[bar.status];
  return key ? t(`studio.director.status.${key}`, { version: bridgeVersion ?? '?', id: bar.pluginId ?? '' }) : '';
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

export const directorReasonText = (t: Translate, locale: string, reason: DirectorReasonView): string =>
  reason.key === 'plugin'
    ? t('studio.director.reason.plugin', { reason: pluginReasonLabel(reason, locale) })
    : t(`studio.director.reason.${reason.key}`);

/** Why the Program scene is on Program, as a sentence. */
export const deckReasonLine = (t: Translate, locale: string, bar: DirectorBarView): string => {
  if (bar.status === 'no-scenes') {
    return t('studio.director.status.noScenes');
  }
  return bar.reason ? directorReasonText(t, locale, bar.reason) : '';
};

/** The note under "Next": why the announced scene comes, or why nothing comes by itself. */
export const deckNoteText = (t: Translate, locale: string, deck: DirectorDeckView): string => {
  if (deck.note === 'announced' && deck.next) {
    const reason = deck.next.reason;
    return reason.key === 'plugin' ? pluginReasonLabel(reason, locale) : '';
  }
  return deck.note ? t(`studio.director.deck.note.${deck.note}`) : '';
};

/** "Until the change" in seconds with a tenth. Rounded up, so 0.0 shows only when the change happens. */
export const deckCountdownText = (locale: string, countdownMs: number | null): string =>
  countdownMs === null ? '—' : decimalFormat(locale, 1).format(Math.ceil(countdownMs / 100) / 10);

/** What the collapsed desk says under "Next". */
export const deckBarNote = (t: Translate, locale: string, deck: DirectorDeckView): string => {
  if (deck.countdownMs !== null) {
    return t('studio.director.deck.bar.in', { seconds: deckCountdownText(locale, deck.countdownMs) });
  }
  return deck.note === 'paused' && deck.next ? t('studio.director.deck.bar.waits') : '';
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
  } else if (lane.state === 'next') {
    parts.push(t('studio.director.deck.lane.next'));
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
