import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { homedir } from 'node:os';

const candidates = [
  ...(process.env.CRAZYGAMES_PYTHON ? [[process.env.CRAZYGAMES_PYTHON]] : []),
  ['python3'], ['python'], ['py', '-3'],
  [resolve(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe')],
];
const python = candidates.find(([command, ...args]) => spawnSync(command, [...args, '--version'], { stdio: 'ignore' }).status === 0);
if (!python) throw new Error('Python 3 is required to package CrazyGames. Install it or set CRAZYGAMES_PYTHON.');
const [command, ...args] = python;
const result = spawnSync(command, [...args, resolve(import.meta.dirname, 'package-crazygames.py')], { stdio: 'inherit' });
process.exit(result.status ?? 1);
