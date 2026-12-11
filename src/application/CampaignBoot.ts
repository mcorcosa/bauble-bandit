import { PUBLIC_TITLE } from '../branding';
import type { CampaignAttempt, ResolutionEvent, Shift } from '../domain';
import { CAMPAIGN_BOOSTERS, type BoosterKind } from '../domain/boosters';
import type { CampaignStore } from '../platform/CampaignSave';
import { WARDROBE_UNLOCK_LEVEL, type CampaignProgress } from './CampaignProgress';
import { CampaignPlayback } from './CampaignPlayback';
import type { CampaignAchievementEntry } from './CampaignAchievements';
import { CampaignSession, type CampaignAction, type CampaignSaveObserver } from './CampaignSession';

export interface CampaignBoardControls {
  readonly busy: boolean;
  readonly error?: string;
  readonly notice?: string;
  readonly unlocked: boolean;
  readonly coinBalance: number;
  readonly stock: CampaignProgress['stock'];
  readonly shop?: BoosterKind;
  readonly clearReward?: { readonly coins: number; readonly fresh: boolean };
}

export interface CampaignBoardView {
  readonly playback: CampaignPlayback;
  readonly arrivingPlacement?: { readonly id: string; readonly kind: BoosterKind };
  readonly bowTieEquipped: boolean;
  selectBooster(kind: BoosterKind): void;
  cancelBooster(): void;
  confirmPurchase(kind: BoosterKind): void;
  controls(): CampaignBoardControls;
  pause(): void;
  retryAttempt(): void;
  retrySave(): void;
  advance(): void;
  wardrobe(): void;
}

export interface CampaignShell {
  loading(message: string): void;
  error(message: string, retry: () => void): void;
  campaignBoard(view: CampaignBoardView): void;
  campaignPause(resume: () => void, retry: () => void, menu?: () => void): void;
  campaignMenu(progress: CampaignProgress, resume: () => void, wardrobe: () => void): void;
  campaignWardrobe(session: CampaignSession, back: () => void, onSaveState?: (pending: boolean) => void): void;
  campaignEnd(back: () => void): void;
  campaignAchievements?(view: CampaignAchievementView): void;
}

export type CampaignAchievementView =
  | { kind: 'button'; open: () => void }
  | { kind: 'book'; entries: readonly CampaignAchievementEntry[]; close: () => void }
  | { kind: 'reward'; entry: CampaignAchievementEntry; remaining: number; saving: boolean; fresh?: boolean; error?: string; ok: () => void };

interface Command {
  readonly action: () => Promise<CampaignAction>;
  readonly shift?: Shift;
  readonly placement?: BoosterKind;
}

type CampaignScreen = 'startup' | 'board' | 'pause' | 'menu' | 'wardrobe' | 'end';

const BOOSTER_NOTICES: Readonly<Record<BoosterKind, string>> = {
  bomb: 'Match the Bomb to blast nearby baubles.',
  crossburst: 'Match the Crossburst to clear its row and column.',
  'color-sweep': 'Match the Sweep to clear every bauble of its color.',
};

/** Standalone routes backed by the same committed session used by the Wardrobe. */
export class CampaignBoot {
  private session?: CampaignSession;
  private playback?: CampaignPlayback;
  private progress?: CampaignProgress;
  private clearReward?: CampaignBoardControls['clearReward'];
  private screen: CampaignScreen = 'startup';
  private active = true;
  private busy = false;
  private pending?: { readonly command: Command; readonly error: string };
  private notice?: string;
  private shop?: BoosterKind;
  private achievementView?: CampaignAchievementView;
  private wardrobeSavePending = false;
  private readonly seenBoosters = new Set<BoosterKind>();
  private readonly freshAchievementIds = new Set<string>();

  constructor(
    private readonly store: CampaignStore,
    private readonly shell: CampaignShell,
    private readonly reducedMotion = false,
    private readonly observeSavedAttempt?: CampaignSaveObserver,
  ) {}

  async run(): Promise<void> {
    if (this.busy || this.session) return;
    this.busy = true;
    this.shell.loading('Preparing ' + PUBLIC_TITLE + '…');
    try {
      this.session = await CampaignSession.open(this.store, this.observeSavedAttempt);
    } catch (error) {
      this.shell.error(error instanceof Error ? error.message : 'Campaign storage is unavailable.', () => { void this.run(); });
      return;
    } finally {
      this.busy = false;
    }
    if (this.session.snapshot.progress.unlocks.mainMenu) this.showMenu();
    else await this.showResume();
  }

