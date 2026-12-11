import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { withCampaignDomain } from './campaign-local.mjs';
import { campaignDecisionSeed, campaignSimulationPolicies, simulateCampaignAttempt, visibleGoalWeight } from './campaign-simulate.mjs';

const trialLevels = [109, 115, 128, 129, 134, 142, 162, 176, 177, 181, 189, 195, 199];
const earlyLevels = [66, 79, 98];
const seeds = [240531, 732451];
const trials = 24;
const baseline = 8;
const revision = 10;
const thresholds = Array.from({ length: 61 }, (_, index) => 16 + index);
const pairs = [['orange', 'blue'], ['yellow', 'purple'], ['red', 'cyan'], ['purple', 'orange'],
  ['orange', 'gray'], ['purple', 'gray'], ['cyan', 'gray']];
const dualThresholds = [[12, 12], [14, 14], [16, 16], [18, 18], [20, 20], [22, 22], [24, 24],
  [24, 14], [14, 24], [22, 16], [16, 22]];
const refineColors = {
  109: ['gray', 'cyan', 'green'], 115: ['green', 'blue', 'yellow'], 128: ['pink', 'purple', 'orange'],
  134: ['yellow', 'gray', 'blue'], 142: ['gray', 'purple', 'pink'], 162: ['red'],
  176: ['purple'], 177: ['orange'], 181: ['gray', 'cyan'], 189: ['cyan', 'red', 'green'],
  195: ['blue', 'gray', 'red'], 199: ['blue', 'red', 'green'],
};
const policies = {
  ...campaignSimulationPolicies,
  'visible-color-focused': {
    description: 'Same visible information as goal-greedy, with more weight on still-needed colors.',
    weights: { ...campaignSimulationPolicies['visible-goal-greedy'].weights, clear: .26, goalColor: 4, ice: 1.85, seedNoise: 1.7 },
  },
  'visible-color-cascade': {
    description: 'Estimates matches after visible gravity without filling holes, and favors grouping pending colors. Uses goal-greedy on other objectives.',
    weights: { clear: .43, laterClearScale: .87, goalColor: 4, ice: 1.6, adjacent: .37, seedNoise: 1.8 },
  },
};

function visibleFall(board, removed, size) {
  const cells = Array(board.cells.length).fill(null);
  for (let column = 0; column < size; column++) {
    let dest = size - 1;
    for (let row = size - 1; row >= 0; row--) {
      const id = board.cells[row * size + column];
      if (id !== null && !removed.has(id)) cells[dest-- * size + column] = id;
    }
  }
  return { ...board, cells };
}

function visibleCascadeWeight(domain, state, move, random) {
  const pending = state.goals.filter(goal => goal.collected < goal.target && goal.color).map(goal => goal.color);
  if (!pending.length) return visibleGoalWeight(domain, state, move, random);
  const { clear, laterClearScale, goalColor, ice, adjacent, seedNoise } = policies['visible-color-cascade'].weights;
  const size = domain.SIZE;
  let board = domain.shiftBoard(state.board, move);
  let weight = random() * seedNoise;
  let matches = domain.findMatches(board);
  for (let round = 0; matches.length && round < 5; round++) {
    weight += matches.length * clear * (round === 0 ? 1 : laterClearScale);
    for (const id of matches) {
      const piece = board.pieces[id];
      if (pending.includes(piece.color)) weight += goalColor;
      if (piece.locked) weight += ice;
    }
    board = visibleFall(board, new Set(matches), size);
    matches = domain.findMatches(board);
  }
  const colorAt = index => board.pieces[board.cells[index]]?.color;
  for (let i = 0; i < board.cells.length; i++) {
    const color = colorAt(i);
    if (!pending.includes(color)) continue;
    if (i % size < size - 1 && colorAt(i + 1) === color) weight += adjacent;
    if (colorAt(i + size) === color) weight += adjacent;
  }
  return weight;
}

function quota(color, target) {
  return { color, target };
}

