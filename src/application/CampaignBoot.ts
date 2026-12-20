import { PUBLIC_TITLE } from '../branding';
import type { Shift } from '../domain';
import { CAMPAIGN_BOOSTERS, type BoosterKind } from '../domain/boosters';
import type { CampaignStore } from '../platform/CampaignSave';
import { WARDROBE_UNLOCK_LEVEL, type CampaignAchievementBookEntry, type CampaignProgress } from './CampaignProgress';
import { CampaignPlayback } from './CampaignPlayback';
import { campaignLessonInstruction, completedCampaignLesson, completesCampaignLesson } from './CampaignLessonProgress';
import { CampaignSession, type CampaignAction, type CampaignSaveObserver } from './CampaignSession';
import type { WardrobeLoadout } from './CampaignWardrobeCatalog';
import { CAT_WARDROBE_ENABLED } from './campaignFeatures';
import type { OpeningRetryGift } from './CampaignRetryGift';

export interface CampaignBoardControls {
  readonly busy: boolean;
  readonly error?: string;
  readonly notice?: string | { readonly shortfall: number; readonly item: string };
  readonly unlocked: boolean;
  readonly wardrobeAvailable?: boolean;
  readonly wardrobeNew?: boolean;
  readonly coinBalance: number;
  readonly stock: CampaignProgress['stock'];
  readonly boosterArriving?: boolean;
  readonly clearReward?: { readonly coins: number; readonly fresh: boolean };
}

export interface CampaignBoardView {
  readonly playback: CampaignPlayback;
  readonly lessonComplete?: () => boolean;
  readonly revealObjectives?: boolean;
  readonly arrivingPlacement?: { readonly id: string; readonly kind: BoosterKind };
  readonly freshRetryGift?: OpeningRetryGift;
  readonly bowTieEquipped: boolean;
  readonly equipped?: WardrobeLoadout;
  selectBooster(kind: BoosterKind): void;
  finishBoosterArrival?(): void;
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
  campaignPause(resume: () => void, retry: () => void, menu?: () => void,
    wardrobe?: { open: () => void; hasNew: boolean }): void;
  campaignMenu(progress: CampaignProgress, resume: () => void, wardrobe?: () => void): void;
  campaignWardrobe(session: CampaignSession, back: () => void, onSaveState?: (pending: boolean) => void): void;
  campaignEnd(back: () => void): void;
  campaignAchievements?(view: CampaignAchievementView): void;
}

export type CampaignAchievementView =
  | { kind: 'button'; count: number; open: () => void;
      toast?: { entry: CampaignAchievementBookEntry; clock: { elapsed: number }; sound: boolean; finished: () => void } }
  | { kind: 'book'; entries: readonly CampaignAchievementBookEntry[]; balance: number;
      saving?: string; failed?: string; collectedId?: string; claim: (id: string) => void; close: () => void };

interface Command {
  readonly action: () => Promise<CampaignAction>;
  readonly shift?: Shift;
  readonly placement?: BoosterKind;
  readonly startsAttempt?: boolean;
  readonly retryAttempt?: boolean;
}

type CampaignScreen = 'startup' | 'board' | 'pause' | 'menu' | 'wardrobe' | 'end';
type WardrobeReturn = 'menu' | 'board' | 'pause';

/** Standalone routes backed by the same committed session used by the Wardrobe. */
export class CampaignBoot {
  private session?: CampaignSession;
  private playback?: CampaignPlayback;
  private lessonComplete = false;
  private progress?: CampaignProgress;
  private clearReward?: CampaignBoardControls['clearReward'];
  private screen: CampaignScreen = 'startup';
  private active = true;
  private busy = false;
  private pending?: { readonly command: Command; readonly error: string };
  private notice?: string;
  private boardGeneration = 0;
  private boardFeedback?: { message: NonNullable<CampaignBoardControls['notice']>; until: number };
  private achievementView?: CampaignAchievementView;
  private wardrobeSavePending = false;
  private wardrobeReturnTo: WardrobeReturn = 'menu';
  private badgeCount = 0;
  private toastClock?: { id: string; elapsed: number };
  private readonly freshAchievementIds = new Set<string>();

