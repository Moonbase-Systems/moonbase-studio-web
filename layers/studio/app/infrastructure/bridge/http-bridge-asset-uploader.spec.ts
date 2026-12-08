import { describe, expect, it } from 'vitest';

import { createHttpBridgeAssetUploader } from './http-bridge-asset-uploader';

const DIGEST = 'a'.repeat(64);

type Call = { url: string; init: RequestInit };

const fakeFetch = (answer: () => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer();
  };
  return { calls, fetch };
};

describe('http bridge asset uploader', () => {
  it('asks Bridge which digests it lacks', async () => {
    const { calls, fetch } = fakeFetch(() => Response.json({ sha256: [DIGEST] }));
    const uploader = createHttpBridgeAssetUploader({ baseUrl: 'http://127.0.0.1:4500', fetch });

    const result = await uploader.missing([DIGEST, 'b'.repeat(64)]);

    expect(result).toEqual({ ok: true, value: [DIGEST] });
    expect(calls[0]!.url).toBe('http://127.0.0.1:4500/assets/missing');
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ sha256: [DIGEST, 'b'.repeat(64)] });
  });

  it('puts the bytes under their digest', async () => {
    const { calls, fetch } = fakeFetch(() => new Response(null, { status: 204 }));
    const uploader = createHttpBridgeAssetUploader({ baseUrl: 'http://127.0.0.1:4500/', fetch });
    const bytes = new Blob(['png']);

    expect(await uploader.upload(DIGEST, bytes)).toEqual({ ok: true, value: undefined });
    expect(calls[0]!.url).toBe(`http://127.0.0.1:4500/assets/${DIGEST}`);
    expect(calls[0]!.init.method).toBe('PUT');
    expect(calls[0]!.init.body).toBe(bytes);
  });

  it('reports a refusal by status', async () => {
    const { fetch } = fakeFetch(() => new Response(null, { status: 413 }));
    const uploader = createHttpBridgeAssetUploader({ baseUrl: 'http://127.0.0.1:4500', fetch });

    expect(await uploader.upload(DIGEST, new Blob(['x']))).toEqual({ ok: false, error: { kind: 'http', status: 413 } });
  });

  it('reports a network failure and a malformed answer', async () => {
    const down = createHttpBridgeAssetUploader({
      baseUrl: 'http://127.0.0.1:4500',
      fetch: () => Promise.reject(new Error('refused')),
    });
    expect(await down.missing([DIGEST])).toEqual({ ok: false, error: { kind: 'network', message: 'refused' } });

    const odd = createHttpBridgeAssetUploader({
      baseUrl: 'http://127.0.0.1:4500',
      fetch: async () => Response.json({ files: [] }),
    });
    const result = await odd.missing([DIGEST]);
    expect(result.ok).toBe(false);
  });
});
