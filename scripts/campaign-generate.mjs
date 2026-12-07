import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { oneCellShifts, randomSource, withCampaignDomain } from './campaign-local.mjs';
import { simulateCampaignAttempt } from './campaign-simulate.mjs';

const root = new URL('../', import.meta.url);
const fixturePath = new URL('tests/domain/campaign-winning-replays.json', root);
const archivePath = new URL('tests/domain/campaign-mixed-revision-2.json', root);
const continuationArchives = [
  'tests/domain/campaign-score-revision-archive.json',
  'tests/domain/campaign-debut-revision-archive.json',
];
const openingsPath = new URL('src/domain/campaignOpenings.ts', root);
const level47 = { openingSeed: 0x47f3a90d, pilotSeed: 0x47b0ad31, limit: 48, trials: 10, minimumPilotWins: 6, stopAtWins: 8, extraGoalWeight: 2 };
const config = { seed: 0xf043ae35, candidates: 320, lateCandidates: 640, rollouts: 16, branchWidth: 3, level47 };
const mode = process.argv[2] ?? '--verify';
const selected = process.argv[3] === undefined ? undefined : Number(process.argv[3].replace(/^--level=/, ''));
const fixedMode = mode === '--verify-fixed' || mode === '--update-goals';
if ((!fixedMode && !['--verify', '--write'].includes(mode)) ||
    (selected !== undefined && (!Number.isInteger(selected) || selected < (fixedMode ? 1 : 16) || selected > 50))) {
  throw new Error('Use --verify, --write, --verify-fixed or --update-goals, optionally followed by --level=N');
}
const original = readFileSync(fixturePath, 'utf8');
const existingProofs = JSON.parse(original);
const archivedProofs = new Map(JSON.parse(readFileSync(archivePath, 'utf8'))
  .map(({ snapshots, ...proof }) => [proof.level, proof]));
const archivedContinuations = new Map(continuationArchives.flatMap(path => JSON.parse(readFileSync(new URL(path, root), 'utf8')))
  .map(({ snapshots, sourceRevision, continuation, ...proof }) => [proof.level, { proof, sourceRevision, continuation }]));
const scratch = new URL('scratch/campaign-progression-generation/', root);
const searchPath = new URL('search.json', scratch);
mkdirSync(scratch, { recursive: true });

const row = index => Math.floor(index / 6);
const column = index => index % 6;
const boundary = index => [row(index), column(index)].some(lane => lane === 0 || lane === 5);
const pick = (items, random) => items[Math.floor(random() * items.length)];
const remaining = (state, kind) => state.goals.some(goal => goal.kind === kind && goal.collected < goal.target);
const sameShift = (a, b) => a.axis === b.axis && a.index === b.index && a.offset === b.offset;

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
  const [colorA, colorB] = ice.colors;
  const first = cells.flatMap((color, index) => color === colorA ? [index] : []);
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

function firstMatches(domain, state) {
  return oneCellShifts.flatMap(shift => {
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

function candidate(domain, level, tuning, random, extraGoalWeight = 0) {
  const revision = domain.REVISED_CAMPAIGN_REVISION;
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

function rollout(domain, start, random) {
  let state = start.result.state;
  const moves = [start.shift];
  while (state.outcome.status === 'playing') {
    const candidates = firstMatches(domain, state);
    if (!candidates.length) return;
    const urgency = remaining(state, 'stars');
    const ranked = candidates.map(({ shift, pieces }) => ({
      shift, weight: pieces.reduce((weight, piece) => weight + .13 +
        (piece.locked ? 1.7 : 0) + (piece.starred && urgency ? 4.7 : 0) +
        (state.goals.some(goal => goal.color === piece.color && goal.collected < goal.target) ? .65 : 0), random() * 1.9),
    })).sort((a, b) => b.weight - a.weight).slice(0, config.branchWidth);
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
  const archived = archivedContinuations.get(level);
  return archived ? continuedProof(domain, opening, archived) : proofForOpening(domain, opening, input.moves);
}

function verifyArchive(domain, proof, revision) {
  const { level } = proof;
  const replayed = proofForOpening(domain, domain.createCampaignAttempt(level, revision), proof.moves);
  if (!isDeepStrictEqual(replayed, proof)) throw new Error('Archived proof drifted for Level ' + level + ' revision ' + revision);
}

function regenerateAuthored(domain) {
  const authored = selected ? { ...domain.CAMPAIGN_OPENINGS } : {};
  const proofs = selected ? existingProofs.slice(15) : Array(35);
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
    proofs[level - 16] = archived || continued ? currentProof(domain, level, archived ?? generatedProof) : generatedProof;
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
  const updates = new Map();
  for (const proof of existingProofs) {
    const { level } = proof;
    if (selected !== undefined && level !== selected) continue;
    const archived = archivedProofs.get(level);
    const continued = archivedContinuations.get(level);
    if (archived) verifyArchive(domain, archived, domain.REVISED_CAMPAIGN_REVISION);
    if (continued) verifyArchive(domain, continued.proof, continued.sourceRevision);
    const current = currentProof(domain, level, archived ?? proof);
    if (mode === '--update-goals' && (archived || continued)) {
      if (!isDeepStrictEqual(current, proof)) updates.set(level, current);
      console.log('Level %d · %d → %d moves', level, (continued?.proof ?? archived).moves.length, current.moves.length);
    } else if (!isDeepStrictEqual(current, proof)) {
      throw new Error('Proof differs from the fixed current board for Level ' + level);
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
if (fixedMode) {
  const updates = await withCampaignDomain(verifyFixedOpenings);
  if (updates.size) {
    const updated = original.replace(/(^  \{\r?\n    "level": (\d+),[\s\S]*?^  \})(?=,?\r?$)/gm,
      (entry, _, level) => updates.has(Number(level)) ? formatReplays([updates.get(Number(level))]) : entry);
    if (!isDeepStrictEqual(JSON.parse(updated), existingProofs.map(proof => updates.get(proof.level) ?? proof))) {
      throw new Error('Unable to replace just the changed replay entries');
    }
    writeFileSync(fixturePath, updated);
  }
  console.log('Verified fixed openings for ' + (selected === undefined ? 'all 50 levels' : 'Level ' + selected));
} else {
  const output = await withCampaignDomain(regenerateAuthored);
  const generated = "import type { CampaignOpening } from './campaignDifficulty';\nimport type { RevisedCampaignLevel } from './campaignTuning';\n\n" +
    '// Generated by node scripts/campaign-generate.mjs --write.\n' +
    'export const CAMPAIGN_OPENINGS: Readonly<Record<RevisedCampaignLevel, CampaignOpening>> = {\n' + formatOpenings(output.authored) + '\n};\n';
  if (mode === '--write') {
    writeFileSync(openingsPath, generated);
    writeFileSync(fixturePath, legacyPrefix + formatReplays(output.proofs) + '\n]\n');
  } else if (readFileSync(openingsPath, 'utf8').replaceAll('\r\n', '\n') !== generated ||
      !isDeepStrictEqual(existingProofs.slice(15), output.proofs)) {
    throw new Error('Generated data differs from the checked-in campaign');
  }
  writeFileSync(searchPath, JSON.stringify({ config, levels: output.search }, null, 2) + '\n');
}
