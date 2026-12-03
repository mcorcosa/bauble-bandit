/** Bounded summaries, not resumable puzzle snapshots. Levels may exceed ten. */
export interface RunSummary {
  runId: string;
  score: number;
  maxLevel: number;
  maxCombo: number;
  updatedAt: number;
}
export interface PersonalRecords {
  version: 1;
  bestScore: number;
  highestLevel: number;
  maxCombo: number;
  recentRuns: RunSummary[];
}
export interface RecordsResult {
  records: PersonalRecords;
  /** local means cloud synchronization has not been confirmed. */
  source: 'facebook' | 'local';
}
export interface PersonalRecordsStore {
  load(): Promise<RecordsResult>;
  recordRun(run: RunSummary): Promise<RecordsResult>;
  flush(): Promise<void>;
}
export const RECORDS_KEY = 'rowshift.personal-records';
export const RECENT_RUN_LIMIT = 10;
function integer(value: unknown, minimum = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}
export function decodeRun(value: unknown): RunSummary {
  const run = value as RunSummary | null;
  if (!run || typeof run.runId !== 'string' || !run.runId.trim() || run.runId.length > 128
    || !integer(run.score) || !integer(run.maxLevel, 1) || !integer(run.maxCombo) || !integer(run.updatedAt)) {
    throw new Error('Unsupported or damaged run summary. Existing data was preserved.');
  }
  return { runId: run.runId, score: run.score, maxLevel: run.maxLevel, maxCombo: run.maxCombo, updatedAt: run.updatedAt };
}
export function decodeRecords(value: unknown): PersonalRecords {
  if (value === undefined || value === null) return { version: 1, bestScore: 0, highestLevel: 1, maxCombo: 0, recentRuns: [] };
  const data = value as PersonalRecords;
  if (data.version !== 1 || !integer(data.bestScore) || !integer(data.highestLevel, 1) || !integer(data.maxCombo)
    || !Array.isArray(data.recentRuns) || data.recentRuns.length > RECENT_RUN_LIMIT) {
    throw new Error('Unsupported or damaged personal records. Existing data was preserved.');
  }
  const recentRuns = data.recentRuns.map(decodeRun);
  if (new Set(recentRuns.map(run => run.runId)).size !== recentRuns.length
    || recentRuns.some(run => run.score > data.bestScore || run.maxLevel > data.highestLevel || run.maxCombo > data.maxCombo)) {
    throw new Error('Inconsistent personal records. Existing data was preserved.');
  }
  return { version: 1, bestScore: data.bestScore, highestLevel: data.highestLevel, maxCombo: data.maxCombo, recentRuns };
}
/** Component-wise maxima preserve an extended run across retries and Continue. */
export function mergeRecords(a: PersonalRecords, b: PersonalRecords): PersonalRecords {
  const runs = new Map<string, RunSummary>();
  for (const run of [...a.recentRuns, ...b.recentRuns]) {
    const prior = runs.get(run.runId);
    runs.set(run.runId, prior ? {
      runId: run.runId, score: Math.max(prior.score, run.score), maxLevel: Math.max(prior.maxLevel, run.maxLevel),
      maxCombo: Math.max(prior.maxCombo, run.maxCombo), updatedAt: Math.max(prior.updatedAt, run.updatedAt),
    } : { ...run });
  }
  return {
    version: 1, bestScore: Math.max(a.bestScore, b.bestScore), highestLevel: Math.max(a.highestLevel, b.highestLevel),
    maxCombo: Math.max(a.maxCombo, b.maxCombo),
    recentRuns: [...runs.values()].sort((x, y) => y.updatedAt - x.updatedAt || x.runId.localeCompare(y.runId)).slice(0, RECENT_RUN_LIMIT),
  };
}
export function recordsForRun(value: RunSummary): PersonalRecords {
  const run = decodeRun(value);
  return { version: 1, bestScore: run.score, highestLevel: run.maxLevel, maxCombo: run.maxCombo, recentRuns: [run] };
}
export class LocalPersonalRecords implements PersonalRecordsStore {
  private writes: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: Storage, private readonly key = RECORDS_KEY) {}
  async load(): Promise<RecordsResult> {
    const raw = this.storage.getItem(this.key);
    return { records: decodeRecords(raw === null ? undefined : JSON.parse(raw)), source: 'local' };
  }
  recordRun(run: RunSummary): Promise<RecordsResult> {
    const addition = recordsForRun(run);
    const task = this.writes.catch(() => {}).then(async () => this.save(mergeRecords((await this.load()).records, addition)));
    this.writes = task;
    return task;
  }
  save(records: PersonalRecords): RecordsResult {
    const snapshot = decodeRecords(records);
    this.storage.setItem(this.key, JSON.stringify(snapshot));
    return { records: snapshot, source: 'local' };
  }
  async flush(): Promise<void> { await this.writes; }
}
