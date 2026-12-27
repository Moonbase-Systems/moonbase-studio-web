import { describe, expect, it, vi } from 'vitest';

import { createWebSerialTransport, type SerialPortLike } from './web-serial-transport';

const named = (name: string) => Object.assign(new Error(name), { name });

const fakePort = () => {
  let source: ReadableStreamDefaultController<Uint8Array> | undefined;
  const written: Uint8Array[] = [];
  const port: SerialPortLike = {
    readable: new ReadableStream({ start: (controller) => void (source = controller) }),
    writable: new WritableStream({ write: (chunk) => void written.push(chunk) }),
    open: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  return {
    port,
    written,
    send: (chunk: Uint8Array) => source?.enqueue(chunk),
    pull: () => source?.error(named('NetworkError')),
  };
};

const handlers = () => ({ onBytes: vi.fn(), onLost: vi.fn() });

describe('web serial transport', () => {
  it('carries bytes both ways and lets the port go', async () => {
    const { port, written, send } = fakePort();
    const given = handlers();
    const wire = await createWebSerialTransport(async () => port).open(given);
    send(new Uint8Array([1, 2]));
    wire.write(new Uint8Array([3]));
    await vi.waitFor(() => expect(given.onBytes).toHaveBeenCalledWith(new Uint8Array([1, 2])));
    await wire.close();
    expect(written).toEqual([new Uint8Array([3])]);
    expect(port.close).toHaveBeenCalledOnce();
    expect(given.onLost).not.toHaveBeenCalled();
  });

  it('reports a cable that is pulled out once', async () => {
    const { port, pull } = fakePort();
    const given = handlers();
    const wire = await createWebSerialTransport(async () => port).open(given);
    pull();
    await vi.waitFor(() => expect(given.onLost).toHaveBeenCalledOnce());
    await wire.close();
    expect(port.close).toHaveBeenCalledOnce();
    expect(given.onLost).toHaveBeenCalledOnce();
  });

  it.each([
    ['NotFoundError', 'cancelled'],
    ['SecurityError', 'failed'],
  ])('tells a %s of the port list', async (name, reason) => {
    const transport = createWebSerialTransport(() => Promise.reject(named(name)));
    await expect(transport.open(handlers())).rejects.toMatchObject({ reason });
  });

  it('tells a port that another program holds', async () => {
    const { port } = fakePort();
    port.open = () => Promise.reject(named('NetworkError'));
    await expect(createWebSerialTransport(async () => port).open(handlers())).rejects.toMatchObject({
      reason: 'port-busy',
    });
  });
});
