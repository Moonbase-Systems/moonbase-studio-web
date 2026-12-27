import type { ScreenPickedPayload, ScreenPickTarget, SourceError } from '../models/bridge/contract.generated';
import type { BridgeCommandError } from '../ports/bridge-client';
import type { PortResult } from '../ports/result';

/** Every screen or window picked through the system dialog of Linux starts with this. */
export const BRIDGE_PORTAL_PREFIX = 'portal:';

export const isPortalScreen = (id: string | null | undefined): boolean => Boolean(id?.startsWith(BRIDGE_PORTAL_PREFIX));

/** Why a pick in the system dialog gave nothing. */
export type ScreenPickProblem = 'busy' | 'denied' | 'unsupported' | 'failed' | 'disconnected';

export type ScreenPickStep =
  | { kind: 'picked'; id: string; target: ScreenPickTarget; width?: number; height?: number }
  | { kind: 'cancelled' }
  | { kind: 'problem'; problem: ScreenPickProblem };

const problem = (value: ScreenPickProblem): ScreenPickStep => ({ kind: 'problem', problem: value });

const failureOf = (code: string | null | undefined): ScreenPickProblem => {
  switch (code) {
    case 'permission_denied':
      return 'denied';
    case 'unsupported':
      return 'unsupported';
    default:
      return 'failed';
  }
};

/** What Studio does with the answer to `screen.pick`. */
export const readScreenPick = (answer: PortResult<ScreenPickedPayload, BridgeCommandError>): ScreenPickStep => {
  if (!answer.ok) {
    return problem(answer.error.kind === 'not-connected' ? 'disconnected' : 'failed');
  }
  const { outcome, displayId, captureTarget, width, height, code } = answer.value;
  switch (outcome) {
    case 'cancelled':
      return { kind: 'cancelled' };
    case 'busy':
      return problem('busy');
    case 'picked':
      if (!isPortalScreen(displayId) || !displayId || !captureTarget) {
        return problem('failed');
      }
      return {
        kind: 'picked',
        id: displayId,
        target: captureTarget,
        ...(width && height ? { width, height } : {}),
      };
    default:
      return problem(failureOf(code));
  }
};

/**
 * Why a screen source has to be picked again. `elsewhere`: it was picked on another system.
 * `stopped`: Bridge on Linux may not show it, because sharing was stopped or this computer never
 * picked it.
 */
export type ScreenRepickReason = 'elsewhere' | 'stopped';

export const screenRepickReason = (
  pick: string,
  error: Pick<SourceError, 'code'> | undefined,
): ScreenRepickReason | null => {
  if (pick === 'elsewhere') {
    return 'elsewhere';
  }
  return pick === 'portal' && error?.code === 'permission_denied' ? 'stopped' : null;
};