function runTrials(domain, opening, goals, recordTrace, policyNames) {
  const rows = [];
  for (const seedBase of seeds) for (const policy of policyNames) for (let trial = 0; trial < trials; trial++) {
    const seed = campaignDecisionSeed(seedBase, opening.level, trial);
    const moves = [], trace = [];
    let firstThaw = false;
    const rank = policy === 'visible-color-cascade' ? visibleCascadeWeight :
      (domain, state, move, random) => visibleGoalWeight(domain, state, move, random, policies[policy].weights);
    const end = simulateCampaignAttempt(domain, opening, policy, seed, shift => moves.push(shift), turn => {
      if (moves.length === 1) firstThaw = turn.events.find(event => event.type === 'clear')?.removed.some(piece => piece.locked) ?? false;
      if (recordTrace) trace.push({ total: turn.state.goals[0].collected, score: turn.state.score,
        iced: Object.values(turn.state.board.pieces).some(piece => piece.locked) });
    }, rank);
    rows.push({ ...domain.campaignTerminalResult(end), goals, policy, seedBase, seed, trial, firstThaw,
      allThawed: !Object.values(end.board.pieces).some(piece => piece.locked), moves, ...(recordTrace ? { trace } : {}) });
  }
  return rows;
}

function summarize(rows) {
  const winners = rows.filter(row => row.won);
  const left = winners.map(row => row.movesLeft);
  return { attempts: rows.length, wins: left.length, winRatio: left.length / rows.length,
    movesLeftOnWins: left.length ? { average: left.reduce((sum, n) => sum + n, 0) / left.length,
      min: Math.min(...left), max: Math.max(...left) } : null };
}

function describe(goals, rows, locked) {
  const verified = rows.filter(row => row.won && (!locked || (row.firstThaw && row.allThawed)));
  const proof = verified.sort((a, b) => Math.abs(a.movesLeft - 5) - Math.abs(b.movesLeft - 5))[0];
  return { goals, policies: Object.fromEntries([...Map.groupBy(rows, row => row.policy)].map(([policy, sample]) =>
    [policy, { ...summarize(sample), bySeed: Object.fromEntries([...Map.groupBy(sample, row => row.seedBase)]
      .map(([seed, subset]) => [seed, summarize(subset)])) }])),
  qualifyingWins: verified.length,
  ...(proof ? { proof: { seed: proof.seed, seedBase: proof.seedBase, policy: proof.policy, moves: proof.moves,
    movesLeft: proof.movesLeft, collected: proof.objectives.map(goal => goal.collected) } } : {}) };
}

function runJob(domain, { level, color, goals, type, definitionRevision, moveBudget, policyNames = Object.keys(policies) }) {
  const previous = domain.campaignDefinition(level, definitionRevision);
  const locked = Boolean(previous.locked?.length);
  const candidate = goals => domain.createCampaignOpeningAttempt(level, definitionRevision, {
    ...previous, goals, moveBudget: moveBudget ?? previous.moveBudget,
  });
  if (type === 'trace') {
    // Until the single quota is met, the visible policy always weights the same one unmet color.
    // One trace can therefore project first wins at multiple thresholds without changing earlier decisions.
    const rows = runTrials(domain, candidate([quota(color, 9999)]), [quota(color, 9999)], true, policyNames);
    const options = thresholds.map(target => {
      const goals = [quota(color, target)];
      const outcomes = rows.map(row => {
        const index = row.trace.findIndex(turn => turn.total >= target);
        if (index < 0) return { ...row, won: false };
        const turn = row.trace[index];
        return { ...row, won: true, movesLeft: row.budget - index - 1, allThawed: !turn.iced,
          objectives: [{ kind: 'color', color, target, collected: turn.total }], moves: row.moves.slice(0, index + 1) };
      });
      return describe(goals, outcomes, locked);
    });
    return { level, type, color, rows, options };
  }

  const opening = type === 'dual' || type === 'showcase' ? candidate(goals) : domain.createCampaignAttempt(level, definitionRevision);
  const rows = runTrials(domain, opening, goals ?? previous.goals, false, policyNames);
  return { level, type, definitionRevision, moveBudget: opening.movesRemaining, rows,
    options: [describe(goals ?? previous.goals, rows, locked)] };
}

