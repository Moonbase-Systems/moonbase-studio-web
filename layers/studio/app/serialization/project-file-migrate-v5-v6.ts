type JsonRecord = Record<string, unknown>;

/** The director that replaces the built-in one of format 5. */
export const PODCAST_DIRECTOR_ID = 'moonbase.podcast';

/** Keys of format 5 `settings.director` and the fields of the podcast director that took them over. */
const SWITCHING_KEYS = {
  minShotMs: 'minShotMs',
  switchMargin: 'switchMargin',
  speakerHoldMs: 'speaker.holdMs',
  speechThresholdDb: 'speaker.thresholdDb',
} as const;

/** Analyses of format 5, each a tool of the podcast director with the same id. */
const ANALYSIS_IDS = ['speaker', 'shot', 'priority', 'occlusion', 'face'] as const;

const isRecord = (value: unknown): value is JsonRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const valuesOf = (settings: unknown): JsonRecord => {
  const values: JsonRecord = {};
  if (!isRecord(settings)) {
    return values;
  }
  for (const [from, to] of Object.entries(SWITCHING_KEYS)) {
    if (typeof settings[from] === 'number') {
      values[to] = settings[from];
    }
  }
  const analyses = isRecord(settings.analyses) ? settings.analyses : {};
  for (const id of ANALYSIS_IDS) {
    const analysis = analyses[id];
    if (!isRecord(analysis)) {
      continue;
    }
    if (typeof analysis.enabled === 'boolean') {
      values[`${id}.enabled`] = analysis.enabled;
    }
    if (typeof analysis.weight === 'number') {
      values[`${id}.weight`] = analysis.weight;
    }
  }
  return values;
};

/**
 * Format 6 moves the director into a plugin: `settings.director` becomes `{ plugin, values }`. A project with a
 * virtual studio used the built-in director, so it gets the podcast director with its old settings; another one
 * gets none. Runs only for formatVersion 5.
 */
export const migrateProjectFileV5ToV6 = (raw: unknown): unknown => {
  if (!isRecord(raw) || raw.formatVersion !== 5) {
    return raw;
  }
  const file: JsonRecord = structuredClone(raw);
  file.formatVersion = 6;
  const project = file.project;
  if (!isRecord(project) || !isRecord(project.settings)) {
    return file;
  }
  if (!isRecord(project.studio)) {
    project.settings.director = { plugin: null, values: {} };
    return file;
  }
  const values = valuesOf(project.settings.director);
  project.settings.director = {
    plugin: PODCAST_DIRECTOR_ID,
    values: Object.keys(values).length > 0 ? { [PODCAST_DIRECTOR_ID]: values } : {},
  };
  return file;
};
