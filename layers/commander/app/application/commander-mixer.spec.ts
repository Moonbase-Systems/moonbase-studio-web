import { describe, expect, it } from 'vitest';

import type { MixerSet } from '../../../studio/app/models/bridge/contract.generated';
import { commanderProject } from '../test-utils/commander-fixtures';
import { type CommanderHolds, holdValue, NO_HOLDS, projectWithHolds } from './commander-holds';
import { createMixerSender } from './commander-mixer';

const mic = { kind: 'channel', id: 'mic' } as const;

describe('commander mixer', () => {
  it('joins the values that come while Bridge answers, and always sends the last one', async () => {
    const sent: MixerSet[] = [];
    const answers: (() => void)[] = [];
    const set = createMixerSender((payload) => {
      sent.push(payload);
      return new Promise<void>((resolve) => answers.push(resolve));
    });

    set(mic, { faderDb: -1 });
    set(mic, { faderDb: -2 });
    set(mic, { muted: true });
    set(mic, { faderDb: -3 });
    set({ kind: 'master' }, { volume: 0.5 });
    expect(sent).toEqual([
      { target: 'channel', channelId: 'mic', faderDb: -1 },
      { target: 'master', volume: 0.5 },
    ]);

    answers.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent.at(-1)).toEqual({ target: 'channel', channelId: 'mic', faderDb: -3, muted: true });
  });

  it('shows the held values without a change of the document', () => {
    const project = commanderProject();
    const before = structuredClone(project);
    let holds: CommanderHolds = NO_HOLDS;
    holds = holdValue(holds, mic, { faderDb: -6 });
    holds = holdValue(holds, mic, { muted: true });
    holds = holdValue(holds, { kind: 'overlay' }, { faderDb: -3 });

    const { audioMixer } = projectWithHolds(project, holds);
    expect(audioMixer.channels[0]).toMatchObject({ id: 'mic', faderDb: -6, muted: true });
    expect(audioMixer.overlay.faderDb).toBe(-3);
    expect(project).toEqual(before);
    expect(projectWithHolds(project, NO_HOLDS)).toBe(project);
  });
});
