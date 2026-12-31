import { describe, expect, it } from 'vitest';

import type { CommanderControl, CommanderModule } from '../models/commander-device.domain';
import type { CommanderActionKind, CommanderProfile } from '../models/commander-profile.domain';
import { action } from '../test-utils/commander-fixtures';
import { steersStream } from './commander-output-keys';

const modules = [{ uid: 'core', type: 'core' }] as CommanderModule[];
const profile = (...mappings: [CommanderActionKind, Partial<CommanderControl>?][]) =>
  ({
    mappings: mappings.map(([kind, control]) => ({
      control: { moduleUid: 'core', kind: 'key', index: 0, ...control },
      action: action(kind),
    })),
  }) as CommanderProfile;

describe('keys of the output', () => {
  it('need a way to start the stream and to stop it', () => {
    expect(steersStream(profile(['stream-toggle']), modules)).toBe(true);
    expect(steersStream(profile(['stream-start'], ['stream-stop']), modules)).toBe(true);
    expect(steersStream(profile(['stream-start']), modules)).toBe(false);
    expect(steersStream(null, modules)).toBe(false);
  });

  it('count only as keys of an attached module', () => {
    expect(steersStream(profile(['stream-toggle', { moduleUid: 'deck' }]), modules)).toBe(false);
    expect(steersStream(profile(['stream-toggle', { kind: 'encoder' }]), modules)).toBe(false);
    expect(steersStream(profile(['stream-toggle']), [])).toBe(false);
  });
});
