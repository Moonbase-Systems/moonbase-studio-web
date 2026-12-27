/**
 * "Download" in the Director tab opens the Packages tab. The button leaves the page with its tab,
 * so the Packages tab takes the focus once, on its next mount. Opening the tab by hand does not.
 */
let requested = false;

export const requestPackagesFocus = (): void => {
  requested = true;
};

export const takePackagesFocusRequest = (): boolean => {
  const was = requested;
  requested = false;
  return was;
};