  constructor(
    private readonly store: CampaignStore,
    private readonly shell: CampaignShell,
    private readonly reducedMotion = false,
    private readonly observeSavedAttempt?: CampaignSaveObserver,
    private readonly onPlaying?: (playing: boolean) => void,
  ) {}

  async run(): Promise<void> {
    if (this.busy || this.session) return;
    this.busy = true;
    this.shell.loading('Preparing ' + PUBLIC_TITLE + '…');
    try {
      this.session = await CampaignSession.open(this.store, this.observeSavedAttempt);
      this.badgeCount = this.session.pendingAchievementIds.length;
    } catch (error) {
      this.shell.error(error instanceof Error ? error.message : 'Campaign storage is unavailable.', () => { void this.run(); });
      return;
    } finally {
      this.busy = false;
    }
    await this.showResume();
  }

  background(inactive: boolean): void {
    this.active = !inactive;
    if (inactive) {
      this.playback?.cancel();
    } else this.checkAchievements();
  }

  private async showResume(cues: Pick<CampaignBoardView, 'revealObjectives' | 'arrivingPlacement' | 'freshRetryGift'> = {},
    paused = false): Promise<void> {
    this.boardFeedback = undefined;
    const session = this.session!;
    const { resume, progress } = session.snapshot;
    this.progress = progress;
    const receipt = resume.kind === 'attempt' ? resume.attempt.clearReceipt : undefined;
    this.clearReward = receipt && { coins: receipt.coins, fresh: false };
    if (resume.kind === 'attempt' && resume.attempt.state.outcome.status === 'won' && !receipt) {
      // Older wins already credited their clear. Reuse Continue's transition
      // instead of reopening a result without a modern reward receipt.
      this.screen = 'startup';
      await this.execute({ action: () => session.advance(), startsAttempt: true });
    } else if (resume.kind === 'level') {
      this.screen = 'startup';
      await this.execute({ action: () => session.start(), startsAttempt: true });
    } else if (resume.kind === 'complete') {
      this.playback = undefined;
      this.screen = 'end';
      this.onPlaying?.(false);
      this.shell.campaignEnd(() => { if (this.canAct('end')) this.showMenu(); });
      this.mountAchievements();
    } else {
      const playback: CampaignPlayback = new CampaignPlayback(
        resume.attempt.state,
        () => this.playback === playback && this.canAct('board'),
        shift => { void this.execute({ action: () => session.shift(shift), shift }); },
        this.reducedMotion,
        () => { if (this.playback === playback) { this.reportPlaying(); this.checkAchievements(); } },
        cues.arrivingPlacement ? this.playback?.hintElapsed : undefined,
      );
      this.playback = playback;
      this.lessonComplete = completedCampaignLesson(resume.attempt);
      if (this.notice && !this.lessonComplete && campaignLessonInstruction(playback.state)) {
        // The portrait notice shares the instruction's space. Give it back after the cue.
        this.flashBoardFeedback(this.notice);
        this.notice = undefined;
      }
      if (paused && playback.state.outcome.status === 'playing') this.showPause();
      else this.showBoard(cues);
    }
  }

