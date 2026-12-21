/** The address of the Bridge installer, only when it is a valid `https:` URL. */
export const bridgeDownloadHref = (url: unknown): string | null => {
  if (typeof url !== 'string' || url === '') {
    return null;
  }
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
};
