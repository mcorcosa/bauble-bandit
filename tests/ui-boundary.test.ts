import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function sources(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? sources(join(path, entry.name)) : entry.name.endsWith('.ts') ? [join(path, entry.name)] : []);
}
describe('Pixi-only visible UI boundary', () => {
  it('hosts exactly one canvas and scripts with no visible HTML text or controls', () => {
    const html = readFileSync('index.html', 'utf8');
    const body = html.match(/<body>([\s\S]*?)<\/body>/)![1];
    expect(body.match(/<canvas\b/g)).toHaveLength(1);
    expect(body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<canvas\b[^>]*><\/canvas>/g, '').trim()).toBe('');
    expect(html).not.toMatch(/<(button|input|dialog|iframe|div|p|h1)\b/i);
  });
  it('keeps application source free of HTML UI, DOM insertion and browser dialogs', () => {
    for (const path of sources('src')) {
      const source = readFileSync(path, 'utf8');
      expect(source, path).not.toMatch(/\b(?:alert|confirm|prompt)\s*\(|\b(?:innerHTML|outerHTML|insertAdjacentHTML|createElement|appendChild|replaceChildren)\b/);
      if (!path.endsWith('main.ts') && !path.endsWith('LocalPlatform.ts')) {
        expect(source, path).not.toMatch(/\b(?:document|HTMLElement)\b/);
      }
    }
  });
});