  private showBoard(cues: Pick<CampaignBoardView, 'revealObjectives' | 'arrivingPlacement' | 'freshRetryGift'> = {}): void {
    const playback = this.playback!;
    const session = this.session!;
    this.screen = 'board';
    const generation = ++this.boardGeneration;
    let boosterArriving = !!cues.arrivingPlacement;
    playback.setHintSuspended('booster-arrival', boosterArriving);
    const canAct = () => generation === this.boardGeneration && this.playback === playback && this.canAct('board');
    this.shell.campaignBoard({
      playback,
      lessonComplete: () => this.lessonComplete,
      ...cues,
      bowTieEquipped: CAT_WARDROBE_ENABLED && this.progress!.wardrobe.bowTieEquipped,
      equipped: CAT_WARDROBE_ENABLED ? this.progress!.wardrobe.equipped : undefined,
      controls: () => ({
        busy: this.busy || playback.replaying,
        error: this.pending?.error,
        notice: this.boardFeedback && Date.now() < this.boardFeedback.until ? this.boardFeedback.message : this.notice,
        unlocked: !playback.replaying && this.progress!.unlocks.mainMenu,
        wardrobeAvailable: CAT_WARDROBE_ENABLED && !playback.replaying && this.progress!.unlocks.catWardrobe,
        wardrobeNew: CAT_WARDROBE_ENABLED && this.progress!.wardrobe.unseen.length > 0,
        coinBalance: this.progress!.coinBalance,
        stock: this.progress!.stock, boosterArriving,
        clearReward: playback.state.outcome.status === 'won' ? this.clearReward : undefined,
      }),
      selectBooster: kind => {
        if (!canAct() || boosterArriving || playback.state.outcome.status !== 'playing') return;
        if (playback.state.level < CAMPAIGN_BOOSTERS[kind].level) return;
        playback.cancel();
        const stocked = this.progress!.stock[kind] > 0;
        void this.execute({ action: () => stocked ? session.useStoredBooster(kind) : session.buyBooster(kind), placement: kind });
      },
      finishBoosterArrival: () => {
        boosterArriving = false;
        playback.setHintSuspended('booster-arrival', false);
      },
      pause: () => {
        if (!canAct() || playback.state.outcome.status !== 'playing') return;
        playback.cancel();
        this.showPause();
      },
      retryAttempt: () => {
        const { outcome, level } = playback.state;
        if (canAct() && (outcome.status === 'retry' || (outcome.status === 'won' && level < WARDROBE_UNLOCK_LEVEL))) {
          void this.execute({ action: () => session.retryAttempt(), startsAttempt: true, retryAttempt: true });
        }
      },
      retrySave: () => { if (this.playback === playback) void this.retrySave(); },
      advance: () => {
        if (canAct() && playback.state.outcome.status === 'won') {
          void this.execute({ action: () => session.advance(), startsAttempt: true });
        }
      },
      wardrobe: () => {
        if (!CAT_WARDROBE_ENABLED || !canAct() || playback.state.outcome.status === 'retry') return;
        if (!session.snapshot.progress.unlocks.catWardrobe) return;
        playback.cancel();
        this.showWardrobe('board');
      },
    });
    this.mountAchievements();
    this.reportPlaying();
  }

  private showMenu(): void {
    const session = this.session!;
    const { progress } = session.snapshot;
    if (!progress.unlocks.mainMenu) return;
    this.screen = 'menu';
    this.onPlaying?.(false);
    this.playback = undefined;
    this.shell.campaignMenu(progress, () => {
      if (!this.canAct('menu')) return;
      void this.showResume();
    }, CAT_WARDROBE_ENABLED && progress.unlocks.catWardrobe
      ? () => { if (this.canAct('menu')) this.showWardrobe('menu'); } : undefined);
    this.mountAchievements();
  }

  private showPause(): void {
    const progress = this.progress!;
    this.screen = 'pause';
    this.onPlaying?.(false);
    this.shell.campaignPause(
      () => { if (this.canAct('pause')) this.showBoard(); },
      () => {
        if (!this.canAct('pause')) return;
        this.showBoard();
        void this.execute({ action: () => this.session!.retryAttempt(), startsAttempt: true, retryAttempt: true });
      },
      progress.unlocks.mainMenu ? () => { if (this.canAct('pause')) this.showMenu(); } : undefined,
      CAT_WARDROBE_ENABLED && progress.unlocks.catWardrobe ? {
        open: () => { if (this.canAct('pause')) this.showWardrobe('pause'); },
        hasNew: progress.wardrobe.unseen.length > 0,
      } : undefined,
    );
    this.mountAchievements();
  }

