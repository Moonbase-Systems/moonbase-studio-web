import { describe, expect, it } from 'vitest';

import { buildDemoProject } from '../../../studio/app/application/demo-project';
import type { CommanderModule, CommanderModuleType } from '../models/commander-device.domain';
import { demoProfile, hasFader } from './commander-demo-profile';
import { missingMappings } from './commander-profile-edits';
import { encodeProfile, profileFits } from './commander-profile-messages';

const module = (type: CommanderModuleType, uid: string, parts: Partial<CommanderModule>): CommanderModule => ({
  uid,
  type,
  state: 'ready',
  fault: null,
  edge: null,
  position: 0,
  bay: null,
  firmware: '0.1.0',
  board: 1,
  keys: 0,
  encoders: 0,
  faders: 0,
  ...parts,
});
const core = module('core', 'c0', { keys: 8 });
const deck = module('deck', 'd0', { keys: 9 });
const master = module('strip-master', 'e0', { faders: 1, encoders: 2, position: 1 });
const strips = [2, 3, 4].map((position) =>
  module('strip-channel', `a${position}`, { faders: 1, encoders: 2, position }),
);
const encoders = module('encoder-deck', 'b0', { encoders: 4, keys: 3 });

const lend = (kind: 'demo' | 'tour', modules: CommanderModule[]) => {
  const built = buildDemoProject({
    kind,
    hasFader: hasFader(modules),
    texts: {
      name: 'Sesja demo',
      scenes: { talk: 'Rozmowa', presentation: 'Prezentacja', guest: 'Gość', pause: 'Przerwa' },
      tracks: { microphone: 'Mikrofon', music: 'Muzyka', guest: 'Gość' },
      jingle: 'Dżingiel',
      effect: 'Barwa głosu',
      slide: { title: 'Prezentacja', points: 'Sceny' },
      backSoon: 'Zaraz wracamy',
    },
    ctx: { generateId: () => crypto.randomUUID(), now: () => new Date().toISOString() },
  });
  const profile = demoProfile(built, modules, kind, (parameter) => `Name ${parameter}`);
  expect(missingMappings(profile, built.project)).toEqual([]);
  expect(profileFits(profile)).toBe(true);
  expect(encodeProfile(profile).length).toBeGreaterThan(0);
  return profile.mappings.map(({ control, action, label, gesture }) =>
    [control.moduleUid, control.kind, control.index, gesture, action.kind, label].join(' ').trim(),
  );
};

describe('demo profile', () => {
  it('puts the scenes and the jingle on the deck, the tracks on the strips and the effect on the encoders', () => {
    const controls = lend('demo', [core, deck, master, ...strips, encoders]);
    expect(controls).toEqual(
      expect.arrayContaining([
        'd0 key 0 press scene-to-program Rozmowa',
        'd0 key 3 press scene-to-program Przerwa',
        'd0 key 4 press sound-toggle Dżingiel',
        'e0 fader 0 move master-volume',
        'a2 fader 0 move channel-volume Mikrofon',
        'a4 fader 0 move channel-volume Gość',
        'b0 encoder 0 turn effect-parameter Name gainDb',
        'b0 key 0 press effect-toggle Barwa głosu',
      ]),
    );
    expect(controls.filter((text) => /stream|recording/.test(text))).toEqual([]);
  });

  it('puts the scenes on the core without a deck', () => {
    expect(lend('demo', [core]).filter((text) => text.startsWith('c0'))).toHaveLength(5);
  });

  it('teaches two scenes, one track and both outputs on hold', () => {
    expect(lend('tour', [core, master])).toEqual([
      'c0 key 0 press scene-to-program Rozmowa',
      'c0 key 1 press scene-to-program Prezentacja',
      'c0 key 4 hold recording-toggle',
      'c0 key 5 hold stream-toggle',
      'e0 fader 0 move channel-volume Mikrofon',
    ]);
    expect(lend('tour', [core, deck])).toHaveLength(4);
    expect(lend('tour', [core, ...strips.toReversed(), master])).toContain('e0 fader 0 move channel-volume Mikrofon');
    // The device passes over a module that does not work, and points at the next one.
    expect(lend('tour', [core, { ...master, state: 'fault' }, ...strips])).toContain(
      'a2 fader 0 move channel-volume Mikrofon',
    );
    expect(lend('tour', [core, ...strips.toReversed()])).toContain('a2 fader 0 move channel-volume Mikrofon');
  });
});
