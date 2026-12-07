import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { withCampaignDomain } from './campaign-local.mjs';
import { campaignDecisionSeed, campaignSimulationPolicies as policies, simulateCampaignAttempt } from './campaign-simulate.mjs';

const { values } = parseArgs({ options: {
  focus: { type: 'boolean', default: false },
  expansion: { type: 'boolean', default: false },
  attempts: { type: 'string', default: '24' },
  level: { type: 'string' },
  'holdout-seed': { type: 'string', default: '732451' },
} });
const sampleSeeds = { baseline: 240531, holdout: Number(values['holdout-seed']) };
if (!Number.isInteger(sampleSeeds.holdout) || sampleSeeds.holdout < 1 || sampleSeeds.holdout > 0xffffffff ||
    sampleSeeds.holdout === sampleSeeds.baseline) throw new Error('Use a distinct nonzero uint32 --holdout-seed');
const attemptsPerPolicy = Number(values.attempts);
if (!Number.isInteger(attemptsPerPolicy) || attemptsPerPolicy < 1 || attemptsPerPolicy > 1000) {
  throw new Error('Use --attempts 1..1000');
}
const wide = {
  24: { sourceRevision: 2, targets: [3600, 6500, 7500, 8000, 8500, 9000, 9500, 10000, 10500, 11000, 11500, 12000, 13000, 14000] },
  28: { sourceRevision: 2, targets: [5200, 8000, 9000, 9500, 10000, 10500, 11000, 11500, 12000, 12500, 13000, 14000, 15500, 17000] },
  45: { sourceRevision: 2, targets: [6800, 10000, 10500, 11000, 12000, 13000, 14000, 15000, 16000, 17000, 18000, 19000, 20000, 22000, 24000] },
  49: { sourceRevision: 3, targets: [7400, 10000, 11000, 12000, 12500, 13000, 14000, 15000, 16000, 17000, 18000, 19000, 20000, 22000, 24000] },
};
const focus = {
  24: { sourceRevision: 2, targets: [3600, 10000, 10500, 11000] },
  28: { sourceRevision: 2, targets: [5200, 12500, 13000, 13500] },
  45: { sourceRevision: 2, targets: [6800, 10000, 10500, 11000] },
  49: { sourceRevision: 3, targets: [7400, 12000, 12500, 13000, 13500] },
};
const expansion = {
  56: [7600, 11000, 11500, 12300],
  59: [7800, 13500, 14000, 15000],
  66: [8200, 13500, 14000, 15000],
  68: [8600, 15000, 16500, 17500],
  70: [8800, 13000, 14000, 15000],
  76: [9200, 14000, 15000, 16000],
  79: [9400, 11200, 12000, 13500, 15000, 16000],
  80: [9600, 13500, 15000, 16000],
  84: [9700, 14500, 16000, 17500],
  88: [10300, 13000, 14500, 16000],
  98: [11300, 15000, 16500, 18000],
  100: [12000, 15000, 16500, 18000],
};
const available = values.expansion ? Object.fromEntries(Object.entries(expansion)
  .map(([level, targets]) => [level, { sourceRevision: 6, targets }])) : values.focus ? focus : wide;
if (values.level !== undefined && !Object.hasOwn(available, values.level)) throw new Error('No score sweep for Level ' + values.level);
const levels = values.level === undefined ? available : { [values.level]: available[values.level] };
const config = { candidateRevision: values.expansion ? 6 : 4, sampleSeeds, attemptsPerPolicy, levels, policies };
const runId = new Date().toISOString().replaceAll(/[:.]/g, '-') + '-' + randomUUID();
const outputRoot = new URL('../scratch/campaign-score-tuning/', import.meta.url);
mkdirSync(outputRoot, { recursive: true });
const output = new URL(runId + '/', outputRoot);
mkdirSync(output);

function statistics(values) {
  if (!values.length) return null;
  return { average: values.reduce((total, value) => total + value, 0) / values.length, min: Math.min(...values), max: Math.max(...values) };
}

const results = await withCampaignDomain(domain => {
  const rows = [], aggregates = [];
  for (const [levelKey, { sourceRevision, targets }] of Object.entries(levels)) {
    const level = Number(levelKey);
    const definition = domain.campaignDefinition(level, sourceRevision);
    const originalTarget = definition.goals.find(goal => goal.kind === 'points')?.target;
    for (const target of targets) {
      const definitionRevision = target === originalTarget ? sourceRevision : config.candidateRevision;
      const opening = domain.createCampaignOpeningAttempt(level, sourceRevision, {
        ...definition, goals: definition.goals.map(goal => goal.kind === 'points' ? { ...goal, target } : goal),
      });
      for (const [sample, seedBase] of Object.entries(sampleSeeds)) {
        for (const policy of Object.keys(policies)) {
          const attempts = Array.from({ length: attemptsPerPolicy }, (_, index) => {
            const seed = campaignDecisionSeed(seedBase, level, index);
            const route = [];
            const end = simulateCampaignAttempt(domain, opening, policy, seed, shift => route.push(shift));
            const result = domain.campaignTerminalResult(end);
            return { runId, mode: 'score-threshold-sweep', ...result, definitionRevision, tuningRevision: definitionRevision,
              sourceRevision, target, sample, seedBase, seed, policy, route };
          });
          rows.push(...attempts);
          const wins = attempts.filter(attempt => attempt.won);
          aggregates.push({ level, target, definitionRevision, tuningRevision: definitionRevision, sourceRevision, sample, seedBase, policy,
            attempts: attempts.length, wins: wins.length, winRatio: wins.length / attempts.length,
            movesLeftOnWins: statistics(wins.map(attempt => attempt.movesLeft)),
            terminalScores: statistics(attempts.map(attempt => attempt.score)) });
        }
      }
    }
    console.log('Finished %d targets on Level %d', targets.length, level);
  }
  return { rows, aggregates };
});

writeFileSync(new URL('attempts.jsonl', output), results.rows.map(row => JSON.stringify(row)).join('\n') + '\n', { flag: 'wx' });
writeFileSync(new URL('summary.json', output), JSON.stringify({ schemaVersion: 1, runId, config, aggregates: results.aggregates }, null, 2) + '\n', { flag: 'wx' });
console.log('Saved ' + results.rows.length + ' candidate attempts under scratch/campaign-score-tuning/' + runId);
