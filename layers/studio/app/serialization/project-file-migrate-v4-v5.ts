type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Format 5 adds `project.studio`, `scene.settings.director` and `project.settings.director`.
 * All are optional, so the step only raises the number. Runs only for formatVersion 4.
 */
export const migrateProjectFileV4ToV5 = (raw: unknown): unknown => {
  if (!isRecord(raw) || raw.formatVersion !== 4) {
    return raw;
  }
  const file: JsonRecord = structuredClone(raw);
  file.formatVersion = 5;
  return file;
};
