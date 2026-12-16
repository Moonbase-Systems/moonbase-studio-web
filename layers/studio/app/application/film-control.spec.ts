import { describe, expect, it } from 'vitest';

import {
  canSendFilmControl,
  type FilmControlFacts,
  filmPauseStopDisabled,
  filmPlaysOnlyInBrowser,
  filmStreamNotice,
  mediaActionFor,
} from './film-control';

const facts = (over: Partial<FilmControlFacts> = {}): FilmControlFacts => ({
  bridgeOnline: true,
  hasMediaControl: true,
  sameProject: true,
  filmOnBridge: true,
  refusal: null,
  ...over,
});

describe('canSendFilmControl', () => {
  it('needs Bridge, its feature and this tab project', () => {
    expect(canSendFilmControl(facts())).toBe(true);
    expect(canSendFilmControl(facts({ bridgeOnline: false }))).toBe(false);
    expect(canSendFilmControl(facts({ hasMediaControl: false }))).toBe(false);
    expect(canSendFilmControl(facts({ sameProject: false }))).toBe(false);
  });
});

describe('filmStreamNotice', () => {
  it('names the three cases where the stream does not follow, and a refusal', () => {
    expect(filmStreamNotice(facts())).toBeNull();
    expect(filmStreamNotice(facts({ bridgeOnline: false }))).toBe('noBridge');
    expect(filmStreamNotice(facts({ sameProject: false }))).toBe('otherProject');
    expect(filmStreamNotice(facts({ hasMediaControl: false }))).toBe('unsupported');
    expect(filmStreamNotice(facts({ refusal: 'refused' }))).toBe('refused');
    expect(filmStreamNotice(facts({ refusal: 'timeout' }))).toBe('refused');
  });
});

describe('filmPauseStopDisabled', () => {
  it('disables Pause and Stop only for a film Bridge delivers without media_control', () => {
    expect(filmPauseStopDisabled(facts({ hasMediaControl: false }))).toBe(true);
    expect(filmPauseStopDisabled(facts({ hasMediaControl: false, filmOnBridge: false }))).toBe(false);
    expect(filmPauseStopDisabled(facts())).toBe(false);
    expect(filmPauseStopDisabled(facts({ bridgeOnline: false, hasMediaControl: false }))).toBe(false);
    expect(filmPauseStopDisabled(facts({ sameProject: false, hasMediaControl: false }))).toBe(false);
  });
});

describe('mediaActionFor', () => {
  it('sends restart for Play after the end, and the action itself otherwise', () => {
    expect(mediaActionFor('play', 'ended')).toBe('restart');
    expect(mediaActionFor('play', 'paused')).toBe('play');
    expect(mediaActionFor('play', null)).toBe('play');
    expect(mediaActionFor('pause', 'ended')).toBe('pause');
    expect(mediaActionFor('stop', 'playing')).toBe('stop');
    expect(mediaActionFor('restart', 'ended')).toBe('restart');
  });
});

describe('the note that a film plays only in the browser', () => {
  const channels = [{ id: 'film-channel', sourceIds: ['film'] }];

  it('shows while the film plays and Bridge does not deliver it', () => {
    expect(filmPlaysOnlyInBrowser(channels, ['film-channel'], { film: 'playing' })).toBe(true);
    expect(filmPlaysOnlyInBrowser(channels, [], { film: 'playing' })).toBe(false);
  });

  it.each(['paused', 'stopped', 'ended', undefined] as const)('says nothing about a film that is %s', (state) => {
    expect(filmPlaysOnlyInBrowser(channels, ['film-channel'], { film: state })).toBe(false);
  });
});
