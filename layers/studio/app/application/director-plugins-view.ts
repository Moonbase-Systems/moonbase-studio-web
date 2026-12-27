/** The "Director" tab: which plugin the project uses, what Bridge found and the form of its settings. */
import type {
  DirectorPlugin,
  DirectorPluginsStatePayload,
  PluginField,
  PluginState,
} from '../models/bridge/contract.generated';
import type { DirectorPluginSettings, DirectorValue } from '../models/studio.domain';
import type { DirectorAvailability } from './director-bar-view';
import { cleanFieldValue, isKnownField, pluginText, pluginValueKey } from './director-plugin-values';

/** The plugin with this id among the folders Bridge found. An `invalid` folder has no id. */
export const findPlugin = (plugins: DirectorPluginsStatePayload | null, id: string | null): DirectorPlugin | null =>
  id === null ? null : (plugins?.plugins.find((plugin) => plugin.id === id && plugin.state !== 'invalid') ?? null);

export type PluginErrorKey =
  | 'manifestInvalid'
  | 'apiUnsupported'
  | 'duplicateId'
  | 'spawnFailed'
  | 'handshakeTimeout'
  | 'exited'
  | 'silent'
  | 'protocol'
  | 'unknown';

const ERROR_KEYS: Record<string, PluginErrorKey> = {
  manifest_invalid: 'manifestInvalid',
  api_unsupported: 'apiUnsupported',
  duplicate_id: 'duplicateId',
  spawn_failed: 'spawnFailed',
  handshake_timeout: 'handshakeTimeout',
  exited: 'exited',
  silent: 'silent',
  protocol: 'protocol',
};

export type PluginProblem = { key: PluginErrorKey; message: string };

const problemOf = (plugin: DirectorPlugin): PluginProblem | null =>
  plugin.error ? { key: ERROR_KEYS[plugin.error.code] ?? 'unknown', message: plugin.error.message } : null;

export type DirectorChoice = {
  id: string;
  name: string;
  version: string;
  description: string;
  state: Exclude<PluginState, 'invalid'>;
  problem: PluginProblem | null;
  chosen: boolean;
  /** `false` for a plugin without a program for this computer, unless it is the chosen one. */
  selectable: boolean;
  /** What the plugin reads beside the levels, in the order the card names it. */
  uses: PluginUse[];
};

/** `microphones`: their sound (`inputs.audio`). `cameras`: their pictures (`inputs.frames`). */
export type PluginUse = 'microphones' | 'cameras';

const usesOf = ({ inputs }: DirectorPlugin): PluginUse[] => [
  ...(inputs?.audio ? (['microphones'] as const) : []),
  ...(inputs?.frames ? (['cameras'] as const) : []),
];

export type InvalidFolder = { folder: string; problem: PluginProblem };

export type DirectorConnection =
  /** No connection to Bridge (or an incompatible one). */
  | 'offline'
  /** Bridge has no `director_plugins`. */
  | 'old-bridge'
  /** The feature is there, `director.plugins.state` has not come yet. */
  | 'waiting'
  | 'ready';

export type DirectorTabView = {
  connection: DirectorConnection;
  /** The plugin of this project, from the document. */
  chosenId: string | null;
  choices: DirectorChoice[];
  invalid: InvalidFolder[];
  /** The project names a plugin Bridge did not find. */
  missingId: string | null;
  /** The directors folder, `null` without a list. */
  dir: string | null;
  canOpenFolder: boolean;
  /** No folder with a plugin at all. */
  empty: boolean;
  /** The chosen plugin failed and Bridge runs this project, so it can be started again. */
  canRestart: boolean;
};

export const directorConnection = (
  availability: DirectorAvailability,
  plugins: DirectorPluginsStatePayload | null,
): DirectorConnection => {
  if (availability === 'offline' || availability === 'incompatible') {
    return 'offline';
  }
  if (availability === 'old-bridge') {
    return 'old-bridge';
  }
  return plugins ? 'ready' : 'waiting';
};

