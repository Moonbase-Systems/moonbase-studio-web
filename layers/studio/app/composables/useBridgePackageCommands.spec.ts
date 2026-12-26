import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BridgeCommandError } from '../ports/bridge-client';
import { portErr, portOk, type PortResult } from '../ports/result';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgePackageCommands } from './useBridgePackageCommands';

type Answer = PortResult<void, BridgeCommandError>;

const refusal: Answer = portErr({ kind: 'rejected', code: 'invalid_payload', message: 'not offered' });

const setup = () => {
  const bridge = useBridgeConnectionStore();
  const answers: ((answer: Answer) => void)[] = [];
  const answer = () => new Promise<Answer>((resolve) => answers.push(resolve));
  const installed = vi.spyOn(bridge, 'installDirectorModule').mockImplementation(answer);
  const chosen = vi.spyOn(bridge, 'chooseDirectorModule').mockImplementation(answer);
  return { answers, installed, chosen, ...useBridgePackageCommands('browser') };
};

describe('useBridgePackageCommands', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('sends one install at a time', async () => {
    const { answers, installed, installing, install, refused } = setup();
    const first = install();
    await install();
    expect(installed).toHaveBeenCalledTimes(1);
    expect(installing.value).toBe(true);
    answers[0]!(portOk(undefined));
    await first;
    expect(installing.value).toBe(false);
    expect(refused.value).toBe(false);
  });

  it('sends the version, and null for automatic updates', async () => {
    const { answers, chosen, choose } = setup();
    const first = choose('158.0.7');
    answers[0]!(portOk(undefined));
    await first;
    const second = choose(null);
    answers[1]!(portOk(undefined));
    await second;
    expect(chosen.mock.calls).toEqual([
      ['browser', '158.0.7'],
      ['browser', null],
    ]);
  });

  it('says that a choice was refused until the next command', async () => {
    const { answers, choose, install, refused } = setup();
    const first = choose('158.0.7');
    answers[0]!(refusal);
    await first;
    expect(refused.value).toBe(true);
    const second = install();
    expect(refused.value).toBe(false);
    answers[1]!(portOk(undefined));
    await second;
    expect(refused.value).toBe(false);
  });

  it('listens to the answer of the last command only', async () => {
    const { answers, choose, refused } = setup();
    const first = choose('158.0.7');
    const second = choose(null);
    answers[1]!(portOk(undefined));
    await second;
    answers[0]!(refusal);
    await first;
    expect(refused.value).toBe(false);
  });
});
