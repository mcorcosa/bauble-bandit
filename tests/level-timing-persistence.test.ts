import { expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { timingHandler, TIMING_BYTES, TIMING_FILE } from '../scripts/levelTimingServer';
import { LevelTimingOutbox, TIMING_STORAGE_KEY, type TimingEnvelope } from '../src/application/LevelTimingPersistence';
const row: TimingEnvelope = { event: 'run-start', runId: 1, pageId: 'fixture-page', rowId: 'fixture-page:1', source: 'fixture', timestamp: new Date(0).toISOString(), startingLevel: 1, fromLevel: 1, toLevel: 1, levelsGained: 0, wallSinceRunStartMs: 0, wallSincePreviousAchievementMs: 0, tickerActiveSinceRunStartMs: 0, tickerActiveSincePreviousAchievementMs: 0, acceptedMoves: 0, acceptedMoveDelta: 0, score: 0, scoreDelta: 0 };
it('appends before acknowledgment, retrieves, deduplicates retries, validates and rotates bounded files', async () => {
  const root = mkdtempSync(join(tmpdir(), 'level-timing-fixture-'));
  const server = createServer(timingHandler(root));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number }, url = `http://127.0.0.1:${address.port}`;
  const post = (body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    expect(await (await post(row)).json()).toEqual({ ack: row.rowId });
    expect(JSON.parse(readFileSync(join(root, TIMING_FILE), 'utf8'))).toEqual(row);
    await post(row);
    expect((await (await fetch(url)).text()).trim().split('\n')).toHaveLength(1);
    expect((await post({ ...row, secret: 'rejected' })).status).toBe(400);
    expect((await post({ ...row, score: 'invalid' })).status).toBe(400);
    expect((await post({ data: 'x'.repeat(9000) })).status).toBe(413);
    expect((await fetch(url, { headers: { Origin: 'https://other.example' } })).status).toBe(403);
    writeFileSync(join(root, TIMING_FILE), ' '.repeat(TIMING_BYTES));
    const next = { ...row, rowId: 'fixture-page:2' };
    expect((await post(next)).status).toBe(200);
    expect(JSON.parse(await (await fetch(url)).text())).toEqual(next);
    expect(readFileSync(join(root, '.devserver-level-timing.previous.log')).length).toBe(TIMING_BYTES);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); rmSync(root, { recursive: true, force: true }); }
});
it('retains unacknowledged rows across reload and retries safely', async () => {
  let saved = '', retry = () => {}, delivered = false;
  const storage = { getItem: (key: string) => key === TIMING_STORAGE_KEY ? saved : null, setItem: (_key: string, value: string) => { saved = value; } };
  const box = new LevelTimingOutbox(storage, async () => false, run => { retry = run; });
  box.add(row); await new Promise(resolve => setTimeout(resolve, 0));
  expect(JSON.parse(saved)).toEqual([row]);
  const reloaded = new LevelTimingOutbox(storage, async value => { delivered = value.rowId === row.rowId; return true; }, () => {});
  await reloaded.flush();
  expect(delivered).toBe(true); expect(JSON.parse(saved)).toEqual([]);
  expect(typeof retry).toBe('function');
});
it('bounds pending storage and tolerates denied storage and delivery', async () => {
  let saved = '';
  const box = new LevelTimingOutbox({ getItem: () => null, setItem: (_key, value) => { saved = value; } }, async () => false, () => {});
  for (let i = 0; i < 510; i++) box.add({ ...row, rowId: `fixture-page:${i}` });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(JSON.parse(saved)).toHaveLength(500);
  const denied = new LevelTimingOutbox({ getItem: () => { throw Error(); }, setItem: () => { throw Error(); } }, async () => { throw Error(); }, () => {});
  expect(() => denied.add(row)).not.toThrow(); await denied.flush();
});
