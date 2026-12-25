import { readScreenPick } from '../application/bridge-portal';
import type { ScreenPickTarget } from '../models/bridge/contract.generated';
import type { ElementId, SceneId } from '../models/ids.domain';
import { outputFrame } from '../models/output-profile.domain';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';

export type SystemScreenPickRequest = {
  sceneId: SceneId;
  elementId: ElementId;
  target: ScreenPickTarget;
  /** Name of the source: the system gives no title. */
  name: string;
};

/**
 * Picks the screen or window of a layer in the system dialog of Linux. A pick is one step of undo,
 * a cancelled dialog changes nothing. One dialog at a time.
 */
export const useSystemScreenPick = () => {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();

  const pick = async ({ sceneId, elementId, target, name }: SystemScreenPickRequest): Promise<void> => {
    if (bridge.systemPick?.state === 'waiting') {
      return;
    }
    const projectId = store.project?.id;
    bridge.setSystemPick({ elementId, state: 'waiting' });
    const step = readScreenPick(await bridge.pickScreen(target));
    if (step.kind === 'problem') {
      bridge.setSystemPick({ elementId, state: step.problem });
      return;
    }
    bridge.setSystemPick(null);
    // Minutes may have passed: another project may be open now.
    if (step.kind !== 'picked' || store.project?.id !== projectId || !store.project) {
      return;
    }
    const frame = outputFrame(store.project);
    store.assignScreenDisplay(sceneId, elementId, {
      id: step.id,
      name,
      target: step.target,
      width: step.width ?? frame.width,
      height: step.height ?? frame.height,
    });
  };

  return { pick };
};