if (!isMainThread) {
  await withCampaignDomain(domain => {
    for (const job of workerData) parentPort.postMessage(runJob(domain, job));
  });
} else {
  const mode = process.argv[2] ?? 'sweep';
  if (!['sweep', 'dual', 'refine', 'showcase', 'selected', 'early-sweep', 'early-selected'].includes(mode)) {
    throw new Error('Use sweep, dual, refine, showcase, selected, early-sweep or early-selected');
  }
  const early = mode.startsWith('early-');
  const shallowPolicies = Object.keys(policies).filter(policy => policy !== 'visible-color-cascade');
  const jobs = await withCampaignDomain(domain => {
    if (mode === 'dual') return pairs.flatMap(colors => dualThresholds.map(targets => ({
      level: 129, type: 'dual', definitionRevision: baseline, goals: colors.map((color, index) => quota(color, targets[index])),
      policyNames: shallowPolicies,
    })));
    if (mode === 'refine') return [
      ...Object.entries(refineColors).flatMap(([level, colors]) => colors.map(color => ({
        level: Number(level), type: 'trace', definitionRevision: baseline, color, policyNames: ['visible-color-cascade'],
      }))),
      ...[[18, 18], [19, 19], [20, 20], [20, 18], [18, 20]].map(targets => ({
        level: 129, type: 'dual', definitionRevision: baseline, goals: targets.map((target, i) => quota(['cyan', 'gray'][i], target)),
      })),
    ];
    if (mode === 'showcase') return [
      { level: 162, color: 'red', targets: [36, 37, 38, 39, 40] },
      { level: 181, color: 'gray', targets: [34, 35, 36, 37, 38] },
    ].flatMap(({ level, color, targets }) => [28, 30].flatMap(moveBudget => targets.map(target => ({
      level, type: 'showcase', definitionRevision: baseline, moveBudget, goals: [quota(color, target)],
    }))));
    const levels = early ? earlyLevels : trialLevels;
    if (mode === 'selected' || mode === 'early-selected') {
      const currentRevision = early ? domain.CAMPAIGN_EARLY_COLOR_REVISION : revision;
      const changed = levels.filter(level => domain.hasCampaignDefinition(level, currentRevision));
      if (changed.length !== (early ? earlyLevels.length : 12)) throw new Error('Unexpected active color quota catalog');
      const neighbors = new Set(changed.flatMap(level => [level - 1, level + 1]));
      return [...new Set([...changed, ...neighbors])].sort((a, b) => a - b).flatMap(level => changed.includes(level) ? [
        { level, type: 'old-score', definitionRevision: baseline },
        { level, type: 'selected', definitionRevision: currentRevision },
      ] : [{ level, type: 'neighbor', definitionRevision: domain.currentCampaignRevision(level) }]);
    }
    const policyNames = early ? Object.keys(policies) : shallowPolicies;
    return levels.flatMap(level => [
      { level, type: 'old-score', definitionRevision: baseline, policyNames },
      ...domain.campaignPolicy(level, baseline).colors.map(color => ({
        level, color, type: 'trace', definitionRevision: baseline, policyNames,
      })),
    ]);
  });
  const id = new Date().toISOString().replaceAll(/[:.]/g, '-') + '-' + mode + '-' + randomUUID();
  const dir = new URL('../scratch/campaign-color-quota/' + id + '/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  console.log('Started ' + id);
  const results = [];
  const count = Math.min(12, availableParallelism(), jobs.length);
  await Promise.all(Array.from({ length: count }, (_, index) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, n) => n % count === index) });
    worker.on('message', row => {
      results.push(row);
      if (results.length % 12 === 0) console.log(results.length + '/' + jobs.length);
    });
    worker.on('error', reject);
    worker.on('exit', code => code === 0 ? resolve() : reject(new Error('Worker exited ' + code)));
  })));
  results.sort((a, b) => a.level - b.level || a.type.localeCompare(b.type) || JSON.stringify(a.options[0].goals).localeCompare(JSON.stringify(b.options[0].goals)));
  writeFileSync(new URL(mode.endsWith('sweep') || mode === 'refine' ? 'traces.jsonl' : 'attempts.jsonl', dir), results.flatMap(({ type, rows }) =>
    rows.map(row => JSON.stringify({ runId: id, type, ...row }))).join('\n') + '\n', { flag: 'wx' });
  writeFileSync(new URL('summary.json', dir), JSON.stringify({ runId: id, mode, kind: 'simulation proxy', seeds, trials,
    policies, paidBoosters: false, results: results.map(({ rows, ...rest }) => rest) }, null, 2) + '\n', { flag: 'wx' });
  console.log('Finished ' + id);
}
