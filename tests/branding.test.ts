import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from '../vite.config';
import { PUBLIC_TITLE } from '../src/branding';

it.each(['web', 'facebook'])('stamps the public browser title in %s while preserving packaging targets and SDK selection', mode => {
  const build = config({ mode, command: 'build' });
  const plugin = build.plugins!.find(item => item && 'name' in item && item.name === 'facebook-sdk-host') as unknown as { transformIndexHtml: (html: string) => string };
  const html = plugin.transformIndexHtml(readFileSync('index.html', 'utf8'));
  expect(html).toContain('<title>' + PUBLIC_TITLE + '</title>');
  expect(PUBLIC_TITLE).toBe('Bye Bye Baubles');
  expect(html).toContain('aria-label="Bye Bye Baubles game board"');
  expect(html).not.toContain('__PUBLIC_GAME_TITLE__');
  expect(html.includes('id="facebook-sdk"')).toBe(mode === 'facebook');
  expect(build.build!.outDir).toBe(mode === 'facebook' ? 'dist-facebook' : 'dist');
});

it.each(['dev-level-picker', 'cat-animations', 'booster-sandbox'])('stamps every title and label in the %s helper', helper => {
  const build = config({ mode: 'web', command: 'serve' });
  const plugin = build.plugins!.find(item => item && 'name' in item && item.name === 'facebook-sdk-host') as unknown as { transformIndexHtml: (html: string) => string };
  const html = plugin.transformIndexHtml(readFileSync(`scripts/${helper}.html`, 'utf8'));
  expect(html).toContain('Bye Bye Baubles');
  expect(html).not.toContain('__PUBLIC_GAME_TITLE__');
  expect(html).not.toContain('Bauble Bandit');
});

it('keeps install metadata synchronized under the public package name', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  expect(pkg.name).toBe('penguin-pop-party');
  expect(lock.name).toBe(pkg.name); expect(lock.packages[''].name).toBe(pkg.name);
});
