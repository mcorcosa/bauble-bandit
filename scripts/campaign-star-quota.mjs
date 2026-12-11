import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { withCampaignDomain } from './campaign-local.mjs';
import { campaignDecisionSeed, campaignSimulationPolicies as policies, simulateCampaignAttempt } from './campaign-simulate.mjs';

const root = new URL('../', import.meta.url);
const samples = [240531, 732451];
const trials = 24;
const introduced = new Set([35, 36, 38]);
const baselineRevision = 8;
const targetRevision = 9;

function measure(values) {
  if (!values.length) return null;
  return { average: values.reduce((a, b) => a + b, 0) / values.length, min: Math.min(...values), max: Math.max(...values) };
}

function simulateLevel(domain, level, mode) {
  const definition = domain.campaignDefinition(level, baselineRevision);
  const prior = definition.goals.find(goal => goal.kind === 'stars').target;
  const deltas = mode === 'selected'
    ? [domain.campaignDefinition(level, targetRevision).goals.find(goal => goal.kind === 'stars').target - prior]
    : mode === 'solo' ? [5, 6, 7, 8, 9, 10] : mode === 'solo-high' ? [11, 12, 13] : [0, 1, 2, 3, 4];
  const aggregates = [], rows = [], routes = [];
  for (const delta of deltas) {
    const target = prior + delta;
    if (target > (definition.starred?.length ?? 0) + definition.moveBudget - 1) continue;
    const revision = mode === 'selected' ? targetRevision : baselineRevision;
    const opening = mode === 'selected' || delta === 0
      ? domain.createCampaignAttempt(level, revision)
      : domain.createCampaignOpeningAttempt(level, revision, {
        ...definition, goals: definition.goals.map(goal => goal.kind === 'stars' ? { ...goal, target } : goal),
      });
    for (const seedBase of samples) for (const policy of Object.keys(policies)) {
      const attempts = [];
      for (let trial = 0; trial < trials; trial++) {
        const seed = campaignDecisionSeed(seedBase, level, trial);
        const moves = [];
        let firstThaw = false;
        const end = simulateCampaignAttempt(domain, opening, policy, seed, shift => moves.push(shift), turn => {
          if (moves.length === 1) firstThaw = turn.events.find(event => event.type === 'clear')?.removed.some(piece => piece.locked) ?? false;
        });
        const result = domain.campaignTerminalResult(end);
        const row = { ...result, definitionRevision: revision,
          sourceRevision: baselineRevision, proposedRevision: delta === 0 ? baselineRevision : targetRevision,
          tuningRevision: delta === 0 ? baselineRevision : targetRevision, prior, target, delta, seedBase, seed, policy, trial };
        attempts.push(row);
        if (result.won && mode !== 'selected' && (!definition.locked?.length || (firstThaw &&
            !Object.values(end.board.pieces).some(piece => piece.locked)))) {
          const route = { level, target, delta, moves, seed, seedBase, policy, movesLeft: end.movesRemaining,
            collected: end.goals.map(goal => goal.collected) };
          if (!routes.some(existing => existing.delta === delta)) routes.push(route);
        }
      }
      rows.push(...attempts);
      const wins = attempts.filter(row => row.won);
      aggregates.push({ level, prior, delta, target, seedBase, policy, attempts: attempts.length, wins: wins.length,
        winRatio: wins.length / attempts.length, movesLeftOnWins: measure(wins.map(row => row.movesLeft)),
        starsCompleted: attempts.filter(row => row.objectives.find(goal => goal.kind === 'stars').collected >= target).length,
        collectedStars: measure(attempts.map(row => row.objectives.find(goal => goal.kind === 'stars').collected)) });
    }
  }
  return { level, aggregates, rows, routes };
}

if (!isMainThread) {
  await withCampaignDomain(domain => {
    for (const level of workerData.levels) parentPort.postMessage(simulateLevel(domain, level, workerData.mode));
  });
} else {
  const mode = process.argv[2] ?? 'sweep';
  if (!['sweep', 'solo', 'solo-high', 'selected'].includes(mode)) throw new Error('Use sweep, solo, solo-high or selected');
  const eligible = await withCampaignDomain(domain => Object.keys(domain.CAMPAIGN_LEVELS).map(Number)
    .map(level => ({ level, goals: domain.campaignDefinition(level, domain.currentCampaignRevision(level)).goals }))
    .filter(({ level, goals }) => !introduced.has(level) && goals.some(goal => goal.kind === 'stars')));
  if (eligible.length !== 84) throw new Error('Expected 84 adjusted star levels');
  const solo = mode === 'solo' || mode === 'solo-high';
  const levels = eligible.filter(({ goals }) => !solo || goals.length === 1).map(({ level }) => level);
  const id = new Date().toISOString().replaceAll(/[:.]/g, '-') + '-' + mode + '-' + randomUUID();
  const dir = new URL('scratch/campaign-star-quota/' + id + '/', root);
  mkdirSync(dir, { recursive: true });
  console.log(dir.pathname);
  const results = [];
  const count = Math.min(12, availableParallelism(), levels.length);
  await Promise.all(Array.from({ length: count }, (_, index) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { mode, levels: levels.filter((_, n) => n % count === index) } });
    worker.on('message', row => {
      results.push(row);
      if (row.routes.length) writeFileSync(new URL('level-' + row.level + '-routes.json', dir), JSON.stringify(row.routes), { flag: 'wx' });
      if (results.length % 12 === 0) console.log(results.length + '/' + levels.length);
    });
    worker.on('error', reject);
    worker.on('exit', code => code === 0 ? resolve() : reject(new Error('Worker exited ' + code)));
  })));
  results.sort((a, b) => a.level - b.level);
  writeFileSync(new URL('attempts.jsonl', dir), results.flatMap(result => result.rows)
    .map(row => JSON.stringify({ runId: id, ...row })).join('\n') + '\n', { flag: 'wx' });
  writeFileSync(new URL('summary.json', dir), JSON.stringify({
    runId: id, mode, kind: 'simulation proxy', samples, trials, policies, paidBoosters: false,
    definitionRevision: mode === 'selected' ? targetRevision : baselineRevision,
    aggregates: results.flatMap(result => result.aggregates) }, null, 2) + '\n', { flag: 'wx' });
  console.log('Finished ' + id);
}