  background(inactive: boolean): void {
    this.active = !inactive;
    if (inactive) {
      this.playback?.cancel();
      if (!this.achievementView || this.achievementView.kind === 'button') this.shop = undefined;
    } else this.checkAchievements();
  }

  private async showResume(arrivingPlacement?: CampaignBoardView['arrivingPlacement']): Promise<void> {
    this.shop = undefined;
    const session = this.session!;
    const { resume, progress } = session.snapshot;
    this.progress = progress;
    const receipt = resume.kind === 'attempt' ? resume.attempt.clearReceipt : undefined;
    this.clearReward = receipt && { coins: receipt.coins, fresh: false };
    if (resume.kind === 'level') {
      this.screen = 'startup';
      await this.execute({ action: () => session.start() });
    } else if (resume.kind === 'complete') {
      this.playback = undefined;
      this.screen = 'end';
      this.shell.campaignEnd(() => { if (this.canAct('end')) this.showMenu(); });
      this.mountAchievements();
    } else {
      const playback: CampaignPlayback = new CampaignPlayback(
        resume.attempt.state,
        () => this.playback === playback && !this.shop && this.canAct('board'),
        shift => { void this.execute({ action: () => session.shift(shift), shift }); },
        this.reducedMotion,
        () => { if (this.playback === playback) this.checkAchievements(); },
      );
      this.playback = playback;
      this.showBoard(arrivingPlacement);
    }
  }

  private showBoard(arrivingPlacement?: CampaignBoardView['arrivingPlacement']): void {
    const playback = this.playback!;
    const session = this.session!;
    this.screen = 'board';
    const canAct = () => this.playback === playback && this.canAct('board');
    this.shell.campaignBoard({
      playback,
      arrivingPlacement,
      bowTieEquipped: this.progress!.wardrobe.bowTieEquipped,
      controls: () => ({
        busy: this.busy || playback.replaying,
        error: this.pending?.error,
        notice: this.notice,
        unlocked: !playback.replaying && this.progress!.unlocks.mainMenu,
        coinBalance: this.progress!.coinBalance,
        stock: this.progress!.stock, shop: this.shop,
        clearReward: playback.state.outcome.status === 'won' ? this.clearReward : undefined,
      }),
      selectBooster: kind => {
        if (!canAct() || this.shop || playback.state.outcome.status !== 'playing') return;
        playback.cancel();
        this.notice = undefined;
        if (this.progress!.stock[kind] && playback.state.level >= CAMPAIGN_BOOSTERS[kind].level) {
          void this.execute({ action: () => session.useStoredBooster(kind), placement: kind });
        } else {
          this.shop = kind;
        }
      },
      cancelBooster: () => {
        if (!canAct()) return;
        playback.cancel();
        this.shop = undefined;
        this.notice = undefined;
      },
      confirmPurchase: kind => {
        if (!canAct() || this.shop !== kind || playback.state.outcome.status !== 'playing' ||
            playback.state.level < CAMPAIGN_BOOSTERS[kind].level || this.progress!.coinBalance < CAMPAIGN_BOOSTERS[kind].cost) return;
        this.shop = undefined;
        void this.execute({ action: () => session.buyBooster(kind), placement: kind });
      },
      pause: () => {
        if (!canAct() || this.shop || playback.state.outcome.status !== 'playing') return;
        playback.cancel();
        this.screen = 'pause';
        this.shell.campaignPause(
          () => { if (this.canAct('pause')) this.showBoard(); },
          () => {
            if (!this.canAct('pause')) return;
            this.showBoard();
            void this.execute({ action: () => session.retryAttempt() });
          },
          this.progress!.unlocks.mainMenu ? () => { if (this.canAct('pause')) this.showMenu(); } : undefined,
        );
        this.mountAchievements();
      },
      retryAttempt: () => {
        const { outcome, level } = playback.state;
        if (canAct() && (outcome.status === 'retry' || (outcome.status === 'won' && level < WARDROBE_UNLOCK_LEVEL))) {
          void this.execute({ action: () => session.retryAttempt() });
        }
      },
      retrySave: () => { if (this.playback === playback) void this.retrySave(); },
      advance: () => {
        if (canAct() && playback.state.outcome.status === 'won') {
          void this.execute({ action: () => session.advance() });
        }
      },
      wardrobe: () => {
        if (canAct() && playback.state.outcome.status === 'won') this.showWardrobe('board');
      },
    });
    this.mountAchievements();
  }

