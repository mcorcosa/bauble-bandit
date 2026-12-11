import { randomSource } from './campaign-local.mjs';

export function campaignDecisionSeed(seed, level, index) {
  return (seed ^ Math.imul(level, 0x9e3779b9) ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0 || 1;
}

export const campaignSimulationPolicies = {
  'uniform-valid': { description: 'Uniform over all currently legal distinct shifts. No objective or refill lookahead.' },
  'visible-goal-greedy': {
    description: 'Rank shifts by immediate visible clears, unmet objectives and thaws. No refill, cascade or future lookahead.',
    weights: { clear: .16, goalColor: 1, star: 4, ice: 1.8, points: 1 / 700, seedNoise: 2 },
  },
};

export function visibleGoalWeight(domain, state, move, random, weights = campaignSimulationPolicies['visible-goal-greedy'].weights) {
  const { clear, goalColor, star, ice, points, seedNoise } = weights;
  const shifted = domain.shiftBoard(state.board, move);
  const removed = domain.findMatches(shifted).map(id => shifted.pieces[id]);
  const pending = state.goals.filter(goal => goal.collected < goal.target);
  return removed.reduce((weight, piece) => weight + clear
    + (piece.locked ? ice : 0)
    + (pending.some(goal => goal.color === piece.color) ? goalColor : 0)
    + (piece.starred && pending.some(goal => goal.kind === 'stars') ? star : 0),
  random() * seedNoise + (pending.some(goal => goal.kind === 'points') ? domain.scoreMatches(shifted).delta * points : 0));
}

export function simulateCampaignAttempt(domain, opening, policy, seed, onShift, onTurn, rankMove = visibleGoalWeight) {
  const random = randomSource(seed);
  let state = opening;
  while (state.outcome.status === 'playing') {
    const choices = domain.legalMoves(state.board);
    if (!choices.length) throw new Error('Simulation found no allowed shift on Level ' + opening.level);
    let move;
    if (policy === 'uniform-valid') {
      move = choices[Math.floor(random() * choices.length)];
    } else {
      let best = -Infinity;
      for (const candidate of choices) {
        const weight = rankMove(domain, state, candidate, random);
        if (weight > best) { best = weight; move = candidate; }
      }
    }
    const turn = domain.attemptCampaignShift(state, move);
    if (!turn.accepted) throw new Error('Simulation selected an illegal shift for Level ' + opening.level);
    onShift?.({ ...move, offset: move.offset > 3 ? move.offset - 6 : move.offset });
    onTurn?.(turn);
    state = turn.state;
  }
  return state;
}
