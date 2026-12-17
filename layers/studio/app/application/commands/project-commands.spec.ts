import { describe, expect, it } from 'vitest';

import { createTestContext } from '../../test-utils/studio-session-fixtures';
import type { StudioSession } from '../session';
import { createEmptyStudioSession } from '../session';
import { createStudioService } from '../studio.service';

describe('setMonitorDevice', () => {
  it('sets, clears and undoes the monitor output', () => {
    let session: StudioSession = createEmptyStudioSession();
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: createTestContext(['p1', 's1', 'h1', 'h2', 'h3', 'h4']),
    });
    service.initialize();
    service.createProject({ name: 'Demo' });

    const before = session.project!.history.past.length;
    expect(service.setMonitorDevice('  {out}  ').ok).toBe(true);
    expect(session.project!.settings.audio.monitorDeviceId).toBe('{out}');
    expect(session.project!.history.past).toHaveLength(before + 1);

    expect(service.setMonitorDevice('{out}').ok).toBe(true);
    expect(session.project!.history.past).toHaveLength(before + 1);

    expect(service.setMonitorDevice(null).ok).toBe(true);
    expect('monitorDeviceId' in session.project!.settings.audio).toBe(false);
    service.undo();
    expect(session.project!.settings.audio.monitorDeviceId).toBe('{out}');
  });
});
