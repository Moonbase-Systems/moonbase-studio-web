import { describe, expect, it, vi } from 'vitest';

import type { BridgeProjectSyncEvent } from '../../application/bridge-project-sync';
import type { ProjectFile } from '../../models/project.domain';
import type { BridgeClient } from '../../ports/bridge-client';
import { portErr, portOk } from '../../ports/result';
import { createValidProjectFile } from '../../test-utils/project-fixtures';
import { createBridgeProjectSyncDriver, MAX_PROJECT_BYTES } from './bridge-project-sync-driver';

const T = 1_764_000_000_000;

const ready: BridgeProjectSyncEvent = {
  kind: 'bridge_ready',
  session: 'connected',
  revision: null,
  formats: [4],
  formatVersion: 4,
  now: T,
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const setup = (send: BridgeClient['send'], document: () => ProjectFile | null = createValidProjectFile) => {
  const states: unknown[] = [];
  const driver = createBridgeProjectSyncDriver({ send, document, onState: (state) => states.push(state) });
  return { driver, states };
};

describe('bridge project sync driver', () => {
  it('sends the newest document with the revision the reducer chose', async () => {
    let file = createValidProjectFile();
    const send = vi.fn<BridgeClient['send']>().mockResolvedValue(portOk(undefined));
    const { driver } = setup(send, () => file);

    driver.dispatch({ kind: 'project_opened', now: T, projectId: 'p1' });
    driver.dispatch(ready);
    await flush();
    expect(send).toHaveBeenCalledWith('session.load', { revision: T * 1000, project: file });
    expect(driver.getState().bridge).toBe(T * 1000);

    file = { ...file, project: { ...file.project, name: 'Renamed' } };
    driver.dispatch({ kind: 'document_changed', now: T + 1 });
    await flush();
    expect(send).toHaveBeenLastCalledWith('project.update', {
      revision: (T + 1) * 1000,
      baseRevision: T * 1000,
      project: file,
    });
  });

  it('feeds a rejection with its details back to the reducer', async () => {
    const send = vi.fn<BridgeClient['send']>().mockResolvedValue(
      portErr({
        kind: 'rejected',
        code: 'invalid_project',
        message: 'bad field',
        details: { path: 'project.scenes[0].elements' },
      }),
    );
    const { driver } = setup(send);
    driver.dispatch({ kind: 'project_opened', now: T, projectId: 'p1' });
    driver.dispatch(ready);
    await flush();
    expect(driver.getState().refused).toMatchObject({
      kind: 'invalid_project',
      details: { path: 'project.scenes[0].elements' },
    });
  });

  it('does not send a document above the frame limit', async () => {
    const send = vi.fn<BridgeClient['send']>();
    const huge = createValidProjectFile();
    huge.project.metadata.description = 'x'.repeat(MAX_PROJECT_BYTES + 1);
    const { driver } = setup(send, () => huge);
    driver.dispatch({ kind: 'project_opened', now: T, projectId: 'p1' });
    driver.dispatch(ready);
    await flush();
    expect(send).not.toHaveBeenCalled();
    expect(driver.getState().refused).toMatchObject({ kind: 'too_large' });
  });

  it('sends nothing when the project closed before the command went out', async () => {
    const send = vi.fn<BridgeClient['send']>();
    const { driver } = setup(send, () => null);
    driver.dispatch({ kind: 'project_opened', now: T, projectId: 'p1' });
    driver.dispatch(ready);
    await flush();
    expect(send).not.toHaveBeenCalled();
  });
});
