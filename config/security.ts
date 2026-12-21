/**
 * Headers of the production build (`nuxt-security`, off in development). The module forbids camera,
 * microphone and display capture, `blob:` images and every other host by default. Studio needs them.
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
  },
});

/**
 * Headers of the public site (`nuxt-security`, off in development). The site is static, so the policy ends up in a
 * `<meta>` tag, where `frame-ancestors` does not work: nginx sends it (part K).
 *
 * Exceptions for later: WebGL has no CSP directive. `img-src blob:` only once Three.js builds textures from `blob:`.
 * Bridge files are plain links to github.com, not requests, so they need no `connect-src`. Videos from a CDN would
 * need its host in `media-src`. HSTS, COEP, `X-Frame-Options` and `Permissions-Policy` only work as HTTP headers, so
 * nginx sends them too.
 */
export const landingSecurityHeaders = () => ({
  contentSecurityPolicy: {
    // The GitHub releases API (part C).
    'connect-src': ["'self'", 'https://api.github.com'],
    // Videos from the same domain (part D).
    'media-src': ["'self'"],
    'img-src': ["'self'", 'data:'],
    'frame-ancestors': false as const,
  },
  permissionsPolicy: {
    camera: [] as string[],
    'display-capture': [] as string[],
    fullscreen: [] as string[],
    geolocation: [] as string[],
    microphone: [] as string[],
  },
});