  private showMenu(): void {
    const session = this.session!;
    const { progress } = session.snapshot;
    if (!progress.unlocks.mainMenu) return;
    this.screen = 'menu';
    this.playback = undefined;
    this.shell.campaignMenu(progress, () => {
      if (!this.canAct('menu')) return;
      const { resume } = session.snapshot;
      if (resume.kind === 'attempt' && resume.attempt.state.outcome.status === 'won' && !resume.attempt.clearReceipt) {
        void this.execute({ action: () => session.advance() });
      } else {
        void this.showResume();
      }
    }, () => { if (this.canAct('menu')) this.showWardrobe('menu'); });
    this.mountAchievements();
  }

  private showWardrobe(returnTo: 'board' | 'menu'): void {
    const session = this.session!;
    if (!session.snapshot.progress.unlocks.catWardrobe) return;
    this.screen = 'wardrobe';
    this.wardrobeSavePending = false;
    this.shell.campaignWardrobe(session, () => {
      if (!this.canAct('wardrobe')) return;
      const resume = session.snapshot.resume;
      if (returnTo === 'board' && resume.kind === 'attempt' && resume.attempt.state.outcome.status === 'won') {
        void this.showResume();
      } else {
        this.showMenu();
      }
    }, pending => {
      this.wardrobeSavePending = pending;
      if (!pending) this.checkAchievements();
    });
    this.mountAchievements();
  }

  private canAct(screen: CampaignScreen): boolean {
    return this.active && this.screen === screen && !this.busy && !this.pending && !this.playback?.replaying
      && !(screen === 'wardrobe' && this.wardrobeSavePending)
      && (!this.achievementView || this.achievementView.kind === 'button');
  }

  private presentAchievements(view: CampaignAchievementView): void {
    this.achievementView = view;
    this.shell.campaignAchievements?.(view);
  }

  private mountAchievements(): void {
    if (!this.shell.campaignAchievements) return;
    const button: CampaignAchievementView = { kind: 'button', open: () => {
      if (this.achievementView !== button || !this.canAct(this.screen)) return;
      this.playback?.cancel();
      const book: CampaignAchievementView = { kind: 'book', entries: this.session!.achievementBook, close: () => {
        if (this.active && this.achievementView === book) this.mountAchievements();
      } };
      this.presentAchievements(book);
    } };
    this.presentAchievements(button);
    this.checkAchievements();
  }

  private checkAchievements(): void {
    const session = this.session;
    if (!session || this.achievementView?.kind !== 'button' || !this.canAct(this.screen)) return;
    const pending = session.pendingAchievementIds;
    if (!pending.length) return;
    const entry = session.achievementBook.find(item => item.id === pending[0]);
    if (entry) {
      this.playback?.cancel();
      this.showAchievementReward(entry, pending.length);
    }
  }

  private showAchievementReward(entry: CampaignAchievementEntry, remaining: number, error?: string): void {
    const reward: Extract<CampaignAchievementView, { kind: 'reward' }> = { kind: 'reward', entry, remaining, error,
      fresh: this.freshAchievementIds.delete(entry.id), saving: false, ok: () => {
      if (this.active && this.achievementView === reward) void this.dismissAchievement(reward);
    } };
    this.presentAchievements(reward);
  }

