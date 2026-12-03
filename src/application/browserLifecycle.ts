/** Browser backgrounding suspends presentation, never requests a player pause menu. */
export function bindBrowserLifecycle(page: Document, host: Window, background: (inactive: boolean) => void, flush: () => Promise<void>): () => void {
  let blurred = false;
  let inactive = false;
  const update = () => {
    const next = page.hidden || blurred;
    if (next === inactive) return;
    inactive = next; background(next);
    if (next) void flush().catch(() => { /* Explicit saves retain their own recovery. */ });
  };
  const blur = () => { blurred = true; update(); };
  const focus = () => { blurred = false; update(); };
  page.addEventListener('visibilitychange', update);
  host.addEventListener('blur', blur); host.addEventListener('focus', focus);
  update();
  return () => {
    page.removeEventListener('visibilitychange', update);
    host.removeEventListener('blur', blur); host.removeEventListener('focus', focus);
  };
}