  private showWardrobe(returnTo: WardrobeReturn): void {
    const session = this.session!;
    if (!CAT_WARDROBE_ENABLED || !session.snapshot.progress.unlocks.catWardrobe) return;
    this.screen = 'wardrobe';
    this.onPlaying?.(false);
    this.achievementView = undefined;
    this.wardrobeReturnTo = returnTo;
    this.wardrobeSavePending = false;
    this.shell.campaignWardrobe(session, () => {
      if (!this.canAct('wardrobe')) return;
      if (returnTo === 'menu') this.showMenu();
      else void this.showResume({}, returnTo === 'pause');
    }, pending => {
      this.wardrobeSavePending = pending;
    });
  }

  private canAct(screen: CampaignScreen): boolean {
    return this.active && this.screen === screen && !this.busy && !this.pending && !this.playback?.replaying
      && !(screen === 'wardrobe' && this.wardrobeSavePending)
      && (!this.achievementView || this.achievementView.kind === 'button');
  }

  private presentAchievements(view: CampaignAchievementView): void {
    this.achievementView = view;
    this.shell.campaignAchievements?.(view);
    this.reportPlaying();
  }

  private reportPlaying(): void {
    // Focus is owned by the host. A browser interruption never changes this signal.
    this.onPlaying?.(this.screen === 'board' && this.playback?.state.outcome.status === 'playing'
      && !this.pending && this.achievementView?.kind !== 'book');
  }

  private mountAchievements(): void {
    if (!this.shell.campaignAchievements || this.screen === 'wardrobe') return;
    const session = this.session!;
    const pending = session.pendingAchievementIds;
    for (const id of this.freshAchievementIds) if (!pending.includes(id)) this.freshAchievementIds.delete(id);
    if (!this.freshAchievementIds.size) this.badgeCount = pending.length;
    const id = this.freshAchievementIds.values().next().value;
    const entry = this.active && !this.playback?.replaying && id ? session.achievementBook.find(item => item.id === id) : undefined;
    const newToast = entry !== undefined && this.toastClock?.id !== entry.id;
    if (newToast) this.toastClock = { id: entry.id, elapsed: 0 };
    const button: CampaignAchievementView = { kind: 'button', count: this.badgeCount, open: () => {
      if (this.achievementView !== button || !this.canAct(this.screen)) return;
      this.playback?.cancel();
      this.openBook();
    }, toast: entry && { entry, clock: this.toastClock!, sound: newToast, finished: () => {
      if (this.achievementView !== button) return;
      this.freshAchievementIds.delete(entry.id);
      this.badgeCount = session.pendingAchievementIds.length;
      this.mountAchievements();
    } } };
    this.presentAchievements(button);
  }

  private checkAchievements(): void {
    if (this.active && this.achievementView?.kind === 'button' && !this.achievementView.toast
      && this.freshAchievementIds.size && !this.playback?.replaying) this.mountAchievements();
  }

  private openBook(saving?: string, failed?: string, collectedId?: string): void {
    const session = this.session!;
    const book: CampaignAchievementView = { kind: 'book', entries: session.achievementBook,
      balance: session.snapshot.progress.coinBalance, saving, failed, collectedId, claim: id => {
        if (this.achievementView !== book || !this.active || saving || (failed && failed !== id)
          || !session.pendingAchievementIds.includes(id)) return;
        void this.claimAchievement(id, !!failed);
      }, close: () => {
        if (this.achievementView !== book || !this.active || saving) return;
        if (failed) void this.leaveFailedClaim(failed);
        else this.mountAchievements();
      } };
    this.presentAchievements(book);
  }

  private async claimAchievement(id: string, retry: boolean): Promise<void> {
    const session = this.session!;
    const before = session.snapshot;
    this.openBook(id);
    let result: CampaignAction;
    try {
      result = retry ? await session.retryPendingSave() : await session.claimAchievement(id);
      if (retry && result.status === 'not-applicable') result = await session.claimAchievement(id);
    } catch {
      this.openBook(undefined, id);
      return;
    }
    const snapshot = session.snapshot;
    this.progress = snapshot.progress;
    this.badgeCount = session.pendingAchievementIds.length;
    if ((result.status === 'stale' || result.status === 'superseded')
      && (JSON.stringify(before.resume) !== JSON.stringify(snapshot.resume) ||
        JSON.stringify(before.progress.wardrobe) !== JSON.stringify(snapshot.progress.wardrobe))) {
      await this.restoreAchievementRoute();
      this.openBook();
      return;
    }
    const pending = session.pendingAchievementIds.includes(id);
    if (!pending) this.freshAchievementIds.delete(id);
    // Both results confirm our operation receipt. A stale result can be another tab's claim.
    const collected = !pending && (result.status === 'saved' || result.status === 'superseded');
    this.openBook(undefined, pending ? id : undefined, collected ? id : undefined);
  }