  private async dismissAchievement(reward: Extract<CampaignAchievementView, { kind: 'reward' }>): Promise<void> {
    const session = this.session!;
    const before = session.snapshot;
    this.presentAchievements({ ...reward, saving: true, fresh: false, error: undefined });
    let result: CampaignAction;
    try {
      result = reward.error ? await session.retryPendingSave() : await session.acknowledgeAchievement(reward.entry.id);
      if (reward.error && result.status === 'not-applicable') result = await session.acknowledgeAchievement(reward.entry.id);
    } catch (error) {
      this.showAchievementReward(reward.entry, reward.remaining, error instanceof Error ? error.message : 'Could not save dismissal.');
      return;
    }
    if (result.status === 'stale' || result.status === 'superseded') {
      // Dismissing from another tab changes only the ledger. Keep the mounted route in that case.
      if (JSON.stringify(before.resume) === JSON.stringify(result.snapshot.resume)
        && JSON.stringify(before.progress) === JSON.stringify(result.snapshot.progress)) {
        this.mountAchievements();
        return;
      }
      this.achievementView = undefined;
      if (this.screen === 'menu') this.showMenu();
      else await this.showResume();
    } else if (session.pendingAchievementIds.includes(reward.entry.id)) {
      this.showAchievementReward(reward.entry, reward.remaining,
        result.status === 'save-failed' ? result.error.message : 'Dismissal could not be saved.');
    } else this.mountAchievements();
  }

  private async retrySave(): Promise<void> {
    if (!this.pending || this.busy || !this.active) return;
    const { command } = this.pending;
    await this.execute(command, true);
  }

  private async execute(command: Command, retry = false): Promise<void> {
    if (this.busy || this.playback?.replaying || (this.pending && !retry)) return;
    this.busy = true;
    this.notice = undefined;
    if (this.screen !== 'board') this.shell.loading('Saving campaign…');
    const session = this.session!;
    const unreadBefore = new Set(session.pendingAchievementIds);
    let result: CampaignAction;
    try {
      if (retry) {
        result = await session.retryPendingSave();
        // An operation can fail before the session creates a pending write.
        if (result.status === 'not-applicable') result = await command.action();
      } else {
        result = await command.action();
      }
    } finally {
      this.busy = false;
    }

    if (result.status === 'save-failed' || result.status === 'save-pending') {
      this.playback?.discardReleasedSwipe();
      const error = result.status === 'save-failed' ? result.error.message : 'A campaign save is pending.';
      this.pending = { command, error };
      if (this.screen !== 'board') this.shell.error(error, () => { void this.retrySave(); });
      return;
    }
    this.pending = undefined;
    if (result.status === 'saved') {
      for (const id of session.pendingAchievementIds) if (!unreadBefore.has(id)) this.freshAchievementIds.add(id);
    }
    if (result.status === 'rejected' && command.shift) {
      this.notice = result.move.reason === 'locked' ? 'Frozen line. No move spent.' : 'No match. No move spent.';
      this.playback?.reject(command.shift, result.move.reason);
    } else if (result.status === 'no-eligible-bauble') {
      this.notice = 'No eligible baubles for a booster.';
    } else if (result.status === 'saved' && result.move) {
      this.progress = result.snapshot.progress;
      const { resume } = result.snapshot;
      const receipt = resume.kind === 'attempt' ? resume.attempt.clearReceipt : undefined;
      this.clearReward = receipt && { coins: receipt.coins, fresh: true };
      this.notice = this.firstBoosterNotice(result.move.state, result.move.events);
      this.playback?.replay(result.move, command.shift);
    } else if (result.status === 'saved' && command.placement) {
      this.notice = CAMPAIGN_BOOSTERS[command.placement].name + ' placed. Match it to activate.';
      const { resume } = result.snapshot;
      const placed = resume.kind === 'attempt' ? resume.attempt.placements?.at(-1) : undefined;
      await this.showResume(placed);
    } else {
      this.playback?.discardReleasedSwipe();
      if (result.status === 'saved' || result.status === 'stale' || result.status === 'superseded') {
        if (result.status !== 'saved') this.notice = 'Campaign updated from another tab.';
        await this.showResume();
      }
    }
  }

  private firstBoosterNotice(state: CampaignAttempt, events: readonly ResolutionEvent[]): string | undefined {
    for (const event of events) {
      if (event.type !== 'clear') continue;
      for (const { id, booster } of event.added) {
        if (!booster || this.seenBoosters.has(booster)) continue;
        if (state.level <= 10) this.seenBoosters.add(booster);
        else if (state.outcome.status === 'playing' && state.board.pieces[id]) {
          this.seenBoosters.add(booster);
          return BOOSTER_NOTICES[booster];
        }
      }
    }
  }
}
