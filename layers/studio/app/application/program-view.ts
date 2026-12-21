import type { BridgeConnectionState } from './bridge-connection';

/** The "PGM" button of a scene row: `ready` puts the scene on Program, `blocked` waits for Bridge. */
export type SceneProgramAction = 'ready' | 'blocked' | null;

/** The "PGM" button of a scene row: none without Bridge or for the Program scene itself. */
export const sceneProgramAction = (
  input: { connected: boolean; canSetProgram: boolean; programSceneId: string | null },
  sceneId: string,
): SceneProgramAction => {
  if (!input.connected || input.programSceneId === sceneId) {
    return null;
  }
  return input.canSetProgram ? 'ready' : 'blocked';
};

/** What Studio can say about the Program scene, from what Bridge reports. */
export type ProgramView =
  /** No Bridge: Studio edits only, nothing is on Program. */
  | { kind: 'standalone' }
  /** Bridge is up but has no project yet. */
  | { kind: 'not_loaded' }
  /** Bridge has a project without scenes. */
  | { kind: 'empty' }
  | {
      kind: 'scene';
      sceneId: string;
      /** Name from this tab's document. `null` when Bridge runs a scene this document does not have. */
      name: string | null;
      /** The scene the editor shows is the one on Program. */
      activeIsProgram: boolean;
      /** Program is going out: RTMP is live. */
      onAir: boolean;
    };

/**
 * Program as Bridge reports it, named from this tab's document.
 *
 * Studio never guesses Program from its own clicks: `program.setScene` moves it only when Bridge
 * answers with a new `session.state`.
 */
export const programView = (
  bridge: BridgeConnectionState,
  scenes: readonly { id: string; name: string }[],
  activeSceneId: string | null,
): ProgramView => {
  if (bridge.status !== 'connected') {
    return { kind: 'standalone' };
  }
  const session = bridge.session;
  if (!session || session.revision === undefined || session.revision === null) {
    return { kind: 'not_loaded' };
  }
  const sceneId = session.programSceneId;
  if (!sceneId) {
    return { kind: 'empty' };
  }
  return {
    kind: 'scene',
    sceneId,
    name: scenes.find((scene) => scene.id === sceneId)?.name ?? null,
    activeIsProgram: activeSceneId === sceneId,
    onAir: session.state === 'running' && bridge.rtmp?.state === 'live',
  };
};
