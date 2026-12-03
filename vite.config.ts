import { timingHandler } from './scripts/levelTimingServer';
import { defineConfig } from 'vite';
import { PUBLIC_TITLE } from './src/branding';
import { appendFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => ({
  base: './',
  build: { outDir: mode === 'facebook' ? 'dist-facebook' : 'dist' },
  define: { __FACEBOOK__: JSON.stringify(mode === 'facebook') },
  plugins: [{ name: 'level-timing-log', configureServer(server) {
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
    name: 'facebook-sdk-host',
    transformIndexHtml: (html) => html.replace('__PUBLIC_GAME_TITLE__', PUBLIC_TITLE).replace('<!-- platform-sdk -->', mode === 'facebook'
      ? '<script id="facebook-sdk" async src="https://connect.facebook.net/en_US/fbinstant.8.0.js"></script>' : ''),
  }],
}));
