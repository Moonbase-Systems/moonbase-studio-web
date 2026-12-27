/**
 * A file system path cut after every separator (`\` or `/`), so a view can allow a line break there
 * and nowhere else. The parts joined give the path again.
 */
export const pathSegments = (path: string): string[] => path.match(/[^\\/]*[\\/]+|[^\\/]+/g) ?? [];