export const directorTabView = (input: {
  availability: DirectorAvailability;
  plugins: DirectorPluginsStatePayload | null;
  chosenId: string | null;
  locale: string;
}): DirectorTabView => {
  const { availability, chosenId, locale } = input;
  const connection = directorConnection(availability, input.plugins);
  const plugins = connection === 'ready' ? input.plugins : null;
  const all = plugins?.plugins ?? [];
  const choices = all.flatMap((plugin): DirectorChoice[] =>
    !plugin.id || plugin.state === 'invalid'
      ? []
      : [
          {
            id: plugin.id,
            name: pluginText(plugin.name, locale) || plugin.id,
            version: plugin.version ?? '',
            description: pluginText(plugin.description, locale),
            state: plugin.state,
            problem: problemOf(plugin),
            chosen: plugin.id === chosenId,
            selectable: plugin.state !== 'unsupported' || plugin.id === chosenId,
            uses: usesOf(plugin),
          },
        ],
  );
  const invalid = all.flatMap((plugin): InvalidFolder[] =>
    plugin.state === 'invalid'
      ? [{ folder: plugin.folder, problem: problemOf(plugin) ?? { key: 'unknown', message: '' } }]
      : [],
  );
  const chosen = choices.find((choice) => choice.chosen) ?? null;
  return {
    connection,
    chosenId,
    choices,
    invalid,
    missingId: plugins && chosenId !== null && !chosen ? chosenId : null,
    dir: plugins?.dir ?? null,
    canOpenFolder: plugins?.canOpenFolder === true,
    empty: plugins !== null && all.length === 0,
    canRestart: availability === 'ready' && chosen?.state === 'failed',
  };
};

export type DirectorFormField = {
  /** Key in `settings.director.values[pluginId]`. */
  key: string;
  type: PluginField['type'];
  label: string;
  description: string;
  unit: string;
  /** What Bridge gives the plugin. */
  value: DirectorValue;
  /** The stored value differs from the default, so "reset" has something to do. */
  canReset: boolean;
  min: number | null;
  max: number | null;
  step: number | null;
  options: { value: string; label: string }[];
};

export type DirectorFormGroup = {
  /** `null` for the general settings. */
  toolId: string | null;
  title: string;
  description: string;
  fields: DirectorFormField[];
};

const formField = (
  toolId: string | null,
  field: PluginField,
  stored: DirectorPluginSettings,
  locale: string,
): DirectorFormField => {
  const key = pluginValueKey(toolId, field.id);
  const value = cleanFieldValue(field, stored[key]);
  const numeric = field.type === 'slider' || field.type === 'number' ? field : null;
  return {
    key,
    type: field.type,
    label: pluginText(field.name, locale) || field.id,
    description: pluginText(field.description, locale),
    unit: numeric?.unit ?? '',
    value,
    canReset: stored[key] !== undefined && value !== field.default,
    min: numeric?.min ?? null,
    max: numeric?.max ?? null,
    step: numeric?.step ?? null,
    options:
      field.type === 'select'
        ? field.options.map((option) => ({
            value: option.value,
            label: pluginText(option.name, locale) || option.value,
          }))
        : [],
  };
};

/** General fields first, then one group per tool. A group without a field Studio can draw is left out. */
export const directorFormView = (
  plugin: Pick<DirectorPlugin, 'fields' | 'tools'>,
  stored: DirectorPluginSettings | undefined,
  locale: string,
): DirectorFormGroup[] => {
  const values = stored ?? {};
  const group = (
    toolId: string | null,
    title: string,
    description: string,
    fields: PluginField[],
  ): DirectorFormGroup => ({
    toolId,
    title,
    description,
    fields: fields.filter(isKnownField).map((field) => formField(toolId, field, values, locale)),
  });
  return [
    group(null, '', '', plugin.fields ?? []),
    ...(plugin.tools ?? []).map((tool) =>
      group(tool.id, pluginText(tool.name, locale) || tool.id, pluginText(tool.description, locale), tool.fields),
    ),
  ].filter((entry) => entry.fields.length > 0);
};
