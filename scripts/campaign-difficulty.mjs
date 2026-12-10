import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { withCampaignDomain } from './campaign-local.mjs';
import { campaignDecisionSeed, campaignSimulationPolicies as policies, simulateCampaignAttempt } from './campaign-simulate.mjs';

const { values } = parseArgs({ options: {
  attempts: { type: 'string', default: '24' },
  seed: { type: 'string', default: '240531' },
  range: { type: 'string', default: '16-50' },
  current: { type: 'boolean' },
  help: { type: 'boolean' },
} });
if (values.help) {
  console.log('Usage: npm run campaign:difficulty -- [--range START-END] [--attempts 1..1000] [--seed 1..4294967295] [--current]');
  console.log('The default range is 16-50. Use --range 101-200 --current to sample the current expansion without purchases.');
  process.exit(0);
}
const attemptsPerLevelPerPolicy = Number(values.attempts);
const seed = Number(values.seed);
const range = /^(\d+)-(\d+)$/.exec(values.range);
if (!range) throw new Error('Use an inclusive level range, for example --range 51-100');
const startLevel = Number(range[1]);
const endLevel = Number(range[2]);
if (startLevel < 1 || startLevel > endLevel) throw new Error('The range must start at Level 1 or later and end at or after its start');
if (!Number.isSafeInteger(attemptsPerLevelPerPolicy) || attemptsPerLevelPerPolicy < 1 || attemptsPerLevelPerPolicy > 1000 ||
    !Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) throw new Error('Use --attempts 1..1000 and --seed 1..4294967295');

const start = new Date();
const runId = start.toISOString().replaceAll(/[:.]/g, '-') + '-' + randomUUID();
const directory = new URL('../scratch/campaign-difficulty/' + runId + '/', import.meta.url);

const mean = values => values.reduce((total, value) => total + value, 0) / values.length;
const results = await withCampaignDomain(async domain => {
  if (endLevel > domain.LAST_CAMPAIGN_LEVEL) throw new Error('The range goes past Level ' + domain.LAST_CAMPAIGN_LEVEL);
  const rows = [], aggregates = [], definitions = [];
  for (let level = startLevel; level <= endLevel; level++) {
    const revision = values.current ? domain.currentCampaignRevision(level) : domain.preBoostersCampaignRevision(level);
    const definition = domain.campaignDefinition(level, revision);
    const { colors, refillRerolls } = domain.campaignPolicy(level, revision);
    const fingerprint = createHash('sha256').update(JSON.stringify({ definition, colors, refillRerolls })).digest('hex');
    definitions.push({ level, revision, fingerprint, colors, refillRerolls, refillSeed: definition.refillSeed, budget: definition.moveBudget });
    const opening = domain.createCampaignAttempt(level, revision);
    for (const policy of Object.keys(policies)) {
      const group = [];
      for (let index = 0; index < attemptsPerLevelPerPolicy; index++) {
        const decisionSeed = campaignDecisionSeed(seed, level, index);
        let firstSwipe;
        const result = domain.campaignTerminalResult(simulateCampaignAttempt(domain, opening, policy, decisionSeed,
          shift => { firstSwipe ??= shift; }));
        group.push({ attempt: index + 1, mode: 'simulation-proxy', policy, seed: decisionSeed, firstSwipe, ...result });
      }
      const wins = group.filter(result => result.won);
      const left = wins.map(result => result.movesLeft);
      aggregates.push({
        level, mode: 'simulation-proxy', policy, definitionRevision: revision, tuningRevision: revision,
        attempts: group.length, wins: wins.length, winRatio: wins.length / group.length,
        movesLeftOnWins: left.length ? { average: mean(left), min: Math.min(...left), max: Math.max(...left) } : null,
        losses: {
          'out-of-moves': group.filter(row => row.lossReason === 'out-of-moves').length,
          'no-legal-shifts': group.filter(row => row.lossReason === 'no-legal-shifts').length,
        },
      });
      rows.push(...group);
    }
    console.log('Level %d · %s', level, aggregates.slice(-Object.keys(policies).length)
      .map(row => row.policy + ' ' + row.wins + '/' + row.attempts).join(' · '));
  }
  return { rows, aggregates, definitions };
});

mkdirSync(new URL('../scratch/campaign-difficulty/', import.meta.url), { recursive: true });
mkdirSync(directory);
writeFileSync(new URL('attempts.jsonl', directory), results.rows.map(row => JSON.stringify({ runId, ...row })).join('\n') + '\n', { flag: 'wx' });
writeFileSync(new URL('summary.json', directory), JSON.stringify({
  schemaVersion: 1, runId, mode: 'simulation-proxy',
  startedAt: start.toISOString(), finishedAt: new Date().toISOString(),
  config: { seed, attemptsPerLevelPerPolicy, levels: [startLevel, endLevel], policies, decisionRng: 'xorshift32 / per-level per-attempt paired seeds',
    revisionSelection: values.current ? 'current' : 'historical where available', purchasedBoosters: false,
    shifts: 'All 60 distinct row/column and nonzero offset combinations; only currently legal shifts are considered.',
    node: process.version, definitions: results.definitions },
  aggregates: results.aggregates,
}, null, 2) + '\n', { flag: 'wx' });
console.log('Saved ' + results.rows.length + ' terminal attempts under scratch/campaign-difficulty/' + runId);
