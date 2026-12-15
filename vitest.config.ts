import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default defineConfig(environment => mergeConfig(viteConfig(environment), {
  test: {
    // Historical source snapshots in ignored scratch are evidence, not this suite.
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    // Domain replay tests are CPU bound; avoid oversubscribing the shared machine.
    maxWorkers: 2,
  },
}));
