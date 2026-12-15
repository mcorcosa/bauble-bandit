import { afterEach, expect, it, vi } from 'vitest';
import { Application, Assets, DOMAdapter, loadTextures, Texture, WorkerManager } from 'pixi.js';
import { PixiShell } from '../src/presentation/PixiShell';

afterEach(() => {
  Assets.setPreferences({ preferWorkers: true });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('uses the document fetch path at Facebook startup and rejects its HTTP failures before decoding', async () => {
  const url = './assets/good-v1/button_ice_square.png';
  const load = async () => {
    const texture = await loadTextures.load!(url, { src: url, alias: [url], data: {} }, Assets.loader);
    if (!(texture instanceof Texture)) throw new Error('Pixi did not return a texture');
    return texture;
  };
  const decode = vi.fn(async () => ({ width: 8, height: 8 }));
  vi.stubGlobal('createImageBitmap', decode);
  vi.spyOn(WorkerManager, 'isImageBitmapSupported').mockResolvedValue(true);
  const worker = vi.spyOn(WorkerManager, 'loadImageBitmap').mockRejectedValue(
    new Error(`[WorkerManager.loadImageBitmap] Failed to fetch ${url}: 403 Forbidden`),
  );
  const blob = new Blob(['fixture'], { type: 'image/png' });
  const fetch = vi.spyOn(DOMAdapter.get(), 'fetch').mockResolvedValue(new Response(blob));

  await expect(load()).rejects.toThrow('403 Forbidden');
  expect(worker).toHaveBeenCalledWith(url, expect.any(Object));
  expect(decode).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();

  let atPreload: Promise<Texture> | undefined;
  vi.spyOn(Application.prototype, 'init').mockImplementation(async function (this: Application) {
    Object.defineProperty(this, 'renderer', { value: { on: vi.fn() } });
  });
  vi.spyOn(PixiShell.prototype, 'loading').mockImplementation(() => {});
  vi.spyOn(PixiShell.prototype, 'preload').mockImplementation(() => {
    atPreload = load();
    void atPreload.catch(() => {});
    return new Promise(() => {});
  });
  vi.stubGlobal('document', Object.assign(new EventTarget(), { querySelector: () => ({}), hidden: false }));
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    devicePixelRatio: 1, matchMedia: () => ({ matches: false }),
    FBInstant: { initializeAsync: async () => {}, setLoadingProgress() {}, onPause() {} },
  }));
  vi.stubGlobal('__FACEBOOK__', true);
  await import('../src/main');
  await vi.waitFor(() => expect(atPreload).toBeDefined());
  const texture = await atPreload!;
  expect(texture.width).toBe(8);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(url);
  expect(worker).toHaveBeenCalledTimes(1);
  expect(decode).toHaveBeenCalledExactlyOnceWith(expect.any(Blob));
  texture.destroy(true);

  fetch.mockResolvedValueOnce(new Response(null, { status: 403, statusText: 'Forbidden' }));
  await expect(load()).rejects.toThrow(`[loadImageBitmap] Failed to fetch ${url}: 403 Forbidden`);
  expect(decode).toHaveBeenCalledTimes(1);
});
