import { describe, expect, it } from 'vitest';

import {
  type BridgeFilmReading,
  emptyFilmProof,
  FILM_PROOF_MS,
  filmChannelsOnBridge,
  type FilmProof,
  sameChannelSet,
  stepFilmProof,
} from './film-sound-proof';

const CH = 'film';
const quiet = { peakDb: -60 };
const heard = { peakDb: -20 };

const step = (
  previous: FilmProof,
  now: number,
  bridge: readonly BridgeFilmReading[] | null,
  browser: Record<string, { peakDb: number }> = {},
) => stepFilmProof({ previous, channelIds: [CH], bridge, browser, now });
const bridgeAt = (peakDb: number, live?: boolean): BridgeFilmReading[] => [
  { channelId: CH, peakDb, ...(live === undefined ? {} : { live }) },
];
const onBridge = (proof: FilmProof) => filmChannelsOnBridge(proof).has(CH);

describe('stepFilmProof without the live flag (contract 1.11)', () => {
  it('leaves a film to the browser until Bridge shows a level above the floor', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-60), { [CH]: heard });
    expect(onBridge(proof)).toBe(false);
    proof = step(proof, 1000, bridgeAt(-60), { [CH]: heard });
    expect(onBridge(proof)).toBe(false);
    proof = step(proof, 1100, bridgeAt(-30), { [CH]: heard });
    expect(onBridge(proof)).toBe(true);
  });

  it('hands the film back when Bridge goes silent for 1.5 s while the browser still hears it', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-30), { [CH]: heard });
    proof = step(proof, 1000, bridgeAt(-60), { [CH]: heard });
    expect(onBridge(proof)).toBe(true);
    proof = step(proof, FILM_PROOF_MS - 1, bridgeAt(-60), { [CH]: heard });
    expect(onBridge(proof)).toBe(true);
    proof = step(proof, FILM_PROOF_MS, bridgeAt(-60), { [CH]: heard });
    expect(onBridge(proof)).toBe(false);
  });

  it('does not flap in a quiet passage, where the browser hears nothing either', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-30), { [CH]: heard });
    for (let now = 100; now <= 10_000; now += 100) {
      proof = step(proof, now, bridgeAt(-60), { [CH]: quiet });
      expect(onBridge(proof)).toBe(true);
    }
  });

  it('takes the film back when the sound returns and Bridge stays silent', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-30), { [CH]: heard });
    for (let now = 100; now <= 5000; now += 100) {
      proof = step(proof, now, bridgeAt(-60), { [CH]: quiet });
    }
    expect(onBridge(proof)).toBe(true);
    proof = step(proof, 5100, bridgeAt(-60), { [CH]: heard });
    expect(onBridge(proof)).toBe(false);
  });

  it('gives the film to Bridge again as soon as its level is above the floor', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-30), { [CH]: heard });
    proof = step(proof, 2000, bridgeAt(-60), { [CH]: heard });
    expect(onBridge(proof)).toBe(false);
    proof = step(proof, 2066, bridgeAt(-40), { [CH]: heard });
    expect(onBridge(proof)).toBe(true);
  });

  it('treats a channel Bridge does not list as silent', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-30));
    proof = step(proof, 100, [], { [CH]: heard });
    proof = step(proof, 2000, [], { [CH]: heard });
    expect(onBridge(proof)).toBe(false);
  });

  it('drops every proof the moment Bridge gives no readings', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-30));
    expect(onBridge(proof)).toBe(true);
    proof = step(proof, 10, null);
    expect(onBridge(proof)).toBe(false);
    expect(proof).toBe(emptyFilmProof);
  });

  it('keeps no entry for a channel that is no film', () => {
    const proof = stepFilmProof({
      previous: emptyFilmProof,
      channelIds: [],
      bridge: [{ channelId: 'mic', peakDb: -10 }],
      browser: {},
      now: 0,
    });
    expect(proof).toEqual({});
  });
});

describe('stepFilmProof with the live flag (contract 1.12)', () => {
  it('follows the flag, not the level', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-60, true));
    expect(onBridge(proof)).toBe(true);
    proof = step(proof, 100, bridgeAt(-10, false));
    expect(onBridge(proof)).toBe(false);
  });

  it('does not wait for the browser to hear the film', () => {
    let proof = step(emptyFilmProof, 0, bridgeAt(-30, true), { [CH]: quiet });
    proof = step(proof, 100, bridgeAt(-60, false), { [CH]: quiet });
    expect(onBridge(proof)).toBe(false);
  });
});

describe('sameChannelSet', () => {
  it('compares by content', () => {
    expect(sameChannelSet(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true);
    expect(sameChannelSet(new Set(['a']), new Set(['a', 'b']))).toBe(false);
    expect(sameChannelSet(new Set(['a']), new Set(['b']))).toBe(false);
  });
});
