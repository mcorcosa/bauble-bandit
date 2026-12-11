import { DEFAULT_COLORS, type CampaignAttempt, type ResolutionEvent } from '../domain';
import type { CampaignPlayback } from '../application/CampaignPlayback';
import type { GameSound } from './GameSound';
import type { PlaybackObserver } from '../application/PlaySession';
import type { BoosterKind } from '../domain/boosters';

// Relative voice gains before the shared master. The ambience has a dedicated loop voice.
export const campaignGains = {
  ambience: .16, glass: .34, blocked: .82, ice: .95, landing: .8,
  bell: 1, key: 1, lantern: 1, objective: .86, mrrp: .64, retry: .85,
} as const;
export type CampaignCue = Exclude<keyof typeof campaignGains, 'ambience'>;
export const campaignAudioIds = [...DEFAULT_COLORS, 'star-collect', ...Object.keys(campaignGains)];
const activationCue: Record<BoosterKind, CampaignCue> = {
  bomb: 'bell', crossburst: 'key', 'color-sweep': 'lantern',
};

/** Compare the counts the player actually sees, including delayed collection flights. */
function completedObjective(previous: CampaignAttempt['goals'], next: CampaignAttempt['goals']): boolean {
  return previous !== next && next.some(goal => goal.collected < goal.target) &&
    next.some((goal, i) => previous[i].collected < goal.target && goal.collected >= goal.target);
}

/** Mounting or restoring the board establishes the baseline without announcing its contents. */
export class CampaignBoardAudio {
  private goals: CampaignAttempt['goals'];
  private awaitingOutcome: boolean;
  readonly observer: PlaybackObserver;

  constructor(private readonly playback: CampaignPlayback, private readonly sound: GameSound,
    private readonly mounted: () => boolean, onClear: (event: ResolutionEvent) => void) {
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
