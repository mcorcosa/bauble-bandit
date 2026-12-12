import type { CampaignAttempt, ResolutionEvent } from '../domain';
import type { CampaignPlayback } from '../application/CampaignPlayback';
import type { GameSound } from './GameSound';
import type { PlaybackObserver } from '../application/PlaySession';
import type { BoosterKind } from '../domain/boosters';
import type { TileProjection } from './playProjection';

export const campaignMusicGain = .56;
export const campaignGains = {
  glass: .65, blocked: .9, ice: .95,
  'landing-bell': .68, 'landing-key': .81, 'landing-lantern': .82,
  bell: .79, key: 1, lantern: .91, objective: .86, win: .40, retry: .90,
  'idle-chirp': .65, 'idle-meow': .8, 'idle-purr': .8,
} as const;
export type CampaignCue = keyof typeof campaignGains;
export const campaignAudioIds = Object.keys(campaignGains);
const activationCue = {
  bomb: 'bell', crossburst: 'key', 'color-sweep': 'lantern',
} as const satisfies Record<BoosterKind, CampaignCue>;

/** Compare the counts the player actually sees, including delayed collection flights. */
function completedObjective(previous: CampaignAttempt['goals'], next: CampaignAttempt['goals']): boolean {
  return previous !== next && next.some(goal => goal.collected < goal.target) &&
    next.some((goal, i) => previous[i].collected < goal.target && goal.collected >= goal.target);
}

/** Mounting or restoring the board establishes the baseline without announcing its contents. */
export class CampaignBoardAudio {
  private goals: CampaignAttempt['goals'];
  private awaitingOutcome: boolean;
  private readonly landed: Set<string>;
  readonly observer: PlaybackObserver;

  constructor(private readonly playback: CampaignPlayback, private readonly sound: GameSound,
    private readonly mounted: () => boolean, onClear: (event: ResolutionEvent) => void, placementId?: string) {
    this.landed = new Set(Object.values(playback.state.board.pieces).filter(p => p.booster && p.id !== placementId).map(p => p.id));
    this.goals = playback.state.goals;
    this.awaitingOutcome = playback.state.outcome.status === 'playing';
    let cracked: ResolutionEvent | undefined;
    this.observer = {
      advance() {},
      clear: (_board, event) => {
        sound.clear(event, () => playback.frame.transition?.event === event, event !== cracked);
        onClear(event);
      },
      strikeHits: (_board, event, hits) => {
        if (event === cracked || !hits.some(hit => hit.piece.locked)) return;
        cracked = event;
        const strike = playback.frame.boosterStrike?.strike;
        sound.campaignCue('ice', () => !!strike && playback.frame.boosterStrike?.strike === strike);
      },
      blocked: (_reaction, current) => sound.blocked(current),
      strikeBeat: (beat, current) => sound.campaignCue(activationCue[beat.blast.kind], current),
    };
  }

  land(id: string, kind: BoosterKind, current: () => boolean): void {
    if (this.landed.has(id)) return;
    this.landed.add(id);
    this.sound.campaignCue(`landing-${activationCue[kind]}`, () => this.mounted() && current());
  }

  /** Plain board stamps and refills can touch down without a foreground arrival animation. */
  visibleLandings(tiles: readonly TileProjection[], spotlight?: { presenting(id: string): boolean }): void {
    for (const tile of tiles) {
      if (!tile.booster || this.landed.has(tile.id) || tile.alpha <= 0 || tile.airborne || spotlight?.presenting(tile.id)) continue;
      this.land(tile.id, tile.booster, () => {
        const { board, transition } = this.playback.frame;
        return (transition?.after ?? board).pieces[tile.id]?.booster === tile.booster;
      });
    }
  }

  display(attempt: CampaignAttempt): void {
    const previous = this.goals;
    this.goals = attempt.goals;
    if (completedObjective(previous, this.goals)) {
      this.sound.campaignCue('objective', () => this.mounted() && this.goals.some(goal => goal.collected < goal.target));
    }
    const { outcome } = this.playback.state;
    if (!this.awaitingOutcome || outcome.status === 'playing' || this.playback.replaying) return;
    this.awaitingOutcome = false;
    if (outcome.status === 'won') this.sound.campaignWin(this.mounted);
    else this.sound.campaignCue('retry', this.mounted);
  }
}
