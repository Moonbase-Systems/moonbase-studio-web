/** Hands a text to the browser as a file to save. */
export const saveTextFile = (text: string, name: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  // The browser takes the content after the click has ended.
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
