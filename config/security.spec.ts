import { describe, expect, it } from 'vitest';

import { securityHeaders } from './security';

describe('securityHeaders', () => {
  it('lets Studio open its devices and nobody else', () => {
    const { permissionsPolicy } = securityHeaders('http://127.0.0.1:9473');
    expect(permissionsPolicy.camera).toEqual(['self']);
    expect(permissionsPolicy.microphone).toEqual(['self']);
    expect(permissionsPolicy['display-capture']).toEqual(['self']);
  });

  it('allows pictures from the project, from Bridge and from https', () => {
    const { contentSecurityPolicy } = securityHeaders('http://127.0.0.1:9573/some/path');
    expect(contentSecurityPolicy['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https:', 'http://127.0.0.1:9573']);
  });

  it('does not isolate the page, so browser sources load', () => {
    expect(securityHeaders('http://127.0.0.1:9473').crossOriginEmbedderPolicy).toBe(false);
  });
});
