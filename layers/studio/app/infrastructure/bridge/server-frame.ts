import type { HealthResponse, ServerFrame, Version } from '../../models/bridge/contract.generated';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isVersion = (value: unknown): value is Version =>
  isRecord(value) && Number.isInteger(value.major) && Number.isInteger(value.minor);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isOptionalText = (value: unknown) => value === undefined || value === null || isText(value);

const isOptionalNumber = (value: unknown) => value === undefined || value === null || isFiniteNumber(value);
const isOptionalModuleError = (value: unknown) =>
  value === undefined || value === null || (isRecord(value) && isText(value.code));

/** `versions` of a package (contract 1.24): the choice, the list, and where the next version is. */
const isModuleVersions = (value: unknown): boolean =>
  isRecord(value) &&
  isOptionalText(value.chosen) &&
  Array.isArray(value.offered) &&
  value.offered.every(
    (entry) =>
      isRecord(entry) &&
      isText(entry.version) &&
      isFiniteNumber(entry.sizeBytes) &&
      typeof entry.installed === 'boolean',
  ) &&
  (value.next === undefined ||
    value.next === null ||
    (isRecord(value.next) &&
      isText(value.next.version) &&
      isText(value.next.state) &&
      isOptionalNumber(value.next.progress) &&
      isOptionalModuleError(value.next.error))) &&
  (value.notice === undefined ||
    value.notice === null ||
    (isRecord(value.notice) && isText(value.notice.code) && isText(value.notice.version)));

/** The parts of `director.modules.state` the options read: a list of packages with a state and signals. */
const isModulesState = (payload: Record<string, unknown>): boolean =>
  Array.isArray(payload.modules) &&
  payload.modules.every(
    (module) =>
      isRecord(module) &&
      isText(module.id) &&
      isText(module.state) &&
      Array.isArray(module.signals) &&
      module.signals.every(isText) &&
      isOptionalNumber(module.progress) &&
      (module.sizeBytes === undefined || isFiniteNumber(module.sizeBytes)) &&
      isOptionalModuleError(module.error) &&
      // `version` is shown only with `versions`.
      (module.versions === undefined ||
        module.versions === null ||
        (isText(module.version) && isModuleVersions(module.versions))),
  );

/** `hotkeys.state` as the shortcut options read it: a switch and the keys of each action. */
const isHotkeysState = (payload: Record<string, unknown>): boolean =>
  typeof payload.enabled === 'boolean' &&
  Array.isArray(payload.bindings) &&
  payload.bindings.every(
    (binding) =>
      isRecord(binding) &&
      isText(binding.action) &&
      isRecord(binding.keys) &&
      Array.isArray(binding.keys.modifiers) &&
      binding.keys.modifiers.every(isText) &&
      isText(binding.keys.code) &&
      typeof binding.registered === 'boolean' &&
      isOptionalText(binding.systemKeys),
  );

/** `screen.picked` as the screen inspector reads it. */
const isScreenPicked = (payload: Record<string, unknown>): boolean =>
  isText(payload.commandId) &&
  ['picked', 'cancelled', 'busy', 'failed'].includes(payload.outcome as string) &&
  isOptionalText(payload.displayId) &&
  isOptionalText(payload.code) &&
  (payload.captureTarget === undefined ||
    payload.captureTarget === null ||
    payload.captureTarget === 'display' ||
    payload.captureTarget === 'window') &&
  [payload.width, payload.height].every((size) => size === undefined || size === null || isFiniteNumber(size));

/** A setting of a director manifest as the form draws it. A type of a later API is let through and not drawn. */
const isPluginField = (field: unknown): boolean => {
  if (!isRecord(field) || !isText(field.id) || !isText(field.type)) {
    return false;
  }
  switch (field.type) {
    case 'toggle':
      return typeof field.default === 'boolean';
    case 'slider':
      return [field.default, field.min, field.max, field.step].every(isFiniteNumber);
    case 'number':
      return [field.default, field.min, field.max].every(isFiniteNumber) && isOptionalNumber(field.step);
    case 'select':
      return (
        isText(field.default) &&
        Array.isArray(field.options) &&
        field.options.every((option) => isRecord(option) && isText(option.value))
      );
    default:
      return true;
  }
};

