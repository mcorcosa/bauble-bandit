import { expect, it, vi } from 'vitest';
import { Boot, type Shell } from '../src/application/Boot';
import { bindBrowserLifecycle } from '../src/application/browserLifecycle';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import { TEMPORARY_UI } from '../src/application/features';
import type { PlaySession } from '../src/application/PlaySession';

it.each(['local', 'SDK pause before hide', 'SDK pause after hide'] as const)('returns to the same live game and retains explicit pause with %s', async mode => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const host = new EventTarget();
  const platform = new LocalPlatform({ getItem: () => '{"version":1,"analyticsConsent":false}' } as unknown as Storage, page as Document);
  const flush = vi.spyOn(platform, 'flush');
  let sdkPause: (() => void) | undefined;
  if (mode !== 'local') vi.spyOn(platform, 'onPause').mockImplementation(callback => { sdkPause = callback; return () => {}; });
  let session!: PlaySession, pause!: NonNullable<Parameters<Shell['board']>[3]>, resume!: () => void;
  const shell: Shell = { loading: vi.fn(), error: vi.fn(), consent: vi.fn(), menu: vi.fn(),
    board: vi.fn((active, _back, _restart, suspend) => { session = active; pause = suspend; }),
    paused: vi.fn(continueGame => { resume = continueGame; }) };
  const boot = new Boot(platform, shell, TEMPORARY_UI); await boot.run();
  const original = session, state = session.state;
  const background = vi.fn(inactive => { boot.background(inactive); if (inactive) session.cancel(); });
  const dispose = bindBrowserLifecycle(page as Document, host as Window, background, () => platform.flush());
  session.begin(1, .5, .5); session.move(1, 1.5, .5);
  if (mode === 'SDK pause before hide') sdkPause?.();
  page.hidden = true; page.dispatchEvent(new Event('visibilitychange')); host.dispatchEvent(new Event('blur'));
  if (mode === 'SDK pause after hide') sdkPause?.();
  expect(session.frame.preview).toBeUndefined(); expect(background).toHaveBeenCalledTimes(1);
  page.hidden = false; page.dispatchEvent(new Event('visibilitychange'));
  expect(background).toHaveBeenCalledTimes(1); // Still blurred.
  host.dispatchEvent(new Event('focus'));
  expect(background).toHaveBeenLastCalledWith(false); expect(flush).toHaveBeenCalledTimes(mode === 'local' ? 1 : 2);
  expect(shell.paused).not.toHaveBeenCalled(); expect(shell.board).toHaveBeenCalledOnce();
  expect(session).toBe(original); expect(session.state).toBe(state); expect(session.locked).toBe(false);
  pause('pause'); expect(shell.paused).toHaveBeenCalledOnce(); expect(session.locked).toBe(true);
  page.hidden = true; page.dispatchEvent(new Event('visibilitychange'));
  sdkPause?.();
  page.hidden = false; page.dispatchEvent(new Event('visibilitychange'));
  expect(shell.paused).toHaveBeenCalledOnce();
  expect(session.locked).toBe(true); resume(); expect(session).toBe(original); expect(session.locked).toBe(false);
  dispose(); background.mockClear(); host.dispatchEvent(new Event('blur')); expect(background).not.toHaveBeenCalled(); boot.destroy();
});

