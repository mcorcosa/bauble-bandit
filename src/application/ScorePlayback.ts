import type { ResolutionEvent } from '../domain';

export function scoreAwards(event: ResolutionEvent): number[] {
  const score = event.score!;
  const weights = score.groups.map(group =>
    (group.base * score.simultaneousMultiplier + group.locksCleared * 250) * score.cascadeMultiplier * score.levelMultiplier);
  const total = weights.reduce((a, b) => a + b, 0);
  const matchPoints = event.scoreDelta - (event.blastBonus ?? 0);
  const exact = weights.map(weight => matchPoints * weight / total);
  const awards = exact.map(Math.floor);
  const order = exact.map((value, i) => ({ i, fraction: value - awards[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  const remainder = matchPoints - awards.reduce((a, b) => a + b, 0);
  for (let i = 0; i < remainder; i++) awards[order[i].i]++;
  return awards;
}
export const SCORE_GROUP_SPACING_MS = 100;
export const SCORE_WAVE_MS = 550;
export const SCORE_PUNCH_MS = 220;
interface AwardRound { awards: readonly number[]; index: number; start: number; spacing: number; target?: number }
/** Replay-owned displayed score. Dense waves finish before the next650ms clear cadence. */
export class ScorePlayback {
  displayed: number;
  revision = 0;
  pulse = 0;
  lastAward = 0;
  pendingGroups = 0;
  private clock = 0;
  private readonly rounds: AwardRound[] = [];
  private lastEvent?: ResolutionEvent;
  constructor(initial: number,
    private readonly reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) { this.displayed = initial; }
  clear(event: ResolutionEvent): void {
    if (event === this.lastEvent) return;
    this.lastEvent = event;
    const awards = scoreAwards(event);
    if (!awards.length && event.blastBonus) awards.push(event.blastBonus);
    const spacing = Math.min(SCORE_GROUP_SPACING_MS, SCORE_WAVE_MS / Math.max(1, awards.length - 1));
    const previous = this.rounds.at(-1);
    const start = previous ? Math.max(this.clock, previous.start + (previous.awards.length - 1) * previous.spacing + spacing) : this.clock;
    this.rounds.push({ awards, index: 0, start, spacing, target: event.scoreTotal });
    this.pendingGroups += awards.length;
    this.advance(0);
  }
  advance(milliseconds: number): void {
    const target = this.clock + milliseconds;
    while (this.rounds.length) {
      const round = this.rounds[0], due = round.start + round.index * round.spacing;
      if (due > target + 1e-7) break;
      this.pulse = Math.max(0, this.pulse - Math.max(0, due - this.clock));
      this.clock = Math.max(this.clock, due);
      this.lastAward = round.awards[round.index++];
      this.displayed += this.lastAward; this.pendingGroups--; this.revision++;
      this.pulse = this.reduced ? 0 : SCORE_PUNCH_MS;
      if (round.index === round.awards.length) {
        // Absolute checkpoints are never exposed until every group in that round has landed.
        if (round.target !== undefined) this.displayed = round.target;
        this.rounds.shift();
      }
    }
    this.pulse = Math.max(0, this.pulse - Math.max(0, target - this.clock));
    this.clock = target;
  }
}
