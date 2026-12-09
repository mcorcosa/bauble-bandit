import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { withCampaignDomain } from './campaign-local.mjs';
import { campaignDecisionSeed, campaignSimulationPolicies, simulateCampaignAttempt } from './campaign-simulate.mjs';

const { values } = parseArgs({ options: {
  attempts: { type: 'string', default: '24' },
  seed: { type: 'string', default: '240531' },
  levels: { type: 'string' },
  help: { type: 'boolean' },
} });
if (values.help) {
  console.log('Usage: node scripts/campaign-booster-difficulty.mjs [--attempts 1..1000] [--seed 1..4294967295] [--levels 3,6,24]');
  console.log('Default selection covers Levels 1–10, all points objectives, and representative color, ice and star boards.');
  process.exit(0);
}
const attempts = Number(values.attempts), seed = Number(values.seed);
if (!Number.isInteger(attempts) || attempts < 1 || attempts > 1000 || !Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) {
  throw new Error('Use --attempts 1..1000 and --seed 1..4294967295');
}

const startedAt = new Date().toISOString();
const runId = startedAt.replaceAll(/[:.]/g, '-') + '-' + randomUUID();
const directory = new URL('../scratch/campaign-booster-rollout/difficulty/' + runId + '/', import.meta.url);
const rawPath = new URL('attempts.jsonl', directory);
const mean = numbers => numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
const aggregate = group => {
  const wins = group.filter(result => result.won);
  const left = wins.map(result => result.movesLeft);
  return {
    size: group.length, wins: wins.length, winRatio: wins.length / group.length,
    movesLeftOnWins: left.length ? { mean: mean(left), min: Math.min(...left), max: Math.max(...left) } : null,
    meanScore: mean(group.map(result => result.score)), meanBlastPoints: mean(group.map(result => result.blastPoints)),
    earns: totals(group, 'earns'), activations: totals(group, 'activations'),
  };
};
const totals = (group, field) => Object.fromEntries(Object.keys(group[0][field]).map(kind => [kind,
  group.reduce((sum, result) => sum + result[field][kind], 0)]));

await withCampaignDomain(domain => {
  const representative = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 16, 21, 33, 35, 40, 50, 51, 57, 70, 83, 95, 99];
  const scoreLevels = Object.entries(domain.CAMPAIGN_LEVELS)
    .filter(([, definition]) => definition.goals.some(goal => goal.kind === 'points')).map(([level]) => Number(level));
  const levels = [...new Set(values.levels ? values.levels.split(',').map(Number) : [...representative, ...scoreLevels])]
    .sort((a, b) => a - b);
  if (levels.some(level => !Number.isInteger(level) || !domain.CAMPAIGN_LEVELS[level])) throw new Error('Invalid --levels selection');
  const summary = {
    schemaVersion: 1, runId, startedAt,
    config: { seed, attemptsPerArmPerPolicy: attempts, levels, policies: campaignSimulationPolicies, node: process.version,
      pairing: 'Same authored opening, refill seed and decision seed within each pair. The resolver changes only booster availability.' },
    levels: [],
  };
  mkdirSync(directory, { recursive: true });
  for (const level of levels) {
    const revision = domain.currentCampaignRevision(level);
    const opening = domain.createCampaignAttempt(level);
    const definition = domain.campaignDefinition(level);
    const controls = { ...domain, attemptCampaignShift: (state, shift) => domain.attemptCampaignShift(state, shift, { disableBoosters: true }) };
    const records = [], policies = {};
    for (const policy of Object.keys(campaignSimulationPolicies)) {
      const groups = { off: [], on: [] };
      for (let index = 0; index < attempts; index++) {
        const decisionSeed = campaignDecisionSeed(seed, level, index);
        for (const arm of ['off', 'on']) {
          const earns = Object.fromEntries(domain.BOOSTER_KINDS.map(kind => [kind, 0]));
          const activations = { ...earns }, moves = [];
          let blastPoints = 0;
          const settled = simulateCampaignAttempt(arm === 'on' ? domain : controls, opening, policy, decisionSeed,
            shift => moves.push(shift), turn => {
              for (const event of turn.events) if (event.type === 'clear') {
                for (const piece of event.added) if (piece.booster) earns[piece.booster]++;
                for (const blast of event.boosterBlasts ?? []) activations[blast.kind]++;
                blastPoints += event.blastBonus ?? 0;
              }
            });
          const row = { ...domain.campaignTerminalResult(settled), arm, policy, pair: index + 1, decisionSeed,
            refillSeed: definition.refillSeed, moves, earns, activations, blastPoints };
          groups[arm].push(row);
          records.push(row);
        }
      }
      policies[policy] = { off: aggregate(groups.off), on: aggregate(groups.on),
        winsOnlyWithBoosters: groups.on.filter((row, i) => row.won && !groups.off[i].won).length,
        winsOnlyWithoutBoosters: groups.off.filter((row, i) => row.won && !groups.on[i].won).length };
    }
    appendFileSync(rawPath, records.map(row => JSON.stringify(row)).join('\n') + '\n');
    const fingerprint = createHash('sha256').update(JSON.stringify({ definition, policy: domain.campaignPolicy(level, revision) })).digest('hex');
    summary.levels.push({ level, revision, fingerprint, refillSeed: definition.refillSeed, goals: definition.goals,
      moveBudget: definition.moveBudget, boosterCeiling: domain.campaignBoosterCeiling(level, revision), policies });
    console.log('L%d %s', level, Object.entries(policies).map(([name, { off, on }]) => `${name} ${off.wins}/${off.size} → ${on.wins}/${on.size}`).join(' · '));
  }
  summary.finishedAt = new Date().toISOString();
  writeFileSync(new URL('summary.json', directory), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  console.log('Saved paired attempts and summary under scratch/campaign-booster-rollout/difficulty/' + runId);
});
