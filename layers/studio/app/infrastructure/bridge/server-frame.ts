import type { HealthResponse, ServerFrame, Version } from '../../models/bridge/contract.generated';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isVersion = (value: unknown): value is Version =>
  isRecord(value) && Number.isInteger(value.major) && Number.isInteger(value.minor);

/**
 * Reads one text frame from Bridge.
 *
 * Checks the envelope and the parts Studio relies on before the handshake ends
 * (`bridge.hello` contract, answer ids). Payloads of later events are trusted to match
 * the generated contract types. `null` means the bytes are not a frame.
 */
export const parseServerFrame = (text: string): ServerFrame | null => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.type !== 'string' || !isRecord(value.payload)) {
    return null;
  }
  if (value.id !== undefined && value.id !== null && typeof value.id !== 'string') {
    return null;
  }
  const { payload } = value;
  switch (value.type) {
    case 'bridge.hello':
      if (!isVersion(payload.contract) || typeof payload.bridgeVersion !== 'string') {
        return null;
      }
      break;
    case 'ack':
      if (typeof value.id !== 'string') {
        return null;
      }
      break;
    case 'error':
      if (typeof payload.code !== 'string') {
        return null;
      }
      break;
    default:
      break;
  }
  return value as ServerFrame;
};

/** Reads the body of `GET /health`. */
export const parseHealthResponse = (value: unknown): HealthResponse | null => {
  if (
    !isRecord(value) ||
    !isVersion(value.contract) ||
    typeof value.bridgeVersion !== 'string' ||
    typeof value.os !== 'string' ||
    typeof value.arch !== 'string'
  ) {
    return null;
  }
  return value as unknown as HealthResponse;
};
