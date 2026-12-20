import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { oneCellShifts, randomSource, withCampaignDomain } from './campaign-local.mjs';
import { campaignDecisionSeed, simulateCampaignAttempt } from './campaign-simulate.mjs';

const root = new URL('../', import.meta.url);
const fixturePath = new URL('tests/domain/campaign-winning-replays.json', root);
const archivePath = new URL('tests/domain/campaign-mixed-revision-2.json', root);
const continuationArchives = [
  'tests/domain/campaign-score-revision-archive.json',
  'tests/domain/campaign-debut-revision-archive.json',
];
const starArchivePath = new URL('tests/domain/campaign-star-revision-archive.json', root);
const boosterArchivePath = new URL('tests/domain/campaign-booster-revision-archive.json', root);
const starQuotaArchivePath = new URL('tests/domain/campaign-star-quota-revision-archive.json', root);
const archivedStarQuotas = new Map(JSON.parse(readFileSync(starQuotaArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const lateColorArchivePath = new URL('tests/domain/campaign-late-color-revision-archive.json', root);
const archivedLateScores = new Map(JSON.parse(readFileSync(lateColorArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const earlyColorArchivePath = new URL('tests/domain/campaign-early-color-revision-archive.json', root);
const archivedEarlyScores = new Map(JSON.parse(readFileSync(earlyColorArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const moveBudgetArchivePath = new URL('tests/domain/campaign-move-budget-archive.json', root);
const archivedBudgets = new Map(JSON.parse(readFileSync(moveBudgetArchivePath, 'utf8')).map(entry => [entry.proof.level, entry]));
const longStageArchivePath = new URL('tests/domain/campaign-long-stage-archive.json', root);
const archivedLongStages = new Map(JSON.parse(readFileSync(longStageArchivePath, 'utf8')).map(entry => [entry.proof.level, entry]));
const lengthArchivePath = new URL('tests/domain/campaign-length-revision-archive.json', root);
const archivedLength = new Map(JSON.parse(readFileSync(lengthArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level18ArchivePath = new URL('tests/domain/campaign-level-18-revision-archive.json', root);
const archivedLevel18Relief = new Map(JSON.parse(readFileSync(level18ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const starIncreaseArchivePath = new URL('tests/domain/campaign-star-increase-revision-archive.json', root);
const archivedStarIncreases = new Map(JSON.parse(readFileSync(starIncreaseArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level59ArchivePath = new URL('tests/domain/campaign-level-59-revision-archive.json', root);
const archivedLevel59Score = new Map(JSON.parse(readFileSync(level59ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level69ArchivePath = new URL('tests/domain/campaign-level-69-revision-archive.json', root);
const archivedLevel69Relief = new Map(JSON.parse(readFileSync(level69ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level70ArchivePath = new URL('tests/domain/campaign-level-70-revision-archive.json', root);
const archivedLevel70Score = new Map(JSON.parse(readFileSync(level70ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level80ArchivePath = new URL('tests/domain/campaign-level-80-revision-archive.json', root);
const archivedLevel80Score = new Map(JSON.parse(readFileSync(level80ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level86ArchivePath = new URL('tests/domain/campaign-level-86-revision-archive.json', root);
const archivedLevel86Relief = new Map(JSON.parse(readFileSync(level86ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level89ArchivePath = new URL('tests/domain/campaign-level-89-revision-archive.json', root);
const archivedLevel89Relief = new Map(JSON.parse(readFileSync(level89ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level95ArchivePath = new URL('tests/domain/campaign-level-95-revision-archive.json', root);
const archivedLevel95Budget = new Map(JSON.parse(readFileSync(level95ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const level106ArchivePath = new URL('tests/domain/campaign-level-106-revision-archive.json', root);
const archivedLevel106Budget = new Map(JSON.parse(readFileSync(level106ArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const firstSwipesArchivePath = new URL('tests/domain/campaign-first-swipes-revision-archive.json', root);
const archivedFirstSwipes = new Map(JSON.parse(readFileSync(firstSwipesArchivePath, 'utf8')).map(proof => [proof.level, proof]));
const openingsPath = new URL('src/domain/campaignOpenings.ts', root);
const lateOpeningsPath = new URL('src/domain/campaignLateOpenings.ts', root);
const extensionOpeningsPath = new URL('src/domain/campaignExtensionOpenings.ts', root);
const finalePath = new URL('tests/domain/campaign-finale-replay.json', root);
const priorLastLevel = 50;
const publishedLastLevel = 100;
const extendedLastLevel = 200;
const level47 = { openingSeed: 0x47f3a90d, pilotSeed: 0x47b0ad31, limit: 48, trials: 10, minimumPilotWins: 6, stopAtWins: 8, extraGoalWeight: 2 };
const config = { seed: 0xf043ae35, candidates: 320, lateCandidates: 640, rollouts: 16, branchWidth: 3, level47 };
const mode = process.argv[2] ?? '--verify';
const selected = process.argv[3] === undefined ? undefined : Number(process.argv[3].replace(/^--level=/, ''));
const fixedMode = ['--verify-fixed', '--update-goals', '--update-boosters'].includes(mode);
const lateMode = ['--write-expansion', '--resume-expansion', '--refine-expansion', '--pilot-expansion'].includes(mode);
const extensionMode = ['--write-extension', '--resume-extension', '--refine-extension'].includes(mode);
const firstAllowed = fixedMode ? 1 : extensionMode ? 101 : lateMode ? 51 : 16;
const lastAllowed = fixedMode || extensionMode ? extendedLastLevel : lateMode ? publishedLastLevel : priorLastLevel;
if ((!fixedMode && !lateMode && !extensionMode && !['--verify', '--write'].includes(mode)) ||
    (selected !== undefined && (!Number.isInteger(selected) || selected < firstAllowed || selected > lastAllowed))) {
  throw new Error('Use --verify, --write, --verify-fixed, --update-goals, --update-boosters, --write-expansion, --resume-expansion, --refine-expansion, --pilot-expansion, --write-extension, --resume-extension or --refine-extension, optionally followed by --level=N');
}
const original = readFileSync(fixturePath, 'utf8');
const existingProofs = JSON.parse(original);
const archivedProofs = new Map(JSON.parse(readFileSync(archivePath, 'utf8'))
  .map(({ snapshots, ...proof }) => [proof.level, proof]));
const archivedContinuations = new Map(continuationArchives.flatMap(path => JSON.parse(readFileSync(new URL(path, root), 'utf8')))
  .map(({ snapshots, sourceRevision, continuation, ...proof }) => [proof.level, { proof, sourceRevision, continuation }]));
const archivedStars = new Map(JSON.parse(readFileSync(starArchivePath, 'utf8')).levels
  .map(({ proof, sourceRevision }) => [proof.level, { proof, sourceRevision }]));
const archivedBoosters = new Map(JSON.parse(readFileSync(boosterArchivePath, 'utf8'))
  .map(({ proof, sourceRevision }) => [proof.level, { proof, sourceRevision }]));
const scratch = new URL('scratch/campaign-progression-generation/', root);
const searchPath = new URL('search.json', scratch);
mkdirSync(scratch, { recursive: true });
const lateScratch = new URL('scratch/campaign-51-100-authoring/', root);
const extensionScratch = new URL('scratch/campaign-101-200/', root);

const row = index => Math.floor(index / 6);
const column = index => index % 6;
const boundary = index => [row(index), column(index)].some(lane => lane === 0 || lane === 5);
const pick = (items, random) => items[Math.floor(random() * items.length)];
const remaining = (state, kind) => state.goals.some(goal => goal.kind === kind && goal.collected < goal.target);
const sameShift = (a, b) => a.axis === b.axis && a.index === b.index && a.offset === b.offset;
const multiCellShifts = oneCellShifts.filter(shift => shift.offset === 1).flatMap(shift =>
  [-2, 2, 3].map(offset => ({ ...shift, offset })));

function makesTriple(cells, start, color) {
  const found = new Set([start]);
  const pending = [start];
  for (const index of pending) {
    const neighbors = [index - 6, index + 6];
    if (column(index) > 0) neighbors.push(index - 1);
    if (column(index) < 5) neighbors.push(index + 1);
    for (const next of neighbors) {
      if (cells[next] !== color || found.has(next)) continue;
      found.add(next);
      if (found.size === 3) return true;
      pending.push(next);
    }
  }
  return false;
}

function chooseIce(cells, ice, random) {
  if (!ice) return [];
  const [colorA, colorB, colorC] = ice.colors;
  const first = cells.flatMap((color, index) => color === colorA ? [index] : []);
  if (colorC) {
    const choices = [first, ...[colorB, colorC].map(color =>
      cells.flatMap((cell, index) => cell === color ? [index] : []))];
    const triples = choices[0].flatMap(a => choices[1].flatMap(b => choices[2].flatMap(c => {
      const positions = [a, b, c];
      const rows = new Set(positions.map(row)).size, columns = new Set(positions.map(column)).size;
      const fits = ice.placement === 'shared-row' ? rows === 1 :
        ice.placement === 'two-rows-two-columns' ? rows === 2 && columns === 2 : rows === 3 && columns === 3;
      return fits ? [positions] : [];
    })));
    return pick(triples, random);
  }
  if (!colorB) {
    const choices = first.filter(index => boundary(index) === (ice.placement === 'edge'));
    return choices.length ? [pick(choices, random)] : undefined;
  }
  const pairs = first.flatMap(a => cells.flatMap((color, b) => {
    if (color !== colorB) return [];
    const sameRow = row(a) === row(b), sameColumn = column(a) === column(b);
    const fits = ice.placement === 'shared-row' ? sameRow : ice.placement === 'shared-column' ? sameColumn : !sameRow && !sameColumn;
    return fits ? [[a, b]] : [];
  }));
  return pick(pairs, random);
}

function firstMatches(domain, state, shifts = oneCellShifts) {
  return shifts.flatMap(shift => {
    if (domain.isLineLocked(state.board, shift)) return [];
    const board = domain.shiftBoard(state.board, shift);
    const pieces = domain.findMatches(board).map(id => board.pieces[id]);
    return pieces.length ? [{ shift, board, pieces }] : [];
  });
}

function cueFor(state, choice, rule) {
  const moved = choice.pieces.filter(piece => state.board.cells.indexOf(piece.id) !== choice.board.cells.indexOf(piece.id));
  const target = moved.find(piece => 'color' in rule ? piece.color === rule.color : 'star' in rule ? piece.starred : true);
  if (!target || ('thaw' in rule && !choice.pieces.some(piece => piece.locked))) return;
  const source = state.board.cells.indexOf(target.id), destination = choice.board.cells.indexOf(target.id);
  if (Math.abs(source - destination) !== (choice.shift.axis === 'row' ? 1 : 6)) return;
  return { shift: choice.shift, source, destination, message: rule.message };
}

function candidate(domain, level, tuning, random, extraGoalWeight = 0, revision =
  level > priorLastLevel ? domain.LATE_CAMPAIGN_REVISION : domain.REVISED_CAMPAIGN_REVISION) {
  const { colors } = domain.campaignPolicy(level, revision);
  const favorite = tuning.goals.flatMap(goal => goal.color ? [goal.color] : []);
  const weights = [...colors, ...Array.from({ length: 1 + extraGoalWeight }, () => favorite).flat()];
  const cells = [];
  for (let index = 0; index < 36; index++) {
    const choices = level < 41 ? weights : weights.filter(color => !makesTriple(cells, index, color));
    cells.push(pick(choices, random));
  }
  if (new Set(cells).size !== colors.length) return;
  const locked = chooseIce(cells, tuning.ice, random);
  if (!locked) return;
  const opening = Array.from({ length: 6 }, (_, index) => cells.slice(index * 6, index * 6 + 6));
  const refillSeed = Math.floor(random() * 0x100000000) || 1;
  const authored = { opening, refillSeed, ...(locked.length ? { locked } : {}) };
  const makeState = () => domain.createCampaignOpeningAttempt(level, revision, { ...tuning, ...authored });
  let state = makeState();
  if (domain.findMatches(state.board).length) return;
  const first = firstMatches(domain, state);
  if (first.length < 3) return;
  const thaws = first.filter(({ shift, pieces }) => {
    const count = pieces.filter(piece => piece.locked).length;
    return level === 46 ? shift.axis === 'column' && count === 1 : count > 0;
  });
  if (locked.length && !thaws.length) return;
  let teach = locked.length ? thaws : first;
  if (tuning.starsAtStart) {
    const available = cells.map((_, index) => index).filter(index => !locked.includes(index));
    const starred = [];
    if (tuning.cue && 'star' in tuning.cue) {
      const match = pick(first, random);
      const movable = match.pieces.map(piece => state.board.cells.indexOf(piece.id)).filter(index => {
        const to = match.board.cells.indexOf(state.board.cells[index]);
        return Math.abs(index - to) === (match.shift.axis === 'row' ? 1 : 6);
      });
      if (!movable.length) return;
      starred.push(pick(movable, random));
    }
    while (starred.length < tuning.starsAtStart) starred.push(pick(available.filter(index => !starred.includes(index)), random));
    authored.starred = starred;
    state = makeState();
    teach = firstMatches(domain, state).filter(choice => !locked.length || choice.pieces.some(piece => piece.locked));
  }
  if (tuning.cue) {
    const cues = teach.map(choice => cueFor(state, choice, tuning.cue)).filter(Boolean);
    if (!cues.length) return;
    authored.cue = pick(cues, random);
  }
  const choices = authored.cue ? teach.filter(choice => sameShift(choice.shift, authored.cue.shift)) : teach;
  const starts = choices.map(({ shift }) => ({ shift, result: domain.attemptCampaignShift(state, shift) }))
    .filter(({ result }) => result.accepted && result.state.outcome.status !== 'retry');
  if (!starts.length) return;
  // Keep the intended early thaw useful and check the remaining lock can be removed along a proof.
  const surviving = first.filter(({ shift }) => {
    const result = domain.attemptCampaignShift(state, shift);
    return result.accepted && result.state.outcome.status !== 'retry';
  });
  return surviving.length >= 2 ? { authored, starts, state } : undefined;
}

function progressGain(before, after) {
  return before.goals.reduce((total, goal, index) => total +
    (Math.min(goal.target, after.goals[index].collected) - Math.min(goal.target, goal.collected)) /
    (goal.kind === 'points' ? 1200 : goal.kind === 'stars' ? 0.21 : 4), 0);
}

function rollout(domain, start, random, prefix = []) {
  let state = start.result.state;
  const moves = [...prefix, start.shift];
  const late = state.level > priorLastLevel;
  while (state.outcome.status === 'playing') {
    const shortSwipes = firstMatches(domain, state);
    const candidates = late && state.level !== 100 ? [...shortSwipes, ...firstMatches(domain, state, multiCellShifts)] : shortSwipes;
    if (!candidates.length) return;
    const urgency = remaining(state, 'stars');
    const ranked = candidates.map(({ shift, pieces }) => ({
      shift, weight: pieces.reduce((weight, piece) => weight + .13 +
        (piece.locked ? 1.7 : 0) + (piece.starred && urgency ? 4.7 : 0) +
        (state.goals.some(goal => goal.color === piece.color && goal.collected < goal.target) ? late ? 1.2 : .65 : 0),
      random() * 1.9 - (late && Math.abs(shift.offset) > 1 ? .35 : 0)),
    })).sort((a, b) => b.weight - a.weight).slice(0, late ? 5 : config.branchWidth);
    const turns = ranked.map(({ shift }) => {
      const result = domain.attemptCampaignShift(state, shift);
      const next = result.state;
      const weight = next.outcome.status === 'won' ? 100 : next.outcome.status === 'retry' ? -100
        : progressGain(state, next) + (result.accepted ? result.events.filter(event => event.type === 'clear')
          .flatMap(event => event.removed).filter(piece => piece.locked).length * 1.9 : 0) +
          Math.min(7, firstMatches(domain, next).length) * .15 + (next.score - state.score) / 3500 + random() * 1.65;
      return { shift, next, weight };
    }).sort((a, b) => b.weight - a.weight);
    state = turns[0].next;
    moves.push(turns[0].shift);
  }
  if (state.outcome.status === 'won' && !Object.values(state.board.pieces).some(piece => piece.locked)) return { state, moves };
}

function generateLevel(domain, level) {
  const tuning = domain.CAMPAIGN_TUNING[level];
  const random = randomSource((config.seed ^ Math.imul(level, 0x9e3779b9)) >>> 0);
  let nearest;
  // Level 35 is a one-swipe win by design. Other teaching boards and the finale have preferred proof margins.
  const margin = level === 35 ? 12 : tuning.cue ? 5 : level === 50 ? 4 : level >= 44 ? 4 : 5;
  const candidateLimit = level < 41 ? config.candidates : config.lateCandidates;
  for (let index = 0; index < candidateLimit; index++) {
    const opening = candidate(domain, level, tuning, random);
    if (!opening) continue;
    for (let run = 0; run < config.rollouts; run++) {
      const solved = rollout(domain, pick(opening.starts, random), random);
      if (!solved) continue;
      const distance = Math.abs(margin - solved.state.movesRemaining);
      if (!nearest || distance < nearest.distance) {
        nearest = { authored: opening.authored, solved, distance, candidate: index + 1, rollout: run + 1 };
      }
      if (!distance || level === 46) return nearest;
    }
  }
  if (!nearest) throw new Error('No winning candidate in bounded search for Level ' + level);
  return nearest;
}

function findLateProof(domain, level, fixedOpening) {
  const tuning = domain.LATE_CAMPAIGN_TUNING[level];
  const seed = (config.seed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
  const random = randomSource(seed);
  const openingFor = authored => domain.createCampaignOpeningAttempt(level, domain.LATE_CAMPAIGN_REVISION, {
    ...tuning, ...authored,
  });
  const limit = fixedOpening ? 1 : 1000;
  const rollouts = fixedOpening ? 160 : 16;
  const colorGoals = tuning.goals.filter(goal => goal.color).length;
  const startFrom = (state, shift) => ({ shift, result: domain.attemptCampaignShift(state, shift) });
  const alive = ({ result }) => result.accepted && result.state.outcome.status !== 'retry';
  const thaw = ({ result }) => result.events.some(event =>
    event.type === 'clear' && event.removed.some(piece => piece.locked));
  const checkpoint = evidence => writeFileSync(new URL('level-' + level + '.json', lateScratch),
    JSON.stringify(evidence, null, 2) + '\n');
  let bestPair;
  const distanceFromMargin = proof => Math.abs(proof.budget - proof.moves.length - 4);

  for (let index = 0; index < limit; index++) {
    const opening = fixedOpening ? { authored: fixedOpening, state: openingFor(fixedOpening) } :
      candidate(domain, level, tuning, random, colorGoals >= 2 ? Math.min(colorGoals, 1 + Math.floor(index / 16)) : 0);
    if (!opening) continue;
    const { authored, state } = opening;
    const starts = opening.starts ?? firstMatches(domain, state).map(({ shift }) => startFrom(state, shift))
      .filter(start => alive(start) && (!tuning.ice || thaw(start)));
    if (!starts.length) continue;

    for (let trial = 0; trial < rollouts; trial++) {
      const start = pick(starts, random);
      if (level === 100 && !thaw(start)) continue;
      const result = rollout(domain, start, random);
      if (!result) continue;
      const proof = proofForOpening(domain, state, result.moves);
      const evidence = { seed, candidate: index + 1, rollout: trial + 1, authored, proof };
      if (!bestPair) checkpoint(evidence);
      if (level !== 100) return evidence;

      const followUps = firstMatches(domain, start.result.state)
        .filter(({ shift }) => !sameShift(shift, result.moves[1]))
        .map(({ shift }) => startFrom(start.result.state, shift)).filter(alive);
      for (let branch = 0; branch < followUps.length * 4; branch++) {
        const alternate = rollout(domain, followUps[branch % followUps.length], random, [start.shift]);
        if (!alternate) continue;
        const finale = proofForOpening(domain, state, alternate.moves);
        const distance = distanceFromMargin(proof) + distanceFromMargin(finale);
        if (!bestPair || distance < bestPair.distance) {
          bestPair = { ...evidence, finale, distance };
          checkpoint(bestPair);
        }
        if (!fixedOpening || bestPair.distance <= 1) return bestPair;
      }
      if (bestPair && trial + 1 >= bestPair.rollout + 24) return bestPair;
    }
  }
  if (bestPair) return bestPair;
  throw new Error('No qualifying proof in bounded search for Level ' + level);
}

function findExtensionProof(domain, level, tuning, checkpoint, fixedOpening) {
  const revision = domain.CAMPAIGN_BOOSTERS_REVISION;
  const seed = campaignDecisionSeed(0xc9f31801, level, 0);
  const random = randomSource(seed);
  const colorGoals = tuning.goals.filter(goal => goal.color).length;
  const desiredWins = level <= 120 ? 2 : 1;
  const maxCandidates = fixedOpening ? 1 : 350;
  const trials = fixedOpening ? 100 : 8;
  let best;
  for (let index = 0; index < maxCandidates; index++) {
    let opening;
    if (fixedOpening) {
      const state = domain.createCampaignOpeningAttempt(level, revision, { ...tuning, ...fixedOpening });
      opening = { authored: fixedOpening, state, starts: firstMatches(domain, state)
        .filter(({ pieces }) => !tuning.ice || pieces.some(piece => piece.locked))
        .map(({ shift }) => ({ shift, result: domain.attemptCampaignShift(state, shift) })) };
    } else {
      opening = candidate(domain, level, tuning, random, colorGoals >= 2 ? Math.min(colorGoals + 1, 2 + Math.floor(index / 20)) : 0, revision);
    }
    if (!opening?.starts.length) continue;
    for (let trial = 0; trial < trials; trial++) {
      const solved = rollout(domain, pick(opening.starts, random), random);
      if (!solved) continue;
      const proof = proofForOpening(domain, opening.state, solved.moves);
      const result = { seed, authored: opening.authored, proof, candidate: index + 1, rollout: trial + 1 };
      if (!best) writeFileSync(checkpoint, JSON.stringify(result, null, 2) + '\n');
      if (fixedOpening) return result;
      const pilotWins = Array.from({ length: 4 }, (_, i) => campaignDecisionSeed(0xa1850915, level, i))
        .filter(decisionSeed => simulateCampaignAttempt(domain, opening.state, 'visible-goal-greedy', decisionSeed)
          .outcome.status === 'won').length;
      if (!best || pilotWins > best.pilotWins) {
        best = { ...result, pilotWins };
        writeFileSync(checkpoint, JSON.stringify(best, null, 2) + '\n');
      }
      if (pilotWins >= desiredWins) return best;
      break;
    }
    if (best && index >= best.candidate + 35) return best;
  }
  if (best) return best;
  throw new Error('No qualifying swipe proof in bounded search for Level ' + level);
}

// Pilot the measured color and star outliers on fresh boards with the same plan constraints.
const pilotLevels = [51, 57, 77, 85, 86, 87, 90, 93, 95, 97, 99];
function pilotLateOpening(domain, level) {
  const tuning = domain.LATE_CAMPAIGN_TUNING[level];
  const seed = (0xd66c568b ^ Math.imul(level, 0x9e3779b9)) >>> 0;
  const random = randomSource(seed);
  const policy = 'visible-goal-greedy';
  const pilotSeeds = Array.from({ length: 8 }, (_, index) => campaignDecisionSeed(145901, level, index));
  const minimumWins = level === 51 ? 5 : 3;
  const colorGoals = tuning.goals.filter(goal => goal.color).length;
  const tested = [];
  let best;
  const [candidateLimit, pilotLimit, extraGoalWeight] = level === 77 ? [1200, 140, 5] : [450, 60, Math.min(3, colorGoals + 1)];
  for (let index = 0; index < candidateLimit && tested.length < pilotLimit; index++) {
    const opening = candidate(domain, level, tuning, random, extraGoalWeight);
    if (!opening) continue;
    const wins = pilotSeeds.filter(decisionSeed =>
      simulateCampaignAttempt(domain, opening.state, policy, decisionSeed).outcome.status === 'won').length;
    tested.push({ candidate: index + 1, wins });
    if (wins < minimumWins) continue;
    for (let trial = 0; trial < 12; trial++) {
      const solved = rollout(domain, pick(opening.starts, random), random);
      if (!solved) continue;
      const proof = proofForOpening(domain, opening.state, solved.moves);
      best = { seed, candidate: index + 1, rollout: trial + 1, authored: opening.authored, proof, wins };
      writeFileSync(new URL('level-' + level + '.json', lateScratch), JSON.stringify(best, null, 2) + '\n');
      break;
    }
    if (best) break;
  }
  writeFileSync(new URL('pilot-' + level + '.json', lateScratch),
    JSON.stringify({ level, policy, seed, pilotSeeds, tested, best }, null, 2) + '\n');
  return best;
}

function refineLevel47(domain) {
  const level = 47;
  const tuning = domain.CAMPAIGN_TUNING[level];
  const random = randomSource(level47.openingSeed);
  const seeds = Array.from({ length: level47.trials }, (_, index) =>
    (level47.pilotSeed ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0);
  const compared = [];
  let best;
  for (let index = 0; index < level47.limit; index++) {
    const opening = candidate(domain, level, tuning, random, level47.extraGoalWeight);
    if (!opening) continue;
    const wins = seeds.flatMap(seed => {
      const moves = [];
      const state = simulateCampaignAttempt(domain, opening.state, 'visible-goal-greedy', seed, shift => moves.push(shift));
      return state.outcome.status === 'won' ? [{ seed, state, moves }] : [];
    });
    const pilotWins = wins.length;
    compared.push({ candidate: index + 1, pilotWins });
    if (pilotWins < level47.minimumPilotWins || pilotWins <= (best?.pilotWins ?? 0)) continue;
    // The pilot watches the settled resolver, so its successful multi-cell route can be verified like any recorded swipe.
    const solved = wins.sort((a, b) => Math.abs(a.state.movesRemaining - 4) - Math.abs(b.state.movesRemaining - 4) ||
      a.moves.filter(shift => Math.abs(shift.offset) > 1).length - b.moves.filter(shift => Math.abs(shift.offset) > 1).length)[0];
    best = { authored: opening.authored, solved, candidate: index + 1, pilotWins, proofSeed: solved.seed };
    if ((best?.pilotWins ?? 0) >= level47.stopAtWins) break;
  }
  writeFileSync(new URL('level-47-comparison.json', scratch), JSON.stringify({
    config: level47, seeds, compared, selected: best ? { candidate: best.candidate, pilotWins: best.pilotWins, proofSeed: best.proofSeed } : null,
  }, null, 2) + '\n');
  return best ?? generateLevel(domain, level);
}

function proofForOpening(domain, opening, moves) {
  let state = opening;
  const acceptedMoves = [];
  for (const shift of moves) {
    const turn = domain.attemptCampaignShift(state, shift);
    if (!turn.accepted) throw new Error('Rejected proof move for Level ' + state.level);
    state = turn.state;
    acceptedMoves.push(shift);
    if (state.outcome.status === 'won') return {
      level: state.level, budget: opening.movesRemaining,
      targets: state.goals.map(goal => [goal.color ?? goal.kind, goal.target]),
      moves: acceptedMoves, collected: state.goals.map(goal => goal.collected),
    };
  }
  throw new Error('Recorded moves did not win Level ' + opening.level + ' revision ' + domain.campaignAttemptRevision(opening));
}

function continuedProof(domain, opening, { proof, continuation: { prefixLength, policy, seed } }) {
  const moves = proof.moves.slice(0, prefixLength);
  const afterPrefix = moves.reduce((state, shift) => {
    const turn = domain.attemptCampaignShift(state, shift);
    if (!turn.accepted) throw new Error('Rejected archived opening shift on Level ' + opening.level);
    return turn.state;
  }, opening);
  const oneCell = {
    ...domain,
    legalMoves: board => domain.legalMoves(board).filter(shift => shift.offset === 1 || shift.offset === 5),
  };
  const settled = simulateCampaignAttempt(oneCell, afterPrefix, policy, seed, shift => moves.push(shift));
  if (settled.outcome.status !== 'won') throw new Error('Recorded continuation did not win Level ' + opening.level);
  return proofForOpening(domain, opening, moves);
}

function currentProof(domain, level, input) {
  const opening = domain.createCampaignAttempt(level);
  if (opening.definitionRevision >= domain.CAMPAIGN_BOOSTERS_REVISION) {
    return proofForOpening(domain, opening, existingProofs[level - 1].moves);
  }
  if (archivedStars.has(level)) return proofForOpening(domain, opening, existingProofs[level - 1].moves);
  const archived = archivedContinuations.get(level);
  return archived ? continuedProof(domain, opening, archived) : proofForOpening(domain, opening, input.moves);
}

function playAvailableRoute(domain, opening, moves) {
  let state = opening;
  const earned = new Set(), fired = new Set(), used = [];
  for (const shift of moves) {
    const turn = domain.attemptCampaignShift(state, shift);
    if (!turn.accepted) return;
    used.push(shift);
    for (const event of turn.events) {
      for (const piece of event.added) if (piece.booster) earned.add(piece.booster);
      for (const blast of event.boosterBlasts ?? []) fired.add(blast.kind);
    }
    state = turn.state;
    if (state.outcome.status !== 'playing') break;
  }
  return { state, earned, fired, used };
}

function boosterPracticeProof(domain, opening, oldProof, current) {
  const { level } = opening;
  const cues = [];
  let lesson = opening;
  for (let cue = domain.campaignOpeningCue(lesson); cue; cue = domain.campaignOpeningCue(lesson)) {
    const turn = domain.attemptCampaignShift(lesson, cue.shift);
    if (!turn.accepted) throw new Error('Illegal authored cue on Level ' + level);
    cues.push(cue.shift);
    lesson = turn.state;
  }

  function acceptedProof(moves) {
    if (!cues.every((shift, index) => moves[index] && sameShift(shift, moves[index]))) return;
    const trial = playAvailableRoute(domain, opening, moves);
    if (!trial || trial.state.outcome.status !== 'won') return;
    if ((level === 4 || level === 5) && !trial.earned.has('bomb')) return;
    if (level === 7 && !trial.fired.has('crossburst')) return;
    if (level === 10 && trial.earned.size < 2) return;
    if ([3, 6, 8, 9].includes(level) && trial.state.movesRemaining < 3) return;
    if (level > 50 && Object.values(trial.state.board.pieces).some(piece => piece.locked)) return;
    return proofForOpening(domain, opening, trial.used);
  }

  const saved = acceptedProof(oldProof.moves) ?? acceptedProof(current.moves);
  if (saved) return saved;

  const starts = cues.length ? [cues] : [[oldProof.moves[0]]];
  if (!cues.length && level <= 50) starts.push([]);
  if (level === 4 || level === 7 || level === 10) {
    const kind = level === 4 ? 'bomb' : level === 7 ? 'crossburst' : 'color-sweep';
    const earns = oneCellShifts.filter(shift => playAvailableRoute(domain, opening, [shift])?.earned.has(kind));
    starts.unshift(...earns.map(shift => [shift]));
  }
  const shortSwipes = {
    ...domain,
    legalMoves: board => {
      const legal = domain.legalMoves(board);
      const short = legal.filter(({ offset }) => offset === 1 || offset === 5);
      return short.length ? short : legal;
    },
  };
  for (const prefix of starts) {
    const start = playAvailableRoute(domain, opening, prefix)?.state;
    if (!start) continue;
    for (const decisions of [shortSwipes, domain]) {
      for (let trial = 0; trial < 48; trial++) {
        const moves = [...prefix];
        const seed = campaignDecisionSeed(0xc0ad4811, level, trial);
        const result = simulateCampaignAttempt(decisions, start, 'visible-goal-greedy', seed, shift => moves.push(shift));
        if (result.outcome.status !== 'won') continue;
        const proof = acceptedProof(moves);
        if (proof) return proof;
      }
    }
  }
  throw new Error('No current campaign booster proof found for Level ' + level);
}

function verifyArchive(domain, proof, revision) {
  const { level } = proof;
  const replayed = proofForOpening(domain, domain.createCampaignAttempt(level, revision), proof.moves);
  if (!isDeepStrictEqual(replayed, proof)) throw new Error('Archived proof drifted for Level ' + level + ' revision ' + revision);
}

function regenerateAuthored(domain) {
  const authored = selected ? { ...domain.CAMPAIGN_OPENINGS } : {};
  const proofs = selected ? existingProofs.slice(15, priorLastLevel) : Array(35);
  const search = selected && existsSync(searchPath) ? JSON.parse(readFileSync(searchPath)).levels : Array(35);
  for (let level = 16; level <= 50; level++) {
    if (selected !== undefined && level !== selected) continue;
    const { authored: opening, solved: { state, moves }, candidate, rollout, proofSeed } =
      level === 47 ? refineLevel47(domain) : generateLevel(domain, level);
    authored[level] = opening;
    const generatedProof = { level, budget: domain.CAMPAIGN_TUNING[level].moveBudget,
      targets: state.goals.map(goal => [goal.color ?? goal.kind, goal.target]), moves, collected: state.goals.map(goal => goal.collected) };
    const continued = archivedContinuations.get(level);
    const archived = archivedProofs.get(level) ?? (continued?.sourceRevision === domain.REVISED_CAMPAIGN_REVISION ? continued.proof : undefined);
    if (archived && (!isDeepStrictEqual(generatedProof, archived) ||
        !isDeepStrictEqual(opening, domain.CAMPAIGN_OPENINGS[level]))) {
      throw new Error('Historical generation drifted from the accepted opening or proof for Level ' + level);
    }
    proofs[level - 16] = currentProof(domain, level, archived ?? generatedProof);
    search[level - 16] = { level, candidate, rollout, proofSeed, movesLeft: state.movesRemaining };
    writeFileSync(new URL('level-' + level + '.json', scratch), JSON.stringify({
      config, search: search[level - 16], opening, proof: generatedProof,
    }, null, 2) + '\n');
    console.log('Level %d · candidate %d, %s, %d moves left', level, candidate,
      proofSeed ? 'pilot proof seed ' + proofSeed : 'rollout ' + rollout, state.movesRemaining);
  }
  return { authored, proofs, search };
}

function verifyFixedOpenings(domain) {
  if (existingProofs.length !== domain.LAST_CAMPAIGN_LEVEL ||
      existingProofs.some(({ level }, index) => level !== index + 1)) {
    throw new Error('Expected one proof per level in campaign order');
  }
  const updates = new Map();
  for (const proof of existingProofs) {
    const { level } = proof;
    if (selected !== undefined && level !== selected) continue;
    const archived = archivedProofs.get(level);
    const continued = archivedContinuations.get(level);
    if (archived) verifyArchive(domain, archived, domain.REVISED_CAMPAIGN_REVISION);
    if (continued) verifyArchive(domain, continued.proof, continued.sourceRevision);
    const starArchive = archivedStars.get(level);
    if (starArchive) verifyArchive(domain, starArchive.proof, starArchive.sourceRevision);
    const beforeLevel18Relief = archivedLevel18Relief.get(level);
    if (beforeLevel18Relief) verifyArchive(domain, beforeLevel18Relief, domain.CAMPAIGN_LENGTH_REVISION);
    const beforeStarIncrease = archivedStarIncreases.get(level);
    if (beforeStarIncrease) verifyArchive(domain, beforeStarIncrease, domain.CAMPAIGN_LENGTH_REVISION);
    const beforeLevel59Score = archivedLevel59Score.get(level);
    if (beforeLevel59Score) verifyArchive(domain, beforeLevel59Score, domain.CAMPAIGN_LENGTH_REVISION);
    const beforeLevel69Relief = archivedLevel69Relief.get(level);
    if (beforeLevel69Relief) verifyArchive(domain, beforeLevel69Relief, domain.CAMPAIGN_LENGTH_REVISION);
    const beforeLevel70Score = archivedLevel70Score.get(level);
    if (beforeLevel70Score) verifyArchive(domain, beforeLevel70Score, domain.CAMPAIGN_STAR_INCREASE_REVISION);
    const beforeLevel80Score = archivedLevel80Score.get(level);
    if (beforeLevel80Score) verifyArchive(domain, beforeLevel80Score, domain.CAMPAIGN_STAR_INCREASE_REVISION);
    const beforeLevel86Relief = archivedLevel86Relief.get(level);
    if (beforeLevel86Relief) verifyArchive(domain, beforeLevel86Relief, domain.CAMPAIGN_STAR_INCREASE_REVISION);
    const beforeLevel89Relief = archivedLevel89Relief.get(level);
    if (beforeLevel89Relief) verifyArchive(domain, beforeLevel89Relief, domain.CAMPAIGN_LENGTH_REVISION);
    const beforeLevel95Budget = archivedLevel95Budget.get(level);
    if (beforeLevel95Budget) verifyArchive(domain, beforeLevel95Budget, domain.CAMPAIGN_STAR_INCREASE_REVISION);
    const beforeLevel106Budget = archivedLevel106Budget.get(level);
    if (beforeLevel106Budget) verifyArchive(domain, beforeLevel106Budget, domain.CAMPAIGN_STAR_INCREASE_REVISION);
    const beforeFirstSwipes = archivedFirstSwipes.get(level);
    if (beforeFirstSwipes) verifyArchive(domain, beforeFirstSwipes, domain.CAMPAIGN_LENGTH_REVISION);
    const beforeLength = archivedLength.get(level);
    const beforeLengthRevision = domain.preLengthCampaignRevision(level);
    if (beforeLength) verifyArchive(domain, beforeLength, beforeLengthRevision);
    const beforeLongStage = archivedLongStages.get(level);
    if (beforeLongStage) verifyArchive(domain, beforeLongStage.proof, beforeLongStage.sourceRevision);
    const oldBudget = archivedBudgets.get(level);
    if (oldBudget) verifyArchive(domain, oldBudget.proof, oldBudget.sourceRevision);
    const revisionEight = archivedStarQuotas.get(level) ?? archivedLateScores.get(level) ?? archivedEarlyScores.get(level)
      ?? (oldBudget?.sourceRevision === domain.CAMPAIGN_BOOSTERS_REVISION ? oldBudget.proof : undefined)
      ?? (beforeLongStage?.sourceRevision === domain.CAMPAIGN_BOOSTERS_REVISION ? beforeLongStage.proof : undefined)
      ?? (beforeLengthRevision === domain.CAMPAIGN_BOOSTERS_REVISION ? beforeLength : undefined);
    if (revisionEight) verifyArchive(domain, revisionEight, domain.CAMPAIGN_BOOSTERS_REVISION);
    if (level <= publishedLastLevel && domain.hasCampaignDefinition(level, domain.CAMPAIGN_BOOSTERS_REVISION)) {
      const previous = archivedBoosters.get(level) ?? {
        proof: revisionEight ?? proof, sourceRevision: domain.preBoostersCampaignRevision(level),
      };
      verifyArchive(domain, previous.proof, previous.sourceRevision);
      if (mode === '--update-boosters' && !revisionEight && !oldBudget && !beforeLongStage &&
          !domain.hasCampaignDefinition(level, domain.CAMPAIGN_LENGTH_REVISION)) {
        const current = boosterPracticeProof(domain, domain.createCampaignAttempt(level), previous.proof, proof);
        if (!isDeepStrictEqual(current, proof)) updates.set(level, current);
        if (!isDeepStrictEqual(current, previous.proof)) archivedBoosters.set(level, previous);
        else archivedBoosters.delete(level);
        continue;
      }
    }
    const current = currentProof(domain, level, archived ?? proof);
    const prior = beforeFirstSwipes ?? beforeLevel106Budget ?? beforeLevel95Budget ?? beforeLevel89Relief ?? beforeLevel86Relief ?? beforeLevel80Score ?? beforeLevel70Score ?? beforeLevel69Relief ??
      beforeLevel59Score ?? beforeStarIncrease ?? beforeLevel18Relief ?? beforeLength ?? beforeLongStage?.proof ?? oldBudget?.proof ??
      revisionEight ?? continued?.proof ?? archived;
    if (mode === '--update-goals' && prior) {
      if (!isDeepStrictEqual(current, proof)) updates.set(level, current);
      console.log('Level %d · %d → %d moves', level, prior.moves.length, current.moves.length);
    } else if (!isDeepStrictEqual(current, proof)) {
      throw new Error('Proof differs from the fixed current board for Level ' + level);
    }
  }
  if (selected === undefined || selected === publishedLastLevel) {
    const alternate = JSON.parse(readFileSync(finalePath, 'utf8'));
    verifyArchive(domain, alternate, domain.LATE_CAMPAIGN_REVISION);
    const primary = archivedStars.get(publishedLastLevel).proof;
    if (!sameShift(primary.moves[0], alternate.moves[0]) || sameShift(primary.moves[1], alternate.moves[1])) {
      throw new Error('The finale proofs must share a first move and then diverge');
    }
  }
  return updates;
}

const revisedStart = original.search(/\{\s*"level": 16,/);
if (revisedStart < 0) throw new Error('Missing Level 16 replay fixture');
const legacyPrefix = original.slice(0, revisedStart).replace(/ +$/, '');
const formatReplays = proofs => proofs.map(({ level, budget, targets, moves, collected }) =>
  '  {\n    "level": ' + level + ', "budget": ' + budget + ', "targets": ' + JSON.stringify(targets) +
  ',\n    "moves": [\n' + moves.map(move => '      ' + JSON.stringify(move)).join(',\n') +
  '\n    ],\n    "collected": ' + JSON.stringify(collected) + '\n  }').join(',\n');
const formatOpenings = data => Object.entries(data).map(([level, { opening, refillSeed, locked, starred, cue }]) => {
  const rows = opening.map(colors => '      [' + colors.map(color => "'" + color + "'").join(', ') + '],').join('\n');
  const message = cue?.message.replaceAll("'", "\\'");
  return '  ' + level + ': {\n    opening: [\n' + rows + '\n    ],\n    refillSeed: ' + refillSeed + ',\n' +
    (locked ? '    locked: [' + locked.join(', ') + '],\n' : '') + (starred ? '    starred: [' + starred.join(', ') + '],\n' : '') +
    (cue ? "    cue: { shift: { axis: '" + cue.shift.axis + "', index: " + cue.shift.index + ', offset: ' + cue.shift.offset +
      ' }, source: ' + cue.source + ', destination: ' + cue.destination + ", message: '" + message + "' },\n" : '') + '  },';
}).join('\n');
const priorReplays = original.slice(0, original.search(/\r?\n\]\s*$/)).split(/,\r?\n  \{\r?\n    "level": 51,/)[0];
const serializeLateProofs = proofs => priorReplays + ',\n' + formatReplays(proofs) + '\n]\n';
if (extensionMode) {
  mkdirSync(extensionScratch, { recursive: true });
  await withCampaignDomain(domain => {
    const authored = { ...domain.CAMPAIGN_EXTENSION_OPENINGS };
    const proofs = new Map(existingProofs.slice(publishedLastLevel).map(proof => [proof.level, proof]));
    const levels = selected === undefined ? Object.keys(domain.CAMPAIGN_EXTENSION_TUNING).map(Number) : [selected];
    for (const level of levels) {
      const tuning = domain.CAMPAIGN_EXTENSION_TUNING[level];
      const checkpoint = new URL('level-' + level + '.json', extensionScratch);
      const fixed = mode === '--refine-extension' ? authored[level] : undefined;
      if (mode === '--refine-extension' && !fixed) throw new Error('Missing opening for Level ' + level);
      const prior = mode === '--resume-extension' && existsSync(checkpoint) ? JSON.parse(readFileSync(checkpoint, 'utf8')) : undefined;
      const result = prior ?? findExtensionProof(domain, level, tuning, checkpoint, fixed);
      const starting = domain.createCampaignOpeningAttempt(level, domain.CAMPAIGN_BOOSTERS_REVISION, {
        ...tuning, ...result.authored,
      });
      if (!isDeepStrictEqual(proofForOpening(domain, starting, result.proof.moves), result.proof)) {
        throw new Error('Saved checkpoint differs from Level ' + level + ' tuning');
      }
      authored[level] = result.authored;
      proofs.set(level, result.proof);
      console.log('Level %d · candidate %d, rollout %d, %d moves left%s', level, result.candidate, result.rollout,
        result.proof.budget - result.proof.moves.length, result.pilotWins === undefined ? '' : ', pilot ' + result.pilotWins + '/4');
    }
    const generated = "import type { CampaignOpening } from './campaignDifficulty';\nimport type { ExtensionCampaignLevelId } from './campaignLevels';\n\n" +
      '// Fixed openings authored with scripts/campaign-generate.mjs --write-extension.\n' +
      'export const CAMPAIGN_EXTENSION_OPENINGS: Readonly<Record<ExtensionCampaignLevelId, CampaignOpening>> = {\n' +
      formatOpenings(authored) + '\n};\n';
    const prior = original.replace(/\r?\n\]\s*$/, '').split(/,\r?\n  \{\r?\n    "level": 101,/)[0];
    const output = prior + ',\n' + formatReplays([...proofs.values()].sort((a, b) => a.level - b.level)) + '\n]\n';
    if (!isDeepStrictEqual(JSON.parse(output).slice(0, publishedLastLevel), existingProofs.slice(0, publishedLastLevel))) {
      throw new Error('Expansion output changed published proofs');
    }
    writeFileSync(extensionOpeningsPath, generated);
    writeFileSync(fixturePath, output);
  });
} else if (lateMode) {
  mkdirSync(lateScratch, { recursive: true });
  await withCampaignDomain(async domain => {
    const authored = { ...domain.LATE_CAMPAIGN_OPENINGS };
    const proofs = new Map(existingProofs.slice(priorLastLevel, publishedLastLevel).map(proof => [proof.level, proof]));
    const levels = selected === undefined ? mode === '--pilot-expansion' ? pilotLevels :
      Object.keys(domain.LATE_CAMPAIGN_TUNING).map(Number) : [selected];
    for (const level of levels) {
      const fixed = mode === '--refine-expansion' ? authored[level] : undefined;
      if (mode === '--refine-expansion' && !fixed) throw new Error('Missing opening for Level ' + level);
      const checkpoint = new URL('level-' + level + '.json', lateScratch);
      const prior = mode === '--resume-expansion' && existsSync(checkpoint) ? JSON.parse(readFileSync(checkpoint, 'utf8')) : undefined;
      const result = mode === '--pilot-expansion' ? pilotLateOpening(domain, level) :
        prior && (level !== 100 || prior.finale) ? prior : findLateProof(domain, level, fixed);
      if (!result) {
        console.log('Level %d · no pilot opening met the selection threshold, retaining its verified opening', level);
        continue;
      }
      const starting = domain.createCampaignOpeningAttempt(level, domain.LATE_CAMPAIGN_REVISION, {
        ...domain.LATE_CAMPAIGN_TUNING[level], ...result.authored,
      });
      if (!isDeepStrictEqual(proofForOpening(domain, starting, result.proof.moves), result.proof)) {
        throw new Error('Saved checkpoint differs from Level ' + level + ' tuning');
      }
      authored[level] = result.authored;
      proofs.set(level, result.proof);
      if (result.finale) writeFileSync(finalePath, formatReplays([result.finale]).trimStart() + '\n');
      console.log('Level %d · candidate %d, rollout %d, %d moves left%s', level, result.candidate, result.rollout,
        result.proof.budget - result.proof.moves.length, result.finale ? ' and verified alternate follow-up' : '');
    }
    const generated = "import type { CampaignOpening } from './campaignDifficulty';\nimport type { LateCampaignLevelId } from './campaignLevels';\n\n" +
      '// Fixed openings authored with scripts/campaign-generate.mjs.\n' +
      'export const LATE_CAMPAIGN_OPENINGS: Readonly<Record<LateCampaignLevelId, CampaignOpening>> = {\n' +
      formatOpenings(authored) + '\n};\n';
    const output = serializeLateProofs([...proofs.values(), ...existingProofs.slice(publishedLastLevel)].sort((a, b) => a.level - b.level));
    if (!isDeepStrictEqual(JSON.parse(output).slice(0, priorLastLevel), existingProofs.slice(0, priorLastLevel))) {
      throw new Error('Expansion output changed prior proofs');
    }
    writeFileSync(lateOpeningsPath, generated);
    writeFileSync(fixturePath, output);
  });
} else if (fixedMode) {
  const updates = await withCampaignDomain(verifyFixedOpenings);
  if (updates.size) {
    const updated = original.replace(/(^  \{\r?\n    "level": (\d+),[\s\S]*?^  \})(?=,?\r?$)/gm,
      (entry, _, level) => updates.has(Number(level)) ? formatReplays([updates.get(Number(level))]) : entry);
    if (!isDeepStrictEqual(JSON.parse(updated), existingProofs.map(proof => updates.get(proof.level) ?? proof))) {
      throw new Error('Unable to replace just the changed replay entries');
    }
    writeFileSync(fixturePath, updated);
  }
  if (mode === '--update-boosters') {
    const history = [...archivedBoosters.values()].sort((a, b) => a.proof.level - b.proof.level);
    const archive = history.map(({ sourceRevision, proof }) =>
      '  { "sourceRevision": ' + sourceRevision + ', "proof": ' + formatReplays([proof]).trimStart() + ' }').join(',\n');
    writeFileSync(boosterArchivePath, '[\n' + archive + '\n]\n');
    console.log('Updated %d current proofs and retained %d affected historical routes', updates.size, history.length);
  }
  console.log('Verified fixed openings for ' + (selected === undefined ? 'all ' + existingProofs.length + ' levels' : 'Level ' + selected));
} else {
  const output = await withCampaignDomain(regenerateAuthored);
  const generated = "import type { CampaignOpening } from './campaignDifficulty';\nimport type { RevisedCampaignLevel } from './campaignTuning';\n\n" +
    '// Generated by node scripts/campaign-generate.mjs --write.\n' +
    'export const CAMPAIGN_OPENINGS: Readonly<Record<RevisedCampaignLevel, CampaignOpening>> = {\n' + formatOpenings(output.authored) + '\n};\n';
  if (mode === '--write') {
    writeFileSync(openingsPath, generated);
    writeFileSync(fixturePath, legacyPrefix + formatReplays([...output.proofs, ...existingProofs.slice(priorLastLevel)]) + '\n]\n');
  } else if (readFileSync(openingsPath, 'utf8').replaceAll('\r\n', '\n') !== generated ||
      !isDeepStrictEqual(existingProofs.slice(15, priorLastLevel), output.proofs)) {
    throw new Error('Generated data differs from the checked-in campaign');
  }
  writeFileSync(searchPath, JSON.stringify({ config, levels: output.search }, null, 2) + '\n');
}
