import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TimingEnvelope } from '../src/application/LevelTimingPersistence';
export const TIMING_FILE = '.devserver-level-timing.log';
export const TIMING_BYTES = 2_000_000;
const numbers = ['runId', 'startingLevel', 'fromLevel', 'toLevel', 'levelsGained', 'wallSinceRunStartMs', 'wallSincePreviousAchievementMs', 'tickerActiveSinceRunStartMs', 'tickerActiveSincePreviousAchievementMs', 'acceptedMoves', 'acceptedMoveDelta', 'score', 'scoreDelta'];
export function validateTiming(value: unknown): TimingEnvelope {
  if (!value || typeof value !== 'object') throw new Error('Invalid row');
  const row = value as Record<string, unknown>;
  const keys = [...numbers, 'event', 'timestamp', 'pageId', 'rowId', 'source'];
  if (Object.keys(row).length !== keys.length || Object.keys(row).some(key => !keys.includes(key))
    || numbers.some(key => typeof row[key] !== 'number' || !Number.isFinite(row[key]))
    || !['run-start', 'visible-level-up'].includes(String(row.event))
    || !['browser', 'fixture'].includes(String(row.source))
    || typeof row.timestamp !== 'string' || !Number.isFinite(Date.parse(row.timestamp))
    || typeof row.pageId !== 'string' || !/^[\w:-]{1,100}$/.test(row.pageId)
    || typeof row.rowId !== 'string' || !row.rowId.startsWith(`${row.pageId}:`) || !/^[\w:-]{1,130}$/.test(row.rowId)) throw new Error('Invalid row');
  return value as TimingEnvelope;
}
export function timingHandler(root: string) {
  const path = resolve(root, TIMING_FILE), previous = resolve(root, '.devserver-level-timing.previous.log');
  return (request: IncomingMessage, response: ServerResponse): void => {
    response.setHeader('Cache-Control', 'no-store');
    const host = request.headers.host ?? '';
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
      || (request.headers.origin && request.headers.origin !== `http://${host}`)) { response.statusCode = 403; response.end(); return; }
    if (request.method === 'GET') {
      response.setHeader('Content-Type', 'application/x-ndjson');
      try { response.end(existsSync(path) ? readFileSync(path, 'utf8') : ''); } catch { response.statusCode = 500; response.end(); }
      return;
    }
    if (request.method !== 'POST' || request.headers['content-type'] !== 'application/json') { response.statusCode = 405; response.end(); return; }
    let body = '', bytes = 0, oversized = false;
    request.on('data', chunk => { bytes += Buffer.byteLength(chunk); if (bytes > 8192) { oversized = true; body = ''; } else if (!oversized) body += chunk.toString(); });
    request.on('end', () => {
      if (oversized) { response.statusCode = 413; response.end(); return; }
      let row: TimingEnvelope;
      try { row = validateTiming(JSON.parse(body)); } catch { response.statusCode = 400; response.end(); return; }
      try {
        // Retries after a lost acknowledgment are idempotent within retained files.
        const duplicate = [path, previous].some(file => existsSync(file) && readFileSync(file, 'utf8').split('\n').some(line => {
          try { return JSON.parse(line).rowId === row.rowId; } catch { return false; }
        }));
        if (!duplicate) {
          const line = JSON.stringify(row) + '\n';
          if (existsSync(path) && statSync(path).size + Buffer.byteLength(line) > TIMING_BYTES) renameSync(path, previous);
          appendFileSync(path, line, 'utf8');
        }
        response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({ ack: row.rowId }));
      } catch { response.statusCode = 500; response.end(); }
    });
  };
}
