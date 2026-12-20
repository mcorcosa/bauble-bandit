import type { ViewportInsets } from '../presentation/PixiShell';

/** CSS padding resolves the SDK variables to pixels while the game canvas remains fullscreen. */
export function watchCrazyGamesViewport(root: Element, body: Element, host: Window,
  apply: (insets: ViewportInsets) => void): () => void {
  let previous: ViewportInsets | undefined;
  const update = () => {
    const style = host.getComputedStyle(body);
    const pixels = (value: string) => Math.max(0, Number.parseFloat(value) || 0);
    const next = {
      top: pixels(style.paddingTop), right: pixels(style.paddingRight),
      bottom: pixels(style.paddingBottom), left: pixels(style.paddingLeft),
    };
    if (previous && next.top === previous.top && next.right === previous.right &&
        next.bottom === previous.bottom && next.left === previous.left) return;
    previous = next;
    apply(next);
  };
  // Content size changes when the total padding changes. Watch root/body styles as well
  // because the SDK can move insets between opposite edges without changing that size.
  const resize = new ResizeObserver(update);
  resize.observe(body);
  const mutation = new MutationObserver(update);
  mutation.observe(root, { attributes: true, attributeFilter: ['class', 'style'] });
  mutation.observe(body, { attributes: true, attributeFilter: ['class', 'style'] });
  host.addEventListener('resize', update);
  const preventMenu = (event: Event) => event.preventDefault();
  root.addEventListener('contextmenu', preventMenu);
  update();
  return () => {
    resize.disconnect();
    mutation.disconnect();
    host.removeEventListener('resize', update);
    root.removeEventListener('contextmenu', preventMenu);
  };
}