  // An uncertain write belongs to this claim. Leaving its retry screen must never
  // let the next swipe or purchase accidentally retry that write as its own.
  private async leaveFailedClaim(id: string): Promise<void> {
    this.openBook(id);
    try {
      this.session = await CampaignSession.open(this.store, this.observeSavedAttempt);
    } catch {
      this.openBook(undefined, id);
      return;
    }
    this.badgeCount = this.session.pendingAchievementIds.length;
    await this.restoreAchievementRoute();
  }

  private async restoreAchievementRoute(): Promise<void> {
    const screen = this.screen;
    this.achievementView = undefined;
    if (screen === 'menu') this.showMenu();
    else if (CAT_WARDROBE_ENABLED && screen === 'wardrobe' && this.session!.snapshot.progress.unlocks.catWardrobe) {
      this.showWardrobe(this.wardrobeReturnTo);
    }
    else {
      await this.showResume();
      if (screen === 'pause' && this.playback?.state.outcome.status === 'playing') this.showPause();
    }
  }

  private flashBoardFeedback(message: NonNullable<CampaignBoardControls['notice']>): void {
    this.boardFeedback = { message, until: Date.now() + 2500 };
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
    this.boardFeedback = undefined;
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
      this.onPlaying?.(false);
      if (this.screen !== 'board') this.shell.error(error, () => { void this.retrySave(); });
      return;
    }
    this.pending = undefined;
    if (result.status === 'saved') {
      for (const id of session.pendingAchievementIds) if (!unreadBefore.has(id)) this.freshAchievementIds.add(id);
    }
    if (result.status === 'rejected' && command.shift) {
      if (result.move.reason === 'locked') {
        const message = 'Frozen line. No move spent.';
        if (!this.lessonComplete && campaignLessonInstruction(result.move.state)) this.flashBoardFeedback(message);
        else this.notice = message;
      }
      this.playback?.reject(command.shift, result.move.reason);
    } else if (result.status === 'insufficient-coins' && command.placement) {
      const { name, cost } = CAMPAIGN_BOOSTERS[command.placement];
      this.flashBoardFeedback({ shortfall: cost - this.progress!.coinBalance, item: name });
    } else if (result.status === 'no-eligible-bauble') {
      this.flashBoardFeedback('No eligible baubles for a booster.');
    } else if (result.status === 'saved' && result.move) {
      this.progress = result.snapshot.progress;
      const { resume } = result.snapshot;
      const receipt = resume.kind === 'attempt' ? resume.attempt.clearReceipt : undefined;
      this.clearReward = receipt && { coins: receipt.coins, fresh: true };
      this.lessonComplete ||= completesCampaignLesson(result.move);
      this.playback?.replay(result.move, command.shift);
    } else if (result.status === 'saved' && command.placement) {
      this.notice = CAMPAIGN_BOOSTERS[command.placement].name + ' placed.';
      const { resume } = result.snapshot;
      const placed = resume.kind === 'attempt' ? resume.attempt.placements?.at(-1) : undefined;
      await this.showResume({ arrivingPlacement: placed });
    } else {
      this.playback?.discardReleasedSwipe();
      if (result.status === 'saved' || result.status === 'stale' || result.status === 'superseded') {
        if (result.status !== 'saved') this.notice = 'Campaign updated from another tab.';
        const resume = result.snapshot.resume;
        const freshRetryGift = result.status === 'saved' && command.retryAttempt && resume.kind === 'attempt'
          ? resume.attempt.openingGift : undefined;
        await this.showResume({ revealObjectives: result.status === 'saved' && command.startsAttempt, freshRetryGift });
      }
    }
  }
}
