import type { CampaignSnapshot } from '../src/application/CampaignSession';
import { campaignAttemptRevision, campaignTerminalResult } from '../src/domain/campaignDifficulty';

const STORAGE_KEY = 'bauble-bandit-campaign-playtest-v1';
export const MAX_PLAYTEST_ATTEMPTS = 200;
type AttemptResult = NonNullable<ReturnType<typeof campaignTerminalResult>>;
type ManualRow = AttemptResult & {
  readonly mode: 'human';
  readonly attemptId: number;
  readonly key: string;
  readonly timestamp: string;
};

interface ManualCapture {
  readonly watching: string | null;
  readonly rows: readonly ManualRow[];
}

export function createCampaignPlaytest(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  function read(): ManualCapture {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      const { watching, rows } = JSON.parse(raw) as ManualCapture;
      if (Array.isArray(rows)) return { watching, rows };
    }
    return { watching: null, rows: [] };
  }

  function record(snapshot: CampaignSnapshot, terminalMove: boolean): void {
    const { resume } = snapshot;
    if (resume.kind !== 'attempt') return;
    const { id, state } = resume.attempt;
    const key = [id, state.level, campaignAttemptRevision(state)].join(':');
    const capture = read();
    const result = campaignTerminalResult(state);
    if (!result) {
      if (capture.watching !== key) storage.setItem(STORAGE_KEY, JSON.stringify({ ...capture, watching: key }));
      return;
    }
    if ((!terminalMove && capture.watching !== key) || capture.rows.some(row => row.key === key)) return;
    const row: ManualRow = { ...result, mode: 'human', attemptId: id, key, timestamp: new Date().toISOString() };
    storage.setItem(STORAGE_KEY, JSON.stringify({ watching: null, rows: [...capture.rows, row].slice(-MAX_PLAYTEST_ATTEMPTS) }));
  }

  function jsonl(): string {
    return read().rows.map(row => JSON.stringify(row) + '\n').join('');
  }

  function summary() {
    const groups = new Map<string, ManualRow[]>();
    for (const row of read().rows) {
      const key = row.level + ':' + row.definitionRevision;
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
    const aggregates = [...groups.values()].map(group => {
      const [{ level, definitionRevision, tuningRevision }] = group;
      const wins = group.filter(row => row.won).map(row => row.movesLeft);
      return {
        level, definitionRevision, tuningRevision, mode: 'human',
        attempts: group.length, wins: wins.length, winRatio: wins.length / group.length,
        movesLeftOnWins: wins.length ? {
          average: wins.reduce((sum, left) => sum + left, 0) / wins.length,
          min: Math.min(...wins), max: Math.max(...wins),
        } : null,
      };
    }).sort((a, b) => a.level - b.level || a.definitionRevision - b.definitionRevision);
    return { schemaVersion: 1, mode: 'human', exportedAt: new Date().toISOString(), retainedAttempts: MAX_PLAYTEST_ATTEMPTS, aggregates };
  }

  return { record, jsonl, summary };
}

export function enableCampaignPlaytest(browser: Window): (snapshot: CampaignSnapshot, terminalMove: boolean) => void {
  const capture = createCampaignPlaytest(browser.localStorage);
  const download = (summary = false) => {
    const data = summary ? JSON.stringify(capture.summary(), null, 2) + '\n' : capture.jsonl();
    const url = URL.createObjectURL(new Blob([data], { type: summary ? 'application/json' : 'application/x-ndjson' }));
    const link = browser.document.createElement('a');
    link.href = url;
    link.download = 'campaign-playtest-' + new Date().toISOString().replaceAll(/[:.]/g, '-') + (summary ? '-summary.json' : '-attempts.jsonl');
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  Object.defineProperty(browser, 'campaignPlaytest', { value: {
    jsonl: capture.jsonl, summary: capture.summary,
    downloadAttempts: () => download(), downloadSummary: () => download(true),
  }, configurable: true });
  return (snapshot, terminalMove) => {
    const record = () => capture.record(snapshot, terminalMove);
    if (browser.navigator.locks) void browser.navigator.locks.request(STORAGE_KEY, record).catch(() => {});
    else record();
  };
}
