/**
 * The document open in Studio, saved or not, kept so a reload brings it back (the working copy).
 *
 * It is not a saved project: it does not appear in the project list, and opening another
 * project replaces it. Saving still writes to the project list as before.
 */
export type WorkingCopy = {
  /** `serializeProjectFile` output. */
  file: string;
  /** The copy has changes that are not in the project list. */
  dirty: boolean;
  /** Bridge revision of this document, so a reload does not send it again. */
  revision: number | null;
  /** When the copy was written. */
  savedAt: string;
};

export type WorkingCopyStore = {
  load(): Promise<WorkingCopy | null>;
  save(copy: WorkingCopy): Promise<void>;
  /** Drops the copy: the open project was closed or deleted. */
  clear(): Promise<void>;
};

/** Delay after the last committed change before the copy is written. */
export const WORKING_COPY_DELAY_MS = 300;

/** Byte-store namespace of the working copy's assets, apart from saved projects. */
export const WORKING_COPY_BYTES_ID = 'working-copy';

export const isWorkingCopy = (value: unknown): value is WorkingCopy => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const copy = value as Record<string, unknown>;
  return (
    typeof copy.file === 'string' &&
    typeof copy.dirty === 'boolean' &&
    (copy.revision === null || typeof copy.revision === 'number') &&
    typeof copy.savedAt === 'string'
  );
};
