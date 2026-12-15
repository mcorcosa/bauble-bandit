import { timingHandler } from './scripts/levelTimingServer';
import { defineConfig } from 'vite';
import { PUBLIC_TITLE } from './src/branding';
import { CAT_WARDROBE_ENABLED } from './src/application/campaignFeatures';
import { appendFileSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { resolve } from 'node:path';

const pickerRoute = '/__dev/level-picker';
const pickerScript = '/scripts/dev-level-picker.ts';
const sandboxRoute = '/__dev/booster-sandbox';
const sandboxScript = '/scripts/booster-sandbox.ts';
const catRoute = '/__dev/cat-animations';
const catScript = '/scripts/cat-animations.ts';

function isLocalDevPath(rawPath: string): boolean {
  let path = rawPath;
  try { path = decodeURIComponent(rawPath); } catch { /* Deny malformed picker paths too. */ }
  return path.startsWith(pickerRoute) || path.startsWith(sandboxRoute) || path.startsWith(catRoute) ||
    /(?:^|[/\\])(?:dev-level-picker|booster-sandbox|cat-animations)\.(?:html|ts)$/i.test(path);
}

function devPageNotFound(response: ServerResponse): void {
  response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
}

export default defineConfig(({ command, mode }) => ({
  base: './',
  server: { port: 5173, strictPort: true },
  build: { outDir: mode === 'facebook' ? 'dist-facebook' : mode === 'crazygames' ? 'dist-crazygames' : 'dist' },
  define: { __FACEBOOK__: JSON.stringify(mode === 'facebook'), __CRAZYGAMES__: JSON.stringify(mode === 'crazygames') },
  plugins: [{
    name: 'loopback-dev-pages',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const rawPath = (request.url ?? '/').split('?', 1)[0];
        if (!isLocalDevPath(rawPath)) return next();

        const host = request.headers.host ?? '';
        const peer = request.socket.remoteAddress ?? '';
        const loopback = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host) &&
          ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer);
        const enabled = command === 'serve' && mode === 'development' && !server.config.isProduction && loopback;
        const htmlPath = rawPath === pickerRoute ? 'scripts/dev-level-picker.html'
          : rawPath === sandboxRoute ? 'scripts/booster-sandbox.html'
          : rawPath === catRoute ? 'scripts/cat-animations.html' : undefined;
        const isScript = rawPath === pickerScript || rawPath === sandboxScript || rawPath === catScript;
        if (!enabled || !(htmlPath || isScript)) {
          devPageNotFound(response);
          return;
        }
        if (!htmlPath) return next();
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.writeHead(405, { Allow: 'GET, HEAD' }).end();
          return;
        }

        const html = readFileSync(resolve(server.config.root, htmlPath), 'utf8');
        void server.transformIndexHtml(rawPath, html).then(page => {
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          response.end(request.method === 'HEAD' ? undefined : page);
        }, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        if (isLocalDevPath((request.url ?? '/').split('?', 1)[0])) devPageNotFound(response);
        else next();
      });
    },
  }, { name: 'level-timing-log', configureServer(server) {
    if (mode !== 'facebook') server.middlewares.use('/__debug/level-timing', timingHandler(server.config.root));
  } }, {
    name: 'companion-debug-log',
    configureServer(server) {
      const logPath = resolve(server.config.root, '.devserver-companion.log');
      server.middlewares.use('/__debug/companion-log', (request, response) => {
        if (request.method !== 'POST' || request.headers['content-type'] !== 'application/json') {
          response.statusCode = 405; response.end(); return;
        }
        let body = '';
        request.on('data', chunk => {
          body += chunk.toString();
          if (body.length > 8192) { response.statusCode = 413; response.end(); request.destroy(); }
        });
        request.on('end', () => {
          try {
            const entry = JSON.parse(body);
            if (typeof entry.timestamp !== 'string' || typeof entry.text !== 'string') throw new Error('Invalid log');
            // Keep diagnostic disk use bounded, independently of the browser buffer.
            try { if (statSync(logPath).size > 2_000_000) writeFileSync(logPath, ''); } catch { /* First entry. */ }
            appendFileSync(logPath, JSON.stringify(entry) + '\n');
            response.statusCode = 204;
          } catch { response.statusCode = 400; }
          response.end();
        });
      });
    },
  }, {
    name: 'campaign-wardrobe-atlas',
    apply: 'build',
    writeBundle(output) {
      // Vite copies public assets ahead of the build. Omit only the Wardrobe atlas.
      if (!CAT_WARDROBE_ENABLED && output.dir) {
        rmSync(resolve(output.dir, 'assets/bauble-bandit/wardrobe/accessories/bandit-accessories.webp'), { force: true });
      }
    },
  }, {
    name: 'facebook-sdk-host',
    transformIndexHtml: (html) => html.replaceAll('__PUBLIC_GAME_TITLE__', PUBLIC_TITLE).replace('<!-- platform-sdk -->', mode === 'facebook'
      ? '<script id="facebook-sdk" async src="https://connect.facebook.net/en_US/fbinstant.8.0.js"></script>'
      : mode === 'crazygames' ? '<script id="crazygames-sdk" async src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>' : ''),
  }],
}));
