import { describe, expect, it } from 'vitest';

import { isLoopbackBridge, previewWireFormat } from './preview-transport.domain';

describe('preview transport', () => {
  it('sends raw pictures to a Studio on the same computer by default', () => {
    expect(previewWireFormat('auto', 'http://127.0.0.1:9473')).toBe('raw');
    expect(previewWireFormat('auto', 'http://localhost:9473')).toBe('raw');
    expect(previewWireFormat('auto', 'http://[::1]:9473')).toBe('raw');
  });

  it('uses JPEG over the network by default', () => {
    expect(previewWireFormat('auto', 'http://192.168.1.20:9473')).toBe('jpeg');
    expect(previewWireFormat('auto', 'not a url')).toBe('jpeg');
  });

  it('keeps a manual choice wherever Bridge is', () => {
    expect(previewWireFormat('jpeg', 'http://127.0.0.1:9473')).toBe('jpeg');
    expect(previewWireFormat('raw', 'http://192.168.1.20:9473')).toBe('raw');
  });

  it('does not take a host that only starts like loopback', () => {
    expect(isLoopbackBridge('http://127.example.com')).toBe(false);
  });
});
