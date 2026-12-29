// Computed constants
const IS_DEV = process.env.ENVIRONMENT === 'development';

// Core layer constants. The full commit SHA, so every build of one Studio commit gets the same layer.
const CORE_LAYER_COMMIT = 'e42ce6dd1d6b9ecdd6a670ca069c0c5c54396429';
const CORE_LAYER_REPO = `github:Moonbase-Systems/moonbase-core#${CORE_LAYER_COMMIT}`;
const CORE_LAYER_DEV_PATH = process.env.CORE_LAYER_PATH ?? '../moonbase-core';
const CORE_LAYER_PATH = IS_DEV ? CORE_LAYER_DEV_PATH : CORE_LAYER_REPO;

// Local Bridge process. `127.0.0.1`, not `localhost`: Bridge listens on IPv4 loopback only.
const BRIDGE_URL = process.env.PUBLIC_BRIDGE_URL || 'http://127.0.0.1:9473';

// Other constants
const COOKIE_MAX_AGE_DAYS = 30;

export { BRIDGE_URL, COOKIE_MAX_AGE_DAYS, CORE_LAYER_PATH, IS_DEV };
