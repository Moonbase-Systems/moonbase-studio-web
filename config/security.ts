/**
 * Headers of the production build (`nuxt-security`, off in development). The module forbids camera,
 * microphone and display capture, `blob:` images and every other host by default. Studio needs them.
 * The browser asks only its own origin for the Bridge release: the Studio server asks GitHub (`/bridge-release.json`).
 */
export const securityHeaders = (bridgeUrl: string) => ({
  // `credentialless` would block browser sources: a page in an iframe must then send COEP itself.
  // Nothing in Studio needs cross-origin isolation.
  crossOriginEmbedderPolicy: false as const,
  contentSecurityPolicy: {
    // blob: project files and captured frames. https: avatars in alerts. Bridge: the MJPEG previews.
    'img-src': ["'self'", 'data:', 'blob:', 'https:', new URL(bridgeUrl).origin],
  },
  permissionsPolicy: {
    camera: ['self'],
    'display-capture': ['self'],
    fullscreen: ['self'],
    microphone: ['self'],
    // The Commander on a USB cable.
    serial: ['self'],
  },
});