const isOptionalList = (value: unknown, item: (entry: unknown) => boolean): boolean =>
  value === undefined || (Array.isArray(value) && value.every(item));

const isOptionalMap = (value: unknown): boolean => value === undefined || isRecord(value);

/** `director.plugins.state` as the director tab and the board read it (contract 1.27). */
const isPluginsState = (payload: Record<string, unknown>): boolean => {
  const selected = payload.selected;
  return (
    isText(payload.dir) &&
    (payload.canOpenFolder === undefined || typeof payload.canOpenFolder === 'boolean') &&
    (selected === undefined ||
      selected === null ||
      (isRecord(selected) && isText(selected.id) && typeof selected.installed === 'boolean')) &&
    Array.isArray(payload.plugins) &&
    payload.plugins.every(
      (plugin) =>
        isRecord(plugin) &&
        isText(plugin.folder) &&
        isText(plugin.state) &&
        isOptionalText(plugin.id) &&
        isOptionalModuleError(plugin.error) &&
        isOptionalList(plugin.fields, isPluginField) &&
        isOptionalList(
          plugin.tools,
          (tool) => isRecord(tool) && isText(tool.id) && Array.isArray(tool.fields) && tool.fields.every(isPluginField),
        ) &&
        isOptionalMap(plugin.reasons) &&
        isOptionalMap(plugin.signals),
    )
  );
};

/** The announced scene and its reason (contract 1.27). */
const isDirectorNext = (next: unknown): boolean =>
  isRecord(next) &&
  isText(next.id) &&
  isText(next.sceneId) &&
  isOptionalText(next.at) &&
  isRecord(next.reason) &&
  isText(next.reason.code) &&
  isOptionalText(next.reason.personId) &&
  isOptionalText(next.reason.cameraId);

/** The parts of `director.state` the director bar reads. Anything else in the payload is trusted. */
const isDirectorState = (payload: Record<string, unknown>): boolean => {
  if (payload.mode !== 'auto' && payload.mode !== 'manual') {
    return false;
  }
  if (payload.failed !== undefined && typeof payload.failed !== 'boolean') {
    return false;
  }
  if (payload.paused !== undefined && typeof payload.paused !== 'boolean') {
    return false;
  }
  const decision = payload.decision;
  if (decision !== undefined && decision !== null) {
    if (!isRecord(decision) || !isText(decision.sceneId) || !isText(decision.at) || !isRecord(decision.reason)) {
      return false;
    }
    const reason = decision.reason;
    if (!isText(reason.code) || !isOptionalText(reason.personId) || !isOptionalText(reason.cameraId)) {
      return false;
    }
  }
  if (!isOptionalText(payload.plugin)) {
    return false;
  }
  if (payload.next !== undefined && payload.next !== null && !isDirectorNext(payload.next)) {
    return false;
  }
  if (!Array.isArray(payload.signals) || !Array.isArray(payload.scores)) {
    return false;
  }
  const signalsOk = payload.signals.every(
    (signal) =>
      isRecord(signal) &&
      isText(signal.kind) &&
      isRecord(signal.subject) &&
      isText(signal.subject.type) &&
      isText(signal.subject.id) &&
      isFiniteNumber(signal.value),
  );
  const scoresOk = payload.scores.every(
    (score) =>
      isRecord(score) &&
      isText(score.sceneId) &&
      isFiniteNumber(score.score) &&
      Array.isArray(score.contributions) &&
      score.contributions.every((part) => isRecord(part) && isText(part.rule) && isFiniteNumber(part.value)),
  );
  return signalsOk && scoresOk;
};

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
    case 'screen.picked':
      if (!isScreenPicked(payload)) {
        return null;
      }
      break;
    case 'director.state':
      if (!isDirectorState(payload)) {
        return null;
      }
      break;
    case 'director.modules.state':
      if (!isModulesState(payload)) {
        return null;
      }
      break;
    case 'director.plugins.state':
      if (!isPluginsState(payload)) {
        return null;
      }
      break;
    case 'hotkeys.state':
      if (!isHotkeysState(payload)) {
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
