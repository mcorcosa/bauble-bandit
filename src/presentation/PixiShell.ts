import { describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import type { PurchaseView } from '../platform/RemoveInterstitials';
import { PUBLIC_TITLE, STACKED_TITLE } from '../branding';
import { loadBrandArt, type BrandArt } from './BrandArt';
import { ScoreHud } from './ScoreHud';
import { ProgressionHud } from './ProgressionHud';
import { preloadScoreFont, MatchScores } from './MatchScores';
import { Application, Assets, Container, Graphics, Polygon, Rectangle, Sprite, Text, type Texture } from 'pixi.js';
import type { PauseMode, Shell } from '../application/Boot';
import type { CampaignAchievementView, CampaignBoardControls, CampaignBoardView, CampaignShell } from '../application/CampaignBoot';
import type { CampaignProgress } from '../application/CampaignProgress';
import type { CampaignSession } from '../application/CampaignSession';
import { LAST_CAMPAIGN_LEVEL } from '../domain/campaignLevels';
import type { BoosterKind } from '../domain/boosters';
import { TEMPORARY_UI, type UiFeatures } from '../application/features';
import { CAT_WARDROBE_ENABLED } from '../application/campaignFeatures';
import type { PlaySession } from '../application/PlaySession';
import { PixiBoard } from './PixiBoard';
import type { CampaignBoardLayer } from './CampaignBoardLayer';
import { CollectionFeedback } from './CollectionFeedback';
import type { BoardProjection } from './BaubleBoardPerspective';
import { campaignUiCorners, campaignUiPanel, campaignUiX } from './BaubleCampaignPerspective';
import { GAME_LAYOUT, LOGICAL_SCREEN, type LayoutRect } from './layout';
import { gameplayHud } from './playProjection';
import { loadPolarArt, type PolarArt } from './PolarArt';
import { createBubbleArt } from './BubbleArt';
import { loadWarmMorningArt } from './WarmMorningArt';
import { WarmMorningHud, warmBackground } from './WarmMorningHud';
import { WARM_LAYOUT } from './WarmLayout';
import { GameSound, type PreferenceStorage } from './GameSound';
import { CampaignBoardAudio } from './campaignAudio';
import { clearReaction, finishedOneShort } from './catBoardReactions';
import { readSkin, rememberSkin, SKINS, SKIN_NAMES, type SkinId } from './skinPreference';
import type { PersonalRecordsStore } from '../platform/PersonalRecords';
import type { LeaderboardEntry, Leaderboards } from '../platform/Leaderboards';
import { companionDance, COMPANION_DANCE_MS } from './CompanionMotion';
import { baubleGoalTexture, loadBaubleBanditArt } from './BaubleBanditArt';
import { BaubleBanditHud, BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_CAMPAIGN_LAYOUT, BANDIT_CREAM, BANDIT_INK, BANDIT_LAYOUT, BANDIT_PAPER, BANDIT_TEAL,
  campaignLayout, fitViewport, LANDSCAPE_CAMPAIGN, type CampaignLayout } from './BaubleBanditLayout';

import { BaubleCampaignHud } from './BaubleCampaignHud';
import { boosterTrayCenter, campaignBoosterTray, campaignCoinMeter, campaignTopControls, loadTrayArt } from './BaubleBoosterTray';
import { BoosterArrivalFx } from './BoosterArrivalFx';
import { RetryGiftPresentation } from './RetryGiftPresentation';
import { CampaignEvergreen, loadCampaignEvergreen, UnderBoughStage } from './BaubleCampaignEvergreen';
import { CampaignObjectiveIntro } from './CampaignObjectiveIntro';
import { CampaignLesson, hasCampaignLesson } from './CampaignLesson';
import { BaubleCampaignResult } from './BaubleCampaignResult';
import { ChristmasRewardImpact, ChristmasWinPresentation } from './ChristmasWinPresentation';
import { preloadChristmasCard } from './ChristmasResultCard';
import { loadCampaignResultPortraits, resultCatTake } from './BaubleCampaignResultCat';
import { BaubleAchievements } from './BaubleAchievements';
import { BaubleWardrobe } from './BaubleWardrobe';
import { wardrobeNewBadge } from './WardrobeEntry';
import { BoughShellBackdrop, boughShellButton, boughShellLayout, boughShellPanel, fitBoughShellPanel, loadBoughShellArt, type BoughShellTextures } from './BoughShellArt';
import { CampaignFinaleBackdrop, CAMPAIGN_FINALE_PANEL_HEIGHT, finalePortraitPanelY, loadCampaignFinaleArt } from './CampaignFinale';
import { ARABIC_FONT, HINDI_FONT, LANGUAGES, gameLocale, type Language, type LanguagePreference } from '../localization/GameLocale';
import { fitText, preloadLocaleFont } from './LocaleText';
import { languageFlag } from './LanguageFlag';
import { WalletCounter, WalletMotion } from './BaubleWallet';

type ControlIcon = 'back' | 'pause' | 'restart' | 'play';

export interface ViewportInsets { top: number; right: number; bottom: number; left: number }

/** Every visible element, including recovery and privacy choices, is in this scene. */
export class PixiShell implements Shell, CampaignShell {
  private readonly resultBests = new WeakMap<PlaySession, { bestScore: number; highestLevel: number; maxCombo: number }>();
  private readonly resultDances = new WeakMap<Container, { startedAt: number; view: Container; scaleX: number; scaleY: number }>();
  private readonly motionPreference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  private readonly reducedMotion = this.motionPreference?.matches ?? false;
  private leaderboardData?: { records?: PersonalRecordsStore; leaderboards?: Leaderboards; name?: string };
  private readonly content = new Container();
  private campaignOverlay?: Container;
  private campaignOverlayModal = false;
  private campaignGuided?: boolean;
  private campaignHud?: BaubleCampaignHud;
  private boardWallet?: WalletMotion;
  private pendingWalletCredit?: { from: number; to: number };
  private reflowCampaign?: (layout: CampaignLayout) => void;
  private boughRoute?: { panel: Container; backdrop: BoughShellBackdrop; height: number };
  private boughShellTextures?: BoughShellTextures;
  private achievementBook?: BaubleAchievements;
  private refreshAchievementWallet?: (coins: number) => void;
  private achievementMenuActionY?: number;
  private campaignAchievementView?: CampaignAchievementView;
  private languagePickerActive = false;
  private campaignPauseActive = false;
  private playView?: PixiBoard;
  private campaignLayer?: CampaignBoardLayer | null;
  private createCampaignLayer?: () => CampaignBoardLayer | undefined;
  private campaignResultPortraits?: ReturnType<typeof loadCampaignResultPortraits>;
  private createCampaignEvergreen?: () => Container;
  private trayArt?: Awaited<ReturnType<typeof loadTrayArt>>;
  private warmHud?: WarmMorningHud;
  private scoreHud?: ScoreHud;
  private progressionHud?: ProgressionHud;
  private readonly sound: GameSound;
  private readonly unlockSound = () => { if (!this.adSuspended && !this.backgrounded) this.sound.unlock(); };
  private unobserveSound?: () => void;
  private interruptCampaignIdle?: () => void;
  private pausedScores?: { scores: MatchScores; skin?: SkinId; session: PlaySession };
  private boardSession?: PlaySession;
  private textResolution = 1;
  private destroyed = false;
  private penguinArt?: PolarArt;
  private bubbleArt?: PolarArt;
  private softArt?: PolarArt;
  private banditArt?: PolarArt;
  private brandArt?: BrandArt;
  private skinBusy = false;
  private selectedSkin: SkinId;
  private backgrounded = false;
  private adRecoveryView?: Container;
  private facebookReturnView?: Container;
  private facebookInputSuspended = false;
  private adSuspended = false;
  private loadingTick?: () => void;
  private loadingView?: Container;
  private loadingArtwork?: Texture;
  private viewportInsets?: ViewportInsets;
  private readonly resized = () => { this.playView?.cancelInput(); this.layout(); };
  readonly resolutionChange = () => this.layout();
  constructor(private readonly app: Application, private art?: PolarArt,
    private readonly bubbleFactory: () => PolarArt = createBubbleArt,
    private readonly softFactory: () => Promise<PolarArt> = loadWarmMorningArt,
    private readonly features: UiFeatures = TEMPORARY_UI,
    brand?: BrandArt,
    defaultSkin?: SkinId,
    private readonly banditFactory: () => Promise<PolarArt> = loadBaubleBanditArt,
    private readonly preferenceStorage?: PreferenceStorage,
    private readonly loadCampaignLayer?: () => Promise<() => CampaignBoardLayer | undefined>,
    private readonly campaignBoosterTextures?: Readonly<Record<BoosterKind, Texture>>) {
    this.sound = new GameSound(preferenceStorage, !!loadCampaignLayer || !!campaignBoosterTextures);
    this.brandArt = brand;
    this.penguinArt = art;
    this.selectedSkin = !features.skinSelection && defaultSkin ? defaultSkin : readSkin(preferenceStorage, defaultSkin);
    this.content.eventMode = 'static';
    app.stage.addChild(this.content);
    // Pixi skips passive ancestor listeners; capture also survives child stopPropagation.
    this.content.on('pointerdowncapture', this.unlockSound);
    this.content.on('pointerupcapture', this.unlockSound);
    app.renderer.on('resize', this.resized);
    app.renderer.runners?.resolutionChange.add(this);
    if (this.boughCampaign) this.styleCampaignTapHighlight();
  }

  private styleCampaignTapHighlight(): void {
    // Pixi supplies its own pressed and focus feedback. Chromium can otherwise
    // retain a native tap rectangle while an accessible control is replaced.
    this.app.canvas?.style?.setProperty('-webkit-tap-highlight-color', 'transparent');
    this.app.renderer.accessibility?.div?.style.setProperty('-webkit-tap-highlight-color', 'transparent');
  }

  setViewportInsets(insets: ViewportInsets): void {
    this.viewportInsets = insets;
    this.resized();
    this.app.render();
  }

  private get viewport(): LayoutRect {
    const { width, height } = this.app.screen;
    const insets = this.viewportInsets;
    if (!insets) return { x: 0, y: 0, width, height };
    const x = Math.min(insets.left, Math.max(0, width - 1));
    const y = Math.min(insets.top, Math.max(0, height - 1));
    return { x, y, width: Math.max(1, width - x - insets.right),
      height: Math.max(1, height - y - insets.bottom) };
  }
  /** Keep the current view/session; ticker.start resets its wall-clock baseline. */
  fullscreenAd(busy: boolean): void {
    this.adSuspended = busy;
    this.sound.setInterrupted(busy || this.backgrounded);
    if (busy) this.interruptCampaignIdle?.();
  }
  adRecovery(returnToGame?: () => void): void {
    this.adRecoveryView?.destroy({ children: true }); this.adRecoveryView = undefined;
    if (!returnToGame || this.destroyed) return;
    const overlay = this.adRecoveryView = new Container(); overlay.label = 'ad-recovery';
    overlay.eventMode = 'static';
    overlay.addChild(new Graphics({ label: 'ad-recovery-backdrop' }));
    this.label('Ad is taking longer than expected.', 295, this.hudInk, 20, overlay);
    this.label('If the ad has closed, return to your game.', 335, this.hudInk, 16, overlay);
    this.button('Return to game', 415, () => { if (!this.backgrounded) returnToGame(); }, undefined, overlay);
    this.content.addChild(overlay); this.layout();
  }
  reloadSoundPreference(): void { this.sound.reloadPreference(); }
  setHostMuted(muted: boolean): void { this.sound.setHostMuted(muted); }
  facebookReturn(resume?: () => void): void {
    this.facebookReturnView?.destroy({ children: true });
    this.facebookReturnView = undefined;
    if (!resume || this.destroyed) return;
    const overlay = this.facebookReturnView = new Container({ label: 'facebook-host-pause', eventMode: 'static' });
    overlay.addChild(new Graphics({ label: 'facebook-return-backdrop' }));
    this.panel(overlay, { x: 30, y: 233, width: 330, height: 185 });
    this.label('Game paused by Facebook', 289, this.hudInk, 24, overlay);
    this.button('Resume', 356, resume, undefined, overlay);
    this.app.stage.addChild(overlay);
    this.layout();
    this.app.render();
  }
  background(inactive: boolean, suspendInput = false): void {
    if (this.destroyed || this.backgrounded === inactive) return;
    this.backgrounded = inactive;
    if (suspendInput) {
      this.facebookInputSuspended = inactive;
      this.content.eventMode = inactive ? 'none' : 'static';
      if (this.campaignOverlay) this.campaignOverlay.interactiveChildren = !inactive;
    }
    this.sound.setInterrupted(inactive || this.adSuspended);
    if (inactive) {
      this.interruptCampaignIdle?.();
      if (suspendInput) this.playView?.cancelInput();
      this.boardSession?.cancel(); this.app.ticker.stop();
      if (suspendInput) this.app.render();
    } else this.app.ticker.start();
  }
  /** Renderer-first preload: even a failed asset request is recoverable inside Pixi. */
  preload(load: () => Promise<PolarArt> = loadPolarArt,
    loadBrand: () => Promise<BrandArt> = loadBrandArt,
    loadArtwork: () => Promise<Texture> = () => Assets.load<Texture>(`${import.meta.env.BASE_URL}assets/warm-morning-v1/loading.webp`),
    timeoutMs?: number): Promise<void> {
    return new Promise(resolve => {
      let busy = false;
      const attempt = async () => {
        if (busy || this.destroyed) return;
        busy = true; this.loading('Loading artwork…');
        const view = this.loadingView!;
        const isCurrent = () => !this.destroyed && this.loadingView === view;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          const artwork = this.bandit || this.loadingArtwork ? Promise.resolve() : loadArtwork().then(texture => {
            if (!isCurrent()) return;
            this.loadingArtwork = texture;
            this.showLoadingArtwork(view, texture);
          });
          const evergreen = this.loadCampaignLayer && !this.createCampaignEvergreen ? loadCampaignEvergreen() : undefined;
          const shellArtwork = this.boughCampaign && !this.boughShellTextures ? loadBoughShellArt(evergreen).then(textures => {
            if (!isCurrent()) return;
            this.boughShellTextures = textures;
            this.boughRoute?.backdrop.setArtwork(textures);
            this.layout();
          }) : Promise.resolve();
          const branding = this.brandArt ? Promise.resolve() : loadBrand().then(brand => {
            if (!isCurrent()) { brand.destroy(); return; }
            this.brandArt = brand;
            if (this.bandit && this.boughCampaign) {
              view.getChildByLabel('loading-title')?.destroy();
              this.boughWordmark(view, 18, 55, 'loading-title');
            } else if (this.bandit) {
              view.getChildByLabel('loading-title')?.destroy();
              view.addChildAt(brand.logo('square', 195, 278, 264, 264), 1);
            }
          });
          const legacy = this.selectedSkin !== 'bauble-bandit' || this.features.skinSelection ? load() : Promise.resolve(undefined);
          const bandit = this.selectedSkin === 'bauble-bandit' ? this.prepareBandit() : Promise.resolve();
          const campaign = this.createCampaignLayer ? undefined : this.loadCampaignLayer?.();
          const assets = Promise.all([
            legacy, campaign, evergreen, this.loadCampaignLayer && !this.trayArt ? loadTrayArt() : undefined,
            preloadScoreFont(), branding, artwork, bandit, shellArtwork, preloadLocaleFont(gameLocale.language),
            this.loadCampaignLayer ? preloadChristmasCard() : undefined,
          ] as const);
          const [art, createCampaignLayer, createCampaignEvergreen, trayArt] = timeoutMs === undefined ? await assets :
            await Promise.race([assets, new Promise<never>((_, reject) => {
              timeout = setTimeout(() => reject(new Error('Artwork took too long to load. Try again.')), timeoutMs);
            })]);
          if (!isCurrent()) return;
          if (createCampaignLayer) this.createCampaignLayer = createCampaignLayer;
          if (createCampaignEvergreen) this.createCampaignEvergreen = createCampaignEvergreen;
          if (trayArt) this.trayArt = trayArt;
          this.penguinArt = art;
          if (this.selectedSkin === 'soft-penguins') await this.prepareSoft();
          if (isCurrent()) { this.applySkin(); resolve(); }
        } catch (error) {
          if (isCurrent()) this.error(error instanceof Error ? error.message : 'Artwork could not load.', () => { void attempt(); });
        } finally { clearTimeout(timeout); busy = false; }
      };
      void attempt();
    });
  }
  private applySkin(): void {
    if (this.selectedSkin === 'bubbles' && this.penguinArt) {
      this.bubbleArt ??= this.bubbleFactory(); this.art = this.bubbleArt;
    } else if (this.selectedSkin === 'soft-penguins' && this.softArt) this.art = this.softArt;
    else if (this.selectedSkin === 'bauble-bandit' && this.banditArt) this.art = this.banditArt;
    else this.art = this.penguinArt;
  }
  private async prepareSoft(): Promise<void> {
    if (this.softArt) return;
    const art = await this.softFactory();
    if (this.destroyed) art.destroy(); else this.softArt = art;
  }
  private async prepareBandit(): Promise<void> {
    if (this.banditArt) return;
    const art = await this.banditFactory();
    if (this.destroyed) art.destroy(); else this.banditArt = art;
  }
  private skinButton(y: number, redraw: () => void): void {
    if (!this.features.skinSelection) return;
    this.button(`Skin: ${SKIN_NAMES[this.art?.skin ?? 'penguins']}`, y, async () => {
      if (this.skinBusy) return;
      const previous = this.selectedSkin;
      const next = SKINS[(SKINS.indexOf(this.art?.skin ?? 'penguins') + 1) % SKINS.length];
      this.skinBusy = true; this.content.interactiveChildren = false;
      try {
        if (next === 'soft-penguins' || next === 'bauble-bandit') {
          this.label('Loading skin…', y + 57, this.hudInk, 14);
          await (next === 'bauble-bandit' ? this.prepareBandit() : this.prepareSoft());
        }
        if (this.destroyed) return;
        this.selectedSkin = next; this.applySkin(); rememberSkin(next, this.preferenceStorage); redraw();
      } catch (error) {
        this.selectedSkin = previous; this.applySkin();
        if (!this.destroyed) this.error(error instanceof Error ? error.message : 'Skin could not load.', redraw);
      } finally {
        this.skinBusy = false;
        if (!this.destroyed) this.content.interactiveChildren = true;
      }
    });
  }
  private get soft(): boolean { return this.art?.skin === 'soft-penguins'; }
  private get bandit(): boolean { return (this.art?.skin ?? this.selectedSkin) === 'bauble-bandit'; }
  private get boughCampaign(): boolean { return this.bandit && !!(this.loadCampaignLayer || this.campaignBoosterTextures); }
  private get boughActive(): boolean { return !!this.boughRoute || this.campaignGuided !== undefined; }
  private get hudInk(): number { return this.bandit ? BANDIT_INK : this.soft ? 0x604e47 : this.art?.skin === 'bubbles' ? 0xe4f3ff : this.art ? 0x082c41 : 0xf6f1df; }
  private layout(): void {
    if (this.app.renderer.background) this.app.renderer.background.color = this.boughActive || this.boughCampaign ? BANDIT_PAPER
      : this.bandit ? BANDIT_PAPER : this.soft ? 0xfff3e9 : 0x101b29;
    const { x: viewportX, y: viewportY, width, height } = this.viewport;
    if (this.viewportInsets) this.app.stage.position.set(viewportX, viewportY);
    const landscape = campaignLayout(width, height, false).landscape;
    const profile = this.campaignGuided === undefined ? undefined : campaignLayout(width, height, this.campaignGuided);
    const portrait = fitViewport(width, height, this.soft ? WARM_LAYOUT.screen : LOGICAL_SCREEN);
    const closeup = (top: number, panelHeight: number, maxScale = Infinity) => {
      const { scale: fit } = fitViewport(width, height, { width: LOGICAL_SCREEN.width, height: panelHeight });
      const scale = Math.min(maxScale, fit);
      return { x: (width - LOGICAL_SCREEN.width * scale) / 2, y: (height - panelHeight * scale) / 2 - top * scale, scale };
    };
    // Pixi's automatic text resolution includes renderer DPI, but excludes display-object scaling.
    const resolutionFor = (scale: number) => Math.min(4, Math.max(1, Math.ceil(scale * (this.app.renderer.resolution ?? 1))));
    const routeLayout = this.boughRoute && boughShellLayout(landscape, this.boughRoute.height);
    const { x, y, scale } = profile ? fitViewport(width, height, profile.screen)
      : routeLayout ? fitViewport(width, height, routeLayout.frame) : portrait;
    this.content.scale.set(scale);
    this.content.position.set(x, y);
    if (this.boughRoute && routeLayout) {
      const panel = fitBoughShellPanel(landscape, this.boughRoute.height, width, height, { x, y, scale });
      const finale = this.boughRoute.backdrop instanceof CampaignFinaleBackdrop;
      if (finale && !landscape) panel.y = finalePortraitPanelY(width / scale, height / scale, -y / scale, panel.scale);
      this.boughRoute.panel.position.set(panel.x, panel.y);
      this.boughRoute.panel.scale.set(panel.scale);
      this.boughRoute.backdrop.layout(width / scale, height / scale, -x / scale, -y / scale, landscape,
        panel.scale > 1 || (finale && !landscape) ? panel : undefined);
    }
    this.textResolution = resolutionFor(scale);
    if (profile) this.reflowCampaign?.(profile);
    const evergreen = this.content.getChildByLabel('campaign-paper-frame', true);
    if (profile && evergreen instanceof CampaignEvergreen && scale > 0) {
      evergreen.setLandscape(profile.landscape);
      evergreen.fitViewport(width / scale, height / scale, (width / 2 - x) / scale, (height / 2 - y) / scale);
    }
    const bough = this.content.getChildByLabel('under-bough-stage');
    if (bough instanceof UnderBoughStage && profile) {
      bough.layout(width / scale, height / scale, -x / scale, -y / scale, profile.landscape);
    }
    if (this.adRecoveryView && !this.adRecoveryView.destroyed) {
      const panel = landscape && this.bandit ? closeup(243, 249, 1.25) : portrait;
      this.adRecoveryView.position.set((panel.x - x) / scale, (panel.y - y) / scale);
      this.adRecoveryView.scale.set(panel.scale / scale);
      const background = this.adRecoveryView.getChildByLabel('ad-recovery-backdrop') as Graphics;
      background.clear().rect(-panel.x / panel.scale, -panel.y / panel.scale, width / panel.scale, height / panel.scale)
        .fill({ color: this.boughActive || this.bandit ? BANDIT_PAPER : this.soft ? 0xfff4ec : 0x102338, alpha: .96 });
    }
    const updateText = (parent: Container, resolution = this.textResolution): void => {
      for (const child of parent.children) {
        if (child instanceof Text) {
          if (child.resolution !== resolution) child.resolution = resolution;
        } else if (child instanceof Container) updateText(child, resolution);
      }
    };
    updateText(this.content);
    if (this.boughRoute) updateText(this.boughRoute.panel, resolutionFor(this.boughRoute.panel.scale.x * scale));
    if (this.adRecoveryView && !this.adRecoveryView.destroyed) {
      updateText(this.adRecoveryView, resolutionFor(this.adRecoveryView.scale.x * scale));
    }
    if (this.campaignOverlay) {
      if (this.achievementBook) {
        const panelScale = landscape ? Math.min((width-16)/446, (height-12)/319,
          Math.max(.96, Math.min(width/821,height/462))) : portrait.scale;
        const left = landscape ? Math.round((width - 446 * panelScale) / 2) : portrait.x;
        const top = landscape ? Math.round((height - 319 * panelScale) / 2) : portrait.y;
        this.campaignOverlay.scale.set(panelScale);
        this.campaignOverlay.position.set(left, top);
        this.achievementBook.layout(landscape, new Rectangle(-left/panelScale,-top/panelScale,width/panelScale,height/panelScale));
        updateText(this.campaignOverlay, landscape ? Math.max(2, resolutionFor(2 * panelScale)) : resolutionFor(panelScale));
      } else if (this.campaignOverlayModal) {
        this.campaignOverlay.scale.set(portrait.scale);
        this.campaignOverlay.position.set(portrait.x, portrait.y);
        updateText(this.campaignOverlay);
      } else {
        this.positionAchievementEntry(profile);
        updateText(this.campaignOverlay, resolutionFor(this.campaignOverlay.scale.x));
      }
    }
    if (this.facebookReturnView) {
      const panel = landscape ? closeup(209, 233, 1.25) : portrait;
      this.facebookReturnView.scale.set(panel.scale);
      this.facebookReturnView.position.set(panel.x, panel.y);
      const backdrop = this.facebookReturnView.getChildByLabel('facebook-return-backdrop');
      if (backdrop instanceof Graphics) backdrop.clear()
        .rect(-panel.x / panel.scale, -panel.y / panel.scale, width / panel.scale, height / panel.scale)
        .fill({ color: BANDIT_PAPER, alpha: .93 });
      updateText(this.facebookReturnView, resolutionFor(panel.scale));
    }
  }

  private positionAchievementEntry(profile: CampaignLayout | undefined): void {
    if (!this.campaignOverlay || this.campaignOverlayModal) return;
    const scale = this.content.scale.x;
    this.campaignOverlay.scale.set(scale);
    this.campaignOverlay.position.copyFrom(this.content.position);
    const toast = this.campaignOverlay.getChildByLabel('achievement-toast');
    if (this.achievementMenuActionY !== undefined) {
      if (this.boughRoute) {
        this.campaignOverlay.x += this.boughRoute.panel.x * scale;
        this.campaignOverlay.y += this.boughRoute.panel.y * scale;
        this.campaignOverlay.scale.set(scale * this.boughRoute.panel.scale.x);
      }
      if (toast) {
        const panelScale = this.campaignOverlay.scale.x;
        toast.scale.set(Math.max(1, .84 / panelScale));
        toast.position.set((8 - this.campaignOverlay.x) / panelScale, (6 - this.campaignOverlay.y) / panelScale);
      }
      return;
    }
    const button = this.campaignOverlay.getChildByLabel('control:Achievements');
    const { achievements } = LANDSCAPE_CAMPAIGN;
    button?.position.set(profile?.landscape ? achievements.x : 27, profile?.landscape ? achievements.y : 112);
    if (toast) {
      if (profile?.landscape && button?.hitArea instanceof Rectangle) {
        const bounds = toast.getLocalBounds();
        const buttonBounds = button.getLocalBounds();
        const hit = button.hitArea;
        const left = button.x + Math.max(buttonBounds.maxX, hit.right) + 8;
        const right = Math.min(profile.boardRect.x, LANDSCAPE_CAMPAIGN.status.x + LANDSCAPE_CAMPAIGN.status.width) - 8;
        // Use the narrow strip between the mascot's paws and the status panel.
        const top = achievements.y + 8;
        const bottom = LANDSCAPE_CAMPAIGN.status.y - 5;
        const toastScale = Math.min(Math.max(1, .84 / scale), (right - left) / bounds.width,
          (bottom - top) / bounds.height);
        toast.scale.set(toastScale);
        toast.position.set(left - bounds.minX * toastScale, bottom - bounds.maxY * toastScale);
      } else if (profile && button?.hitArea instanceof Rectangle) {
        const bounds = toast.getLocalBounds();
        const hit = button.hitArea;
        // Keep the toast above the button and extend wider titles toward the left,
        // away from the mascot and utility controls on the right.
        const right = button.x + hit.right;
        const bottom = button.y + Math.min(button.getLocalBounds().minY, hit.y) - 5;
        const left = (6 - this.campaignOverlay.x) / scale;
        const top = (4 - this.campaignOverlay.y) / scale;
        const toastScale = Math.min(Math.max(1, .84 / scale), (right - left) / bounds.width,
          (bottom - top) / bounds.height);
        toast.scale.set(toastScale);
        toast.position.set(right - bounds.maxX * toastScale, bottom - bounds.maxY * toastScale);
      } else {
        const left = (6 - this.campaignOverlay.x) / scale;
        toast.scale.set(Math.min(Math.max(1, .84 / scale), (216 - left) / toast.getLocalBounds().width));
        toast.position.set(left, (4 - this.campaignOverlay.y) / scale);
      }
    }
    const resultVisible = !!this.content.getChildByLabel('campaign-result', true);
    if (button) button.visible = !resultVisible;
    if (toast) toast.visible = !resultVisible;
    this.campaignHud?.setAchievementToastVisible(!!toast && !resultVisible && profile?.landscape === false);
  }
  private panel(parent: Container, bounds: LayoutRect): void {
    if (this.boughActive || (this.boughCampaign && parent === this.facebookReturnView)) {
      const plate = new Graphics({ label: 'dialog-fill' });
      boughShellPanel(plate, bounds); parent.addChild(plate);
      return;
    }
    if (this.bandit) {
      const { x, y, width, height } = bounds;
      const panel = new Graphics().roundRect(x, y + 5, width, height, 24).fill({ color: 0x664334, alpha: .13 })
        .roundRect(x, y, width, height, 24).fill(0xfff9ef).stroke({ color: 0xe2d1bd, width: 1.2 });
      panel.label = 'dialog-fill'; parent.addChild(panel);
      return;
    }
    const fill = new Graphics().roundRect(bounds.x, bounds.y, bounds.width, bounds.height, 20).fill(this.soft ? 0xfaf7f2 : this.art?.skin === 'bubbles' ? 0x15263b : 0x082C41);
    fill.label = 'dialog-fill'; parent.addChild(fill);
    if (this.art) {
      const frame = this.art.slice('panel_frosted_9s', bounds.width, bounds.height);
      frame.position.set(bounds.x, bounds.y); parent.addChild(frame);
    }
  }
  private resetScreen(preserveScores = false): void {
    this.clearCampaignOverlay();
    this.campaignAchievementView = undefined;
    this.languagePickerActive = false;
    this.campaignPauseActive = false;
    this.achievementMenuActionY = undefined;
    this.refreshAchievementWallet = undefined;
    this.campaignGuided = undefined;
    this.campaignHud = undefined;
    this.reflowCampaign = undefined;
    this.boughRoute = undefined;
    this.stopLoading();
    this.unobserveSound?.(); this.unobserveSound = undefined; this.sound.stopEffects();
    this.progressionHud?.destroy(); this.progressionHud = undefined;
    this.scoreHud?.destroy(); this.scoreHud = undefined;
    this.warmHud?.destroy(); this.warmHud = undefined;
    if (!preserveScores) { this.pausedScores?.scores.destroy(); this.pausedScores = undefined; }
    this.playView?.destroy(); this.playView = undefined;
    for (const child of this.content.removeChildren()) child.destroy({ children: true });
  }
  private screen(title: string, detail: string, dialog = true, preserveScores = false): void {
    this.resetScreen(preserveScores);
    if (this.bandit) {
      this.content.addChild(new Graphics().rect(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height).fill(BANDIT_PAPER));
      if (!dialog) { this.layout(); return; }
    } else if (this.soft) this.content.addChild(warmBackground());
    else if (this.art) {
      const background = this.art.sprite('bg_polar_night_portrait', 390, 680);
      background.position.set(195, 340); this.content.addChild(background);
    }
    if (dialog) {
      if (!this.bandit) this.content.addChild(new Graphics().rect(0, 0, 390, this.soft?WARM_LAYOUT.screen.height:680).fill({ color: this.soft ? 0xe4e6ea : 0x041c2b, alpha: this.soft ? 0.3 : 0.45 }));
      this.panel(this.content, { x: 18, y: 90, width: 354, height: 480 });
    }
    if (this.soft && !dialog) { this.layout(); return; }
    if (this.brandArt) this.content.addChild(dialog ? this.brandArt.logo('horizontal',195,45,174,76)
      : this.brandArt.logo('horizontal',195,30,260,40));
    else this.label(PUBLIC_TITLE, 28, 0x7ad8c5, 14);
    if (dialog) this.label(title, 112, 0xf6f1df, this.soft ? 30 : 34);
    this.label(detail, dialog ? 180 : GAME_LAYOUT.instructions.y, 0xb8c7d5, 17);
    this.layout();
  }
  private label(value: string, y: number, fill: number, fontSize: number, parent = this.content, values?: Record<string, string>): Text {
    if (this.boughActive || (this.boughCampaign && parent === this.facebookReturnView)) fill = BANDIT_INK;
    else if (this.bandit) fill = BANDIT_INK;
    else if (this.soft) fill = fill === 0xb8c7d5 ? 0x806c61 : 0x604e47;
    const bough = this.boughActive || (this.boughCampaign && parent === this.facebookReturnView);
    const text = new Text({ text: bough ? gameLocale.text(value, values) : value, resolution: this.textResolution, style: { fontFamily: bough ? gameLocale.fonts() : this.soft || this.bandit ? BANDIT_FONT : 'Arial, sans-serif', fontWeight: bough ? '600' : this.soft || this.bandit ? '500' : 'normal', fontSize, fill, align: 'center', wordWrap: true, wordWrapWidth: 342, lineHeight: fontSize * (bough && (gameLocale.rtl || gameLocale.language === 'hi') ? 1.4 : 1.3) } });
    text.anchor.set(0.5, 0);
    text.position.set(195, y);
    parent.addChild(text);
    return text;
  }
  private button(label: string, y: number, action: () => void, bounds: LayoutRect = { x: 35, y, width: 320, height: 54 }, parent = this.content, icon?: ControlIcon, square = false, secondary = false, projection?: BoardProjection): Container {
    const bough = this.boughActive || (this.boughCampaign && parent === this.facebookReturnView);
    if (this.soft || this.bandit || bough) { square = false; if (icon !== 'play') icon = undefined; }
    const button = new Container();
    button.position.set(bounds.x, bounds.y);
    button.label = `control:${label}`;
    const banditSkin = this.bandit || bough ? new Graphics() : undefined;
    if (banditSkin && bough) boughShellButton(banditSkin, bounds, secondary, projection);
    else if (banditSkin) {
      campaignUiPanel(banditSkin, { ...bounds, y: bounds.y + 2 }, 17, projection, bounds.x, bounds.y)
        .fill({ color: 0x614936, alpha: .15 });
      campaignUiPanel(banditSkin, bounds, 17, projection, bounds.x, bounds.y).fill(secondary ? 0xfff9ef : BANDIT_TEAL);
    }
    if (secondary && !bough) banditSkin?.stroke({ color: 0xd9c4a8, width: 1 });
    const skin = banditSkin ?? (this.art ? (square ? this.art.sprite(icon === 'back' ? 'button_home' : 'button_ice_square', Math.min(bounds.width, bounds.height))
      : this.art.slice('button_ice_wide_9s', bounds.width, bounds.height))
      : new Graphics().roundRect(0, 0, bounds.width, bounds.height, 14).fill(0x244c5c).stroke({ color: 0x7ad8c5, width: 1 }));
    if (square && this.art) skin.position.set(bounds.width / 2, bounds.height / 2);
    button.addChild(skin);
    if (!square) {
      const text = new Text({ text: bough ? gameLocale.text(label) : this.soft && label === '‹ Menu' ? 'Menu' : label, resolution: this.textResolution, style: { fontFamily: bough ? gameLocale.fonts() : this.soft || this.bandit ? BANDIT_FONT : 'Arial, sans-serif', fontWeight: bough ? '600' : this.soft || this.bandit ? '500' : 'normal', fontSize: bough ? (bounds.width < 120 ? 17 : 23) : this.bandit && bounds.width < 120 ? 15 : this.soft || this.bandit ? 17 : 19, fill: bough || this.bandit ? (secondary ? BANDIT_INK : BANDIT_CREAM) : this.soft ? 0x604e47 : 0xf6f1df,
        ...(this.soft || this.bandit || this.art?.skin === 'bubbles' ? {} : { stroke: { color: 0x08394f, width: 3 } }) } });
      text.label = 'control-caption';
      const centerX = campaignUiX(projection, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2) - bounds.x;
      text.anchor.set(0.5); text.position.set(centerX, bounds.height / 2); button.addChild(text);
      if (bough) fitText(text, bounds.width - 16, bounds.height - 8);
      if (icon === 'play') {
        const glyphWidth = 12, gap = 8;
        const play = new Graphics().moveTo(0, -8).lineTo(glyphWidth, 0).lineTo(0, 8).closePath()
          .fill(this.soft ? 0x285eae : 0xf6f1df);
        play.label = 'icon:play';
        play.eventMode = 'none';
        text.x += (glyphWidth + gap) / 2;
        play.position.set(text.x - text.width / 2 - gap - glyphWidth, text.y);
        button.addChild(play);
      }
    }
    if (icon && icon !== 'play' && !(square && this.art)) {
      if (icon === 'restart' && this.art) {
        const glyph = this.art.sprite('button_retry', 34);
        glyph.label = 'icon:restart'; glyph.position.set(28, bounds.height / 2); button.addChild(glyph);
      } else {
      const glyph = new Graphics(); glyph.label = `icon:${icon}`;
      if (icon === 'pause') glyph.rect(-6, -8, 4, 16).rect(2, -8, 4, 16).fill(0x082c41);
      else if (icon === 'back') glyph.moveTo(4, -8).lineTo(-4, 0).lineTo(4, 8).stroke({ width: 3, color: 0x082c41 });
      else glyph.arc(0, 0, 7, -0.6, 4.9).stroke({ width: 2, color: 0x082c41 }).moveTo(1, -9).lineTo(5, -5).lineTo(0, -4).stroke({ width: 2, color: 0x082c41 });
      glyph.position.set(square ? bounds.width / 2 : 28, bounds.height / 2); glyph.eventMode = 'none'; button.addChild(glyph);
      }
    }
    const focusBounds = { x: bounds.x + 1, y: bounds.y + 1, width: bounds.width - 2, height: bounds.height - 2 };
    const focus = campaignUiPanel(new Graphics(), focusBounds, this.bandit ? 17 : 12, projection, bounds.x, bounds.y)
      .stroke({ width: 2, color: this.bandit ? 0xeecf9e : this.soft ? 0x697e94 : 0xb9f5ff });
    focus.visible = false; focus.eventMode = 'none'; button.addChild(focus);
    button.eventMode = 'static';
    button.hitArea = projection ? new Polygon(campaignUiCorners(projection, bounds, bounds.x, bounds.y).flatMap(({ x, y }) => [x, y]))
      : new Rectangle(0, 0, bounds.width, bounds.height);
    button.cursor = 'pointer';
    button.on('pointertap', action);
    button.on('pointerdown', () => { skin.tint = bough ? 0xe7d8b9 : 0xb3dbe8; });
    button.on('pointerup', () => { skin.tint = 0xffffff; });
    button.on('pointerupoutside', () => { skin.tint = 0xffffff; });
    button.on('pointerover', () => { focus.visible = true; });
    button.on('pointerout', () => { focus.visible = false; skin.tint = 0xffffff; });
    if (bough) {
      button.accessible = true;
      button.accessibleTitle = gameLocale.text(label);
      button.accessiblePointerEvents = 'none';
    }
    parent.addChild(button);
    return button;
  }
  loading(message: string): void {
    this.boardWallet = undefined;
    this.pendingWalletCredit = undefined;
    if (this.boughCampaign) { this.boughLoading(message); return; }
    this.resetScreen(true);
    const root = new Container(); root.label = 'loading-screen'; root.eventMode = 'none';
    this.loadingView = root;
    if (this.bandit) {
      root.addChild(new Graphics().rect(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height).fill(BANDIT_PAPER));
      if (this.brandArt) root.addChild(this.brandArt.logo('square', 195, 278, 264, 264));
      else {
        const title = this.label(STACKED_TITLE, 208, BANDIT_INK, 44, root);
        title.label = 'loading-title';
        title.style.fontFamily = ['Georgia', 'serif']; title.style.fontWeight = 'bold';
      }
    } else if (this.loadingArtwork) this.showLoadingArtwork(root, this.loadingArtwork);
    else {
      const backdrop = new Graphics().rect(0, 0, 390, 680).fill(0xfff4ec);
      backdrop.label = 'loading-backdrop'; root.addChild(backdrop);
    }

    const status = new Text({ text: message, resolution: this.textResolution, style: { fontFamily: BANDIT_FONT, fontWeight: '600', fontSize: 20, fill: this.bandit ? BANDIT_INK : 0x604e47, align: 'center', wordWrap: true, wordWrapWidth: 320 } });
    status.label = 'loading-status'; status.anchor.set(.5); status.position.set(195, 493); root.addChild(status);
    const dots: Graphics[] = [];
    for (let i = 0; i < 3; i++) {
      const dot = new Graphics().circle(0, 0, 7).fill(this.bandit ? i === 1 ? 0xb87d31 : BANDIT_TEAL : i === 1 ? 0xffc62d : 0x397bd3).stroke({ color: 0xffffff, width: 2 });
      dot.label = `loading-dot:${i}`; dot.position.set(171 + i * 24, 535); dots.push(dot); root.addChild(dot);
    }
    this.content.addChild(root);
    if (!this.reducedMotion) {
      const started = globalThis.performance?.now?.() ?? Date.now();
      this.loadingTick = () => {
        if (this.loadingView !== root) return;
        const age = (globalThis.performance?.now?.() ?? Date.now()) - started;
        dots.forEach((dot, index) => {
          const pulse = .78 + .32 * (.5 + .5 * Math.sin(age / 190 - index * 1.35));
          dot.scale.set(pulse); dot.alpha = .55 + .45 * pulse;
        });
      };
      this.app.ticker.add(this.loadingTick);
    }
    this.layout();
  }
  private showLoadingArtwork(view: Container, texture: Texture): void {
    const artwork = new Sprite(texture);
    artwork.label = 'loading-artwork'; artwork.eventMode = 'none';
    view.getChildByLabel('loading-backdrop')?.destroy();
    view.addChildAt(artwork, 0);
  }
  private stopLoading(): void {
    this.loadingView = undefined;
    if (this.loadingTick) { this.app.ticker.remove(this.loadingTick); this.loadingTick = undefined; }
  }
  private openBoughRoute(height: number, framed = true, preserveScores = false): Container {
    this.resetScreen(preserveScores);
    const backdrop = this.content.addChild(new BoughShellBackdrop(this.boughShellTextures));
    const panel = this.content.addChild(new Container({ label: 'bough-shell-panel' }));
    this.boughRoute = { panel, backdrop, height };
    if (framed) {
      const plate = panel.addChild(new Graphics({ label: 'dialog-fill', eventMode: 'none' }));
      boughShellPanel(plate, { x: 14, y: 0, width: 362, height });
    }
    return panel;
  }
  private boughTitle(panel: Container, title: string, y = 24, size = 39): Text {
    const text = this.label(title, y, BANDIT_INK, size, panel);
    text.label = 'campaign-route-title';
    text.style.fontWeight = '700';
    text.style.lineHeight = size * (gameLocale.rtl || gameLocale.language === 'hi' ? 1.3 : 1.05);
    if (gameLocale.language !== 'en') fitText(text, 342, size * 1.5);
    return text;
  }
  private boughWordmark(panel: Container, y: number, size: number, label: string): void {
    if (this.brandArt) {
      panel.addChild(this.brandArt.logo('horizontal', 195, y + 57, 284, 114));
    } else {
      const title = this.boughTitle(panel, PUBLIC_TITLE, y + 32, Math.min(size, 37));
      title.label = label;
      title.accessible = true; title.accessibleTitle = PUBLIC_TITLE; title.accessiblePointerEvents = 'none';
    }
  }
  private boughLoading(message: string): void {
    const root = this.openBoughRoute(250, false, true);
    root.label = 'loading-screen';
    root.eventMode = 'none';
    this.loadingView = root;
    this.boughWordmark(root, 18, 55, 'loading-title');
    const preparing = message === `Preparing ${PUBLIC_TITLE}…`;
    const status = this.label(preparing ? 'Preparing {title}…' : message, 157, BANDIT_INK, 23, root,
      preparing ? { title: PUBLIC_TITLE } : undefined);
    status.label = 'loading-status';
    fitText(status, 342, 52);
    const dots = Array.from({ length: 3 }, (_, i) => {
      const dot = new Graphics({ label: `loading-dot:${i}` }).circle(0, 0, 4.5).fill(i === 1 ? 0xd9ab61 : BANDIT_TEAL);
      dot.position.set(175 + i * 20, 214);
      return root.addChild(dot);
    });
    if (!this.reducedMotion) {
      const started = globalThis.performance?.now?.() ?? Date.now();
      this.loadingTick = () => {
        if (this.loadingView !== root) return;
        const age = (globalThis.performance?.now?.() ?? Date.now()) - started;
        dots.forEach((dot, i) => {
          const pulse = .78 + .32 * (.5 + .5 * Math.sin(age / 190 - i * 1.35));
          dot.scale.set(pulse); dot.alpha = .55 + .45 * pulse;
        });
      };
      this.app.ticker.add(this.loadingTick);
    }
    this.layout();
  }
  error(message: string, retry: () => void): void {
    this.boardWallet = undefined;
    this.pendingWalletCredit = undefined;
    if (this.boughCampaign || this.boughActive) {
      const panel = this.openBoughRoute(285, true, true);
      this.boughTitle(panel, 'Unable to continue', 26, 32);
      const source = gameLocale.language === 'en' || gameLocale.hasTranslation(message) ? message : 'Startup failed. Please retry.';
      const detail = this.label(source, 96, BANDIT_INK, 21, panel);
      detail.style.wordWrapWidth = 316;
      fitText(detail, 316, 102);
      this.button('Retry', 210, retry, undefined, panel);
      this.layout();
      return;
    }
    this.screen('Unable to continue', message, true, true);
    this.button('Retry', 400, retry);
  }
  consent(choose: (allowed: boolean) => void): void {
    if (!this.features.privacy) return;
    this.screen('Your privacy', 'Allow optional gameplay analytics? Your choice is saved on this device or Facebook player data. You can change it from the menu.', true, true);
    this.button('Allow analytics', 400, () => choose(true));
    this.button('Continue without analytics', 470, () => choose(false));
  }
  menu(play: () => void, privacy: () => void): void {
    this.screen(this.soft ? 'Ready to play?' : 'Room to shift', this.soft ? '' : 'Slide a row or column. Connect three or more of the same color.');
    this.button('New game', 350, play);
    if (this.features.privacy) this.button('Privacy choice', 420, privacy);
    if (this.penguinArt) this.skinButton(490, () => this.menu(play, privacy));
  }
  campaignBoard(view: CampaignBoardView): void {
    this.sound.useCampaign();
    const controlsAtEntry = view.controls();
    const balance = controlsAtEntry.coinBalance;
    const previousWallet = this.boardWallet;
    const paidPlacement = !!view.arrivingPlacement && previousWallet !== undefined && balance < previousWallet.target;
    const wonAtEntry = view.playback.state.outcome.status === 'won';
    if (wonAtEntry && controlsAtEntry.clearReward?.fresh && previousWallet && balance > previousWallet.target) {
      this.pendingWalletCredit = { from: previousWallet.target, to: balance };
    }
    const credit = !wonAtEntry && this.pendingWalletCredit?.to === balance ? this.pendingWalletCredit : undefined;
    if (!wonAtEntry) this.pendingWalletCredit = undefined;
    const wallet = this.boardWallet = credit ? new WalletMotion(credit.from) : previousWallet && view.arrivingPlacement
      ? previousWallet : new WalletMotion(balance);
    wallet.set(balance, this.reducedMotion);
    this.resetScreen();
    const { playback } = view;
    const guided = hasCampaignLesson(playback.state);
    this.campaignGuided = guided;
    let profile = campaignLayout(this.viewport.width, this.viewport.height, guided);
    this.layout();
    const portraits = this.campaignResultPortraits ??= loadCampaignResultPortraits();
    void preloadChristmasCard();
    if (this.campaignLayer === undefined) this.campaignLayer = this.createCampaignLayer?.() ?? null;
    const baked = this.campaignLayer && 'root' in this.campaignLayer;
    const stage = this.createCampaignEvergreen?.();
    if (stage) this.content.addChild(stage);
    const paintedCat = stage instanceof UnderBoughStage ? stage : undefined;
    const boardPlane = this.content.addChild(new Container({ label: 'campaign-board-plane', eventMode: 'static' }));
    boardPlane.position.set(profile.boardX, profile.boardY);
    boardPlane.scale.set(profile.boardScale);
    const equipped = CAT_WARDROBE_ENABLED
      ? view.equipped ?? (view.bowTieEquipped ? { neck: 'red-bow-tie' as const } : {}) : undefined;
    const hud = new BaubleCampaignHud(playback.state, this.art!, this.brandArt, !!stage, equipped);
    this.campaignHud = hud;
    if (hud.gestures) {
      hud.gestures.onIdle = take => this.sound.campaignIdle(take);
    }
    this.interruptCampaignIdle = () => {
      hud.gestures?.interruptIdle(this.reducedMotion);
      if (this.playView?.hideHint()) this.app.render();
    };
    const footer = new Container({ label: 'campaign-controls' });
    this.content.addChild(hud.root);
    this.content.setChildIndex(boardPlane, this.content.children.length - 1);
    const lesson = guided ? new CampaignLesson(playback.state.level <= 2, this.art) : undefined;
    if (lesson) this.content.addChild(lesson.root);
    lesson?.layout(profile.lesson, profile.landscape);
    hud.layout(profile.landscape, guided && !view.lessonComplete?.());
    const boardAudio = new CampaignBoardAudio(playback, this.sound, () => !footer.destroyed, event => {
      paintedCat?.impact(event.cascade >= 2 || !!event.boosterBlasts?.length);
      const reaction = clearReaction(event);
      if (reaction) hud.gestures?.react(reaction);
    }, view.arrivingPlacement?.id);
    const canPresentArrival = (controls = view.controls()) =>
      !!this.content.interactiveChildren && !controls.error && playback.state.outcome.status === 'playing';
    const arrivals = this.campaignLayer && 'root' in this.campaignLayer
      ? new BoosterArrivalFx(this.campaignLayer, view.arrivingPlacement, canPresentArrival,
        column => hud.gestures?.react('pounce', column), (id, kind, current) => boardAudio.land(id, kind, current), kind => {
          const origin = boosterTrayCenter(kind, profile.tray, profile.landscape);
          return { x: (origin.x - profile.boardX) / profile.boardScale, y: (origin.y - profile.boardY) / profile.boardScale };
        }, paidPlacement ? () => {
          if (this.backgrounded || this.adSuspended || this.adRecoveryView) return undefined;
          const meter = footer.getChildByLabel('campaign-coin-meter');
          const coin = meter?.getChildByLabel('wallet-coin');
          return meter?.visible && coin ? boardPlane.toLocal(coin.toGlobal({ x: 0, y: 0 })) : undefined;
        } : undefined) : undefined;
    const feedback = baked ? new CollectionFeedback(hud.checklistSlots, this.reducedMotion, true) : undefined;
    const christmas = feedback ? new ChristmasWinPresentation() : undefined;
    const preparedImpact = feedback && !this.reducedMotion ? new ChristmasRewardImpact() : undefined;
    if(preparedImpact) footer.once('destroyed', () => { if (!preparedImpact.root.parent && !preparedImpact.root.destroyed) preparedImpact.root.destroy({children:true}); });
    const gift = view.freshRetryGift ? new RetryGiftPresentation(view.freshRetryGift) : undefined;
    const interruptGift = () => { if (gift?.root.visible) gift.cancel(); };
    if (gift) {
      this.content.addChild(gift.root);
      window.addEventListener('pointerdown', interruptGift, true);
    }
    const intro = view.revealObjectives && !guided && !profile.landscape && !(this.motionPreference?.matches ?? this.reducedMotion)
      ? new CampaignObjectiveIntro(hud, playback.state.level) : undefined;
    const finishIntro = () => intro?.finish();
    if (intro) {
      playback.setHintSuspended('objective-intro', true);
      window.addEventListener('pointerdown', finishIntro, true);
      window.addEventListener('keydown', finishIntro, true);
      intro.root.once('destroyed', () => {
        playback.setHintSuspended('objective-intro', false);
        window.removeEventListener('pointerdown', finishIntro, true);
        window.removeEventListener('keydown', finishIntro, true);
      });
    }
    const stopSound = playback.observePlayback(boardAudio.observer);
    let lastCatAttempt = playback.state;
    const stopCat = hud.gestures && playback.observePlayback({
      clear() {},
      advance: () => {
        const settled = playback.state;
        if (settled === lastCatAttempt) return;
        if (finishedOneShort(lastCatAttempt, settled)) hud.gestures?.react('near-miss');
        lastCatAttempt = settled;
      },
    });
    const stopFeedback = feedback && playback.observePresentation(feedback);
    this.unobserveSound = () => {
      finishIntro(); gift?.cancel();
      if (gift) window.removeEventListener('pointerdown', interruptGift, true);
      stopSound(); stopCat?.(); stopFeedback?.(); this.interruptCampaignIdle = undefined;
    };
    let lastAttempt: typeof playback.state | undefined;
    let hudAttempt: typeof playback.state | undefined;
    let lastControls: CampaignBoardControls | undefined;
    let arrivingId = view.arrivingPlacement?.id;
    let lastProjection: BoardProjection | undefined;
    let lastProfile: CampaignLayout | undefined;
    let result: BaubleCampaignResult | undefined;
    let winBlinkStarted = false;
    let frozenWin = false;
    const freezeFooter = () => {
      footer.eventMode='none'; footer.interactiveChildren=false;
      const disable=(node:Container)=>{node.accessible=false;for(const child of node.children) disable(child);};
      disable(footer);
    };
    const fitResult = () => result?.layout(this.viewport.width / this.content.scale.x, this.viewport.height / this.content.scale.y,
      profile.screen.width, profile.screen.height, profile.landscape);
    this.playView = new PixiBoard(this.app, boardPlane, playback, (projection, board, deltaMS, tiles, hint) => {
      const reduced = this.motionPreference?.matches ?? this.reducedMotion;
      if (reduced) finishIntro();
      else intro?.advance(deltaMS, this.textResolution);
      if (arrivingId && !arrivals?.presenting(arrivingId)) {
        arrivingId = undefined;
        view.finishBoosterArrival?.();
      }
      const state = view.controls();
      const controls = arrivals?.root.visible && !state.boosterArriving ? { ...state, boosterArriving: true } : state;
      if (canPresentArrival(controls) && !playback.dragging) boardAudio.visibleLandings(tiles, arrivals);
      if (paintedCat && this.content.interactiveChildren && this.content.isRenderable &&
        !this.backgrounded && !this.adSuspended && !this.adRecoveryView && !controls.error) {
        const outcome = feedback?.winAge !== undefined ? 'won' :
          playback.outOfMovesAge !== undefined || !playback.replaying ? playback.state.outcome.status : 'playing';
        paintedCat.advance(deltaMS, reduced, playback.dragging || !!controls.busy, outcome);
      }
      if (result) result.update(deltaMS, reduced);
      else {
        const interrupted = playback.dragging || controls.error || playback.state.outcome.status !== 'playing'
          || !this.content.interactiveChildren || !hud.root.isRenderable || !this.content.isRenderable
          || this.adSuspended || this.backgrounded || !!this.adRecoveryView;
        const activity = interrupted ? 'interrupted' : controls.busy || arrivals?.root.visible ? 'resolving' : 'quiet';
        const clearAge = feedback?.christmasClear?.age;
        const blink = !reduced && clearAge !== undefined && clearAge >= 170 && clearAge < 480;
        if (blink && !winBlinkStarted) { winBlinkStarted = true; hud.gestures?.restart('blink'); }
        hud.updateMascot(deltaMS, reduced, !!projection, blink ? 'quiet' : activity, blink ? undefined : feedback?.winAge);
      }
      const displayed = feedback?.view(playback.state) ?? playback.state;
      const freshWin = boardAudio.display(displayed);
      if (hudAttempt !== displayed || lastProjection !== projection) {
        hudAttempt = displayed;
        hud.update(displayed, projection);
      }
      hud.advanceMovePulse(deltaMS, reduced || playback.state.outcome.status !== 'playing');
      hud.advanceGoalFeedback(deltaMS, reduced);
      const expandedPortrait = !profile.landscape && profile.boardRect.width > BANDIT_CAMPAIGN_LAYOUT.board.width;
      // Center the full-motion ribbon on the expanded square playfield.
      feedback?.draw(board, reduced, this.textResolution,
        profile.landscape || (expandedPortrait && !reduced) ? profile.boardRect : undefined);
      hud.showOutOfMoves(playback.outOfMovesAge, reduced);
      hud.showTreeWin(feedback?.winAge, playback.state.level, reduced);
      christmas?.draw(feedback?.christmasClear, feedback?.christmasAge, profile, board,
        hud.root.getChildByLabel('campaign-mascot') ?? undefined, reduced,
        { x: -this.content.x / this.content.scale.x, y: -this.content.y / this.content.scale.y,
          width: this.viewport.width / this.content.scale.x, height: this.viewport.height / this.content.scale.y });
      if (this.campaignOverlay && !this.campaignOverlayModal) {
        this.campaignOverlay.tint = christmas?.root.visible ? 0xb9c0b9 : 0xffffff;
      }
      const resultReady = playback.state.outcome.status !== 'playing' && !playback.replaying;
      if (!playback.replaying || freshWin) {
        const won = playback.state.outcome.status === 'won' && !!controls.clearReward?.fresh;
        if (won && controls.coinBalance > wallet.target) {
          this.pendingWalletCredit = { from: wallet.target, to: controls.coinBalance };
        }
        wallet.set(controls.coinBalance, reduced, !won && !this.campaignOverlayModal);
      }
      wallet.advance(deltaMS, reduced);
      (footer.getChildByLabel('campaign-coin-meter') as WalletCounter | null)?.sync();
      if (lesson) {
        lesson.root.visible = !resultReady && !view.lessonComplete?.() && !controls.error &&
          (profile.landscape || !controls.notice);
        lesson.update(playback.state, hint?.shift, { deltaMS, reduced, fresh: view.revealObjectives,
          active: lesson.root.visible && !controls.busy && !playback.dragging && !!this.content.interactiveChildren &&
            this.content.isRenderable && !this.backgrounded && !this.adSuspended && !this.adRecoveryView,
          boosterArt: this.trayArt ?? this.campaignBoosterTextures });
      }
      hud.layout(profile.landscape, !!lesson?.root.visible);
      gift?.update(deltaMS, reduced, canPresentArrival(controls) && !controls.busy && !playback.dragging &&
        !this.backgrounded && !this.adSuspended && !this.adRecoveryView,
        { introActive: !!intro && !intro.root.destroyed, lessonActive: !!lesson?.root.visible,
          noticeActive: !!controls.notice, logo: hud.root.getChildByLabel('public-logo:horizontal') },
        profile, board, projection, hud.root.getChildByLabel('campaign-mascot'), tiles,
        column => hud.gestures?.react('pounce', column));
      if ((!resultReady || result) && lastAttempt === playback.state && (result || lastProjection === projection)
        && lastProfile === profile
        && lastControls?.busy === controls.busy && lastControls.error === controls.error
        && lastControls.notice === controls.notice && lastControls.unlocked === controls.unlocked
        && lastControls.coinBalance === controls.coinBalance
        && lastControls.wardrobeNew === controls.wardrobeNew
        && lastControls.wardrobeAvailable === controls.wardrobeAvailable
        && lastControls.boosterArriving === controls.boosterArriving && lastControls.stock === controls.stock) return;
      lastAttempt = playback.state;
      lastProfile = profile;
      lastControls = controls;
      lastProjection = projection;
      if (resultReady) {
        if (!result) {
          const won = lastAttempt.outcome.status === 'won';
          if (won) {
            this.campaignFooter(footer, view, controls, profile, guided, wallet, profile.landscape ? undefined : projection);
            freezeFooter(); frozenWin = true;
          } else for (const child of footer.removeChildren()) child.destroy({ children: true });
          result = new BaubleCampaignResult(lastAttempt, controls.clearReward, reduced, this.textResolution,
            portraits[resultCatTake(lastAttempt)], equipped, freshWin
              ? this.sound.duringCurrentPlayback(() => this.sound.campaignAccent('landing-key', () => !footer.destroyed))
              : undefined, preparedImpact, freshWin);
          fitResult();
          result.mount(won ? this.content.addChild(new Container({ label: 'campaign-result-host' })) : footer,
            reduced, won ? feedback?.takeWinRibbon() : undefined);
          this.positionAchievementEntry(profile);
          const accessibility = this.app.renderer.accessibility;
          if (accessibility && !accessibility.isActive) {
            accessibility.setAccessibilityEnabled(true);
            result.root.once('destroyed', () => accessibility.setAccessibilityEnabled(false));
          }
          this.styleCampaignTapHighlight();
        }
        result.setActions(controls, view, (label, run, bounds, parent, secondary) =>
          this.button(label, bounds.y, run, bounds, parent, undefined, false, secondary));
      } else {
        this.campaignFooter(footer, view, controls, profile, guided, wallet, profile.landscape ? undefined : projection);
      }
    }, this.art, new MatchScores(this.art?.skin, undefined, true, !!arrivals), BANDIT_CAMPAIGN_LAYOUT.board,
    this.campaignBoosterTextures, this.campaignLayer ?? undefined, arrivals, () => {
      const controls = view.controls();
      return (guided || playback.state.level === 21 && Object.values(playback.state.board.pieces).some(piece => piece.locked)) &&
        (!intro || intro.root.destroyed) && !view.lessonComplete?.() && !controls.busy && !controls.error &&
        !!this.content.interactiveChildren && this.content.isRenderable && !this.backgrounded && !this.adSuspended &&
        !this.adRecoveryView && !this.campaignOverlayModal && !playback.replaying && !playback.dragging &&
        playback.state.outcome.status === 'playing' ? playback.state : undefined;
    });
    if (arrivals) boardPlane.addChild(arrivals.root);
    if (feedback) this.content.addChild(feedback.hudFx);
    if (intro && !intro.root.destroyed) this.content.addChild(intro.root);
    this.content.addChild(footer);
    if (christmas) this.content.addChild(christmas.root);
    this.reflowCampaign = next => {
      profile = next;
      if (profile.landscape) finishIntro();
      boardPlane.position.set(profile.boardX, profile.boardY);
      boardPlane.scale.set(profile.boardScale);
      hud.layout(profile.landscape, !!lesson?.root.visible);
      lesson?.layout(profile.lesson, profile.landscape);
      if (frozenWin) {
        this.campaignFooter(footer, view, view.controls(), profile, guided, wallet, profile.landscape ? undefined : lastProjection);
        freezeFooter();
      }
      this.positionCampaignUtilities(footer, profile);
      fitResult();
      this.playView?.refreshLayout();
    };
    this.layout();
  }

  private campaignFooter(footer: Container, view: CampaignBoardView, controls: CampaignBoardControls, profile: CampaignLayout,
    guided: boolean, wallet: WalletMotion, projection?: BoardProjection): void {
    const existingMeter = !controls.error ? footer.getChildByLabel('campaign-coin-meter') as WalletCounter | null : null;
    if (existingMeter) footer.removeChild(existingMeter);
    for (const child of footer.removeChildren()) child.destroy({ children: true });
    const sidebar = footer;
    const notice = { ...LANDSCAPE_CAMPAIGN.notice,
      y: profile.lesson.y + profile.lesson.height + 4, width: Math.min(LANDSCAPE_CAMPAIGN.notice.width, profile.lesson.width) };
    const portraitOffset = profile.lesson.y - BANDIT_CAMPAIGN_LAYOUT.statusY;
    const statusY = profile.landscape ? (controls.error ? profile.lesson.y : notice.y) : BANDIT_CAMPAIGN_LAYOUT.statusY + portraitOffset;
    const controlsY = profile.landscape ? profile.lesson.y + 44 : BANDIT_CAMPAIGN_LAYOUT.controlsY + portraitOffset + (guided ? 22 : 0);
    const compact = profile.boardRect.width > (profile.landscape ? LANDSCAPE_CAMPAIGN.board.width : BANDIT_CAMPAIGN_LAYOUT.board.width);
    const noticeSize = compact ? 20 : 16;
    const boughNotice = (message: string, y: number, values?: Record<string, string>) => {
      const source = message.replace(/\bCross Key\b/g, 'Cross');
      const text = this.label(source, y, BANDIT_INK, noticeSize, sidebar, values);
      text.label = 'campaign-status-notice';
      text.style.fontFamily = gameLocale.fonts();
      text.style.fill = BANDIT_INK;
      return text;
    };
    const status = (message: string) => {
      const text = boughNotice(message, statusY);
      if (profile.landscape) {
        text.x = notice.x + notice.width / 2;
        text.style.wordWrapWidth = notice.width;
      }
      if (projection) text.style.wordWrapWidth = campaignUiX(projection, 366, statusY) - campaignUiX(projection, 24, statusY);
      if (gameLocale.language !== 'en') fitText(text, text.style.wordWrapWidth, 36);
    };
    const action = (label: string, x: number, width: number, run: () => void, secondary = false) => {
      const height = compact ? Math.min(76, profile.screen.height - controlsY - 5) : 48;
      return this.button(label, controlsY, run, { x, y: controlsY, width, height }, sidebar, undefined, false, secondary, projection);
    };
    if (controls.error) {
      status(controls.error);
      action('Retry save', profile.landscape ? notice.x : 35, profile.landscape ? notice.width : 320, view.retrySave);
    } else {
      const message = controls.busy ? (view.playback.replaying ? undefined : 'Saving campaign…') : controls.notice;
      const cueY = profile.landscape ? notice.y + notice.height / 2 : (guided ? 622 : 604) + portraitOffset;
      const cueX = profile.landscape ? notice.x + notice.width / 2 : 195;
      if (typeof message === 'object') {
        const { shortfall, item } = message;
        const name = item === 'Cross Key' ? 'Cross' : item;
        const localizedItem = gameLocale.text(name);
        const cue = boughNotice('{count} more needed for {item}.', cueY, { count: gameLocale.number(shortfall), item: localizedItem });
        cue.anchor.y = .5;
        cue.style.wordWrap = false;
        cue.x = cueX + (gameLocale.rtl ? -10 : 10);
        if (profile.landscape && cue.width > notice.width - 26) {
          cue.style.wordWrap = true;
          cue.style.wordWrapWidth = notice.width - 26;
        }
        fitText(cue, profile.landscape ? notice.width - 26 : 340, 32);
        const coin = footer.addChild(walletCoin());
        coin.position.set(cue.x + (gameLocale.rtl ? 1 : -1) * (cue.width / 2 + 12), cue.y);
        describeAmount(cue, gameLocale.text('Short by {amount} for {item}.', { amount: spokenCoins(shortfall), item: localizedItem }));
      } else if (message) {
        const cue = boughNotice(message, cueY);
        cue.x = cueX;
        cue.anchor.y = .5;
        cue.style.wordWrap = false;
        cue.style.lineHeight = noticeSize * (gameLocale.rtl || gameLocale.language === 'hi' ? 1.25 : 1);
        if (profile.landscape) {
          cue.style.wordWrap = true;
          cue.style.wordWrapWidth = notice.width;
        }
        fitText(cue, profile.landscape ? notice.width : 366, 34);
      }
      const meter = existingMeter ? sidebar.addChild(existingMeter) : campaignCoinMeter(sidebar, wallet, this.textResolution, profile.walletX, profile.walletY);
      meter.place(profile.walletX, profile.walletY);
      meter.sync();
      meter.visible = this.content.interactiveChildren !== false;
      campaignTopControls(sidebar, () => {
        this.playView?.cancelInput();
        view.pause();
      }, () => this.sound.enabled, () => this.sound.toggle(), !controls.busy,
      CAT_WARDROBE_ENABLED && controls.wardrobeAvailable && view.playback.state.outcome.status === 'playing' ? {
        hasNew: !!controls.wardrobeNew,
        open: () => {
          this.playView?.cancelInput();
          view.wardrobe();
        },
      } : undefined, profile.landscape);
      this.positionCampaignUtilities(sidebar, profile);
      campaignBoosterTray(footer, view, controls, this.trayArt ?? this.campaignBoosterTextures, this.textResolution,
        profile.tray, profile.landscape);
    }
  }

  private positionCampaignUtilities(footer: Container, profile: CampaignLayout): void {
    const utilities = footer.getChildByLabel('campaign-utilities');
    if (!utilities || !profile.landscape) return;
    const scale = this.content.scale.x;
    const hitBottom = LANDSCAPE_CAMPAIGN.utility.height + 5;
    utilities.position.set((14 - this.content.x) / scale,
      Math.max(LANDSCAPE_CAMPAIGN.utility.y, (this.viewport.height - 10 - this.content.y) / scale - hitBottom));
  }

  private wardrobeRouteButton(y: number, open: () => void, hasNew: boolean, parent = this.content): void {
    const button = this.button('Cat Wardrobe', y, open, undefined, parent, undefined, false, true);
    button.accessible = true;
    button.accessibleTitle = hasNew ? 'Cat Wardrobe, new items' : 'Cat Wardrobe';
    button.accessiblePointerEvents = 'none';
    if (hasNew) button.addChild(wardrobeNewBadge(289, 12));
  }

  private campaignLanguageButton(panel: Container, bounds: LayoutRect, redraw: () => void): void {
    const button = this.button('Language', bounds.y, () => {
      void Promise.all([preloadLocaleFont('hi'), preloadLocaleFont('ar')]).then(() => {
        if (button.destroyed || this.destroyed) return;
        const achievements = this.campaignAchievementView;
        this.campaignLanguagePicker(() => {
          const current = this.campaignAchievementView ?? achievements;
          redraw();
          // CampaignBoot still owns the original callbacks and toast clock.
          if (current) this.campaignAchievements(current.kind === 'button' && current.toast
            ? { ...current, toast: { ...current.toast, sound: false } } : current);
          this.app.render();
        });
      });
    }, bounds, panel, undefined, false, true);
  }

  private campaignLanguagePicker(back: () => void): void {
    const panel = this.openBoughRoute(392);
    this.languagePickerActive = true;
    panel.label = 'campaign-language-picker';
    this.boughTitle(panel, 'Language', 19, 34);
    const choices: [LanguagePreference, string][] = [['automatic', 'Automatic'], ...Object.entries(LANGUAGES) as [Language, string][]];
    for (const [index, [choice, name]] of choices.entries()) {
      const selected = gameLocale.preference === choice;
      const cell = index - 1;
      const bounds = index === 0 ? { x: 35, y: 69, width: 320, height: 54 }
        : { x: 35 + (cell % 2) * 165, y: 131 + Math.floor(cell / 2) * 62, width: 155, height: 54 };
      const choiceButton = this.button(name, bounds.y, () => {
        gameLocale.select(choice);
        back();
      }, bounds, panel, undefined, false, !selected);
      const caption = choiceButton.getChildByLabel('control-caption') as Text;
      caption.style.fontSize = 21;
      caption.style.fontFamily = choice === 'hi' ? [HINDI_FONT, ...gameLocale.fonts()] : choice === 'ar'
        ? [ARABIC_FONT, ...gameLocale.fonts()] : gameLocale.fonts();
      const gap = 7;
      let start = 10, end = bounds.width - 10;
      if (choice !== 'automatic') {
        caption.text = name;
        const flag = choiceButton.addChild(languageFlag(choice));
        const left = !gameLocale.rtl;
        flag.position.set(left ? 10 : bounds.width - 36, (bounds.height - 17) / 2);
        if (left) start = flag.x + flag.width + gap;
        else end = flag.x - gap;
      }
      if (selected) {
        const x = gameLocale.rtl ? 10 : bounds.width - 18;
        const check = choiceButton.addChild(new Graphics({ label: 'language-selected', eventMode: 'none' })
          .moveTo(x - 3, 27).lineTo(x + 2, 32).lineTo(x + 9, 21).stroke({ color: BANDIT_CREAM, width: 2.8, cap: 'round', join: 'round' }));
        const checkBounds = check.getLocalBounds();
        if (gameLocale.rtl) start = checkBounds.maxX + gap;
        else end = checkBounds.minX - gap;
        choiceButton.accessibleTitle = `${name}, ${gameLocale.text('Selected')}`;
      } else choiceButton.accessibleTitle = choice === 'automatic' ? gameLocale.text(name) : name;
      caption.x = (start + end) / 2;
      fitText(caption, end - start, bounds.height - 8);
    }
    this.button('Back', 321, back, undefined, panel, undefined, false, true);
    this.layout();
    const accessibility = this.app.renderer.accessibility;
    if (accessibility && !accessibility.isActive) {
      accessibility.setAccessibilityEnabled(true);
      panel.once('destroyed', () => accessibility.setAccessibilityEnabled(false));
    }
    this.styleCampaignTapHighlight();
    this.app.render();
  }

  campaignPause(resume: () => void, retry: () => void, menu?: () => void,
    wardrobe?: { open: () => void; hasNew: boolean }): void {
    this.boardWallet = undefined;
    this.pendingWalletCredit = undefined;
    const top = 88, step = 69;
    const languageY = top + 2 * step;
    const panel = this.openBoughRoute(languageY + 72);
    this.campaignPauseActive = true;
    this.boughTitle(panel, 'Paused', 28, 35);
    this.button('Resume', top, resume, undefined, panel);
    this.button('Retry attempt', top + step, retry, undefined, panel, undefined, false, true);
    this.campaignLanguageButton(panel, { x: 35, y: languageY, width: 320, height: 54 },
      () => this.campaignPause(resume, retry, menu, wardrobe));
    this.layout();
    this.app.render();
  }

  campaignMenu(progress: CampaignProgress, resume: () => void, wardrobe?: () => void): void {
    this.boardWallet = undefined;
    const credit = this.pendingWalletCredit?.to === progress.coinBalance ? this.pendingWalletCredit : undefined;
    this.pendingWalletCredit = undefined;
    this.sound.useCampaign();
    const wardrobeEntry = CAT_WARDROBE_ENABLED && wardrobe;
    const panel = this.openBoughRoute(wardrobeEntry ? 405 : 336, false);
    this.boughWordmark(panel, 16, 52, 'campaign-route-title');
    const wallet = panel.addChild(new WalletCounter(new WalletMotion(credit?.from ?? progress.coinBalance), {
      label: 'campaign-menu-balance', amountLabel: 'campaign-menu-wallet', size: 23, maxAmountWidth: 105,
      resolution: this.textResolution, deltaBelow: true, maxDeltaWidth: 105, activeLift: 13,
    }));
    wallet.place(115, 163);
    const advanceWallet = () => wallet.advance(this.app.ticker.deltaMS, this.reducedMotion);
    this.app.ticker.add(advanceWallet);
    wallet.once('destroyed', () => this.app.ticker.remove(advanceWallet));
    this.refreshAchievementWallet = coins => {
      wallet.setBalance(coins, this.reducedMotion);
    };
    this.refreshAchievementWallet(progress.coinBalance);
    this.campaignLanguageButton(panel, { x: 205, y: 138, width: 150, height: 52 },
      () => this.campaignMenu(progress, resume, wardrobe));
    this.button(progress.nextLevel === null ? 'Campaign Results' : 'Continue', 195, resume, undefined, panel);
    if (wardrobeEntry) this.wardrobeRouteButton(264, wardrobeEntry, progress.wardrobe.unseen.length > 0, panel);
    this.achievementMenuActionY = wardrobeEntry ? 333 : 264;
    this.layout();
  }

  campaignWardrobe(session: CampaignSession, back: () => void, onSaveState?: (pending: boolean) => void): void {
    if (!CAT_WARDROBE_ENABLED) return;
    this.clearCampaignOverlay();
    const wardrobe = new BaubleWardrobe(session, this.art!, (snapshot, pending) => {
      this.refreshAchievementWallet?.(snapshot.progress.coinBalance);
      onSaveState?.(pending);
    }, back, this.reducedMotion, this.textResolution);
    this.mountCampaignOverlay(wardrobe.root, true, ms => wardrobe.update(ms));
    wardrobe.acknowledgeVisit();
  }

  campaignEnd(back: () => void): void {
    this.resetScreen();
    const backdrop = this.content.addChild(new CampaignFinaleBackdrop(this.boughShellTextures));
    const panel = this.content.addChild(new Container({ label: 'bough-shell-panel' }));
    this.boughRoute = { panel, backdrop, height: CAMPAIGN_FINALE_PANEL_HEIGHT };
    const plate = panel.addChild(new Graphics({ label: 'dialog-fill', eventMode: 'none' }));
    boughShellPanel(plate, { x: 14, y: 0, width: 362, height: CAMPAIGN_FINALE_PANEL_HEIGHT });
    this.boughTitle(panel, 'Campaign complete!', 22, 34);
    const count = this.label(gameLocale.digits(LAST_CAMPAIGN_LEVEL), 69, BANDIT_INK, 68, panel);
    count.label = 'campaign-finale-level-count';
    count.style.fontWeight = '700';
    count.style.lineHeight = 68;
    const seal = panel.addChild(new Graphics({ label: 'campaign-finale-gold-details', eventMode: 'none' }));
    for (const x of [115, 275]) {
      seal.poly([x, 103, x + 3, 110, x + 9, 113, x + 3, 116, x, 123, x - 3, 116, x - 9, 113, x - 3, 110])
        .fill(0xd9ab61);
    }
    const subtitle = this.label('levels cleared', 160, BANDIT_INK, 23, panel);
    subtitle.label = 'campaign-finale-summary';
    this.button('Back to menu', 198, back, undefined, panel);
    this.achievementMenuActionY = 267;
    this.layout();
    const accessibility = this.app.renderer.accessibility;
    if (accessibility && !accessibility.isActive) {
      accessibility.setAccessibilityEnabled(true);
      panel.once('destroyed', () => accessibility.setAccessibilityEnabled(false));
    }
    this.styleCampaignTapHighlight();
    this.app.render();
    // Fetch the final illustration only when the player reaches this route.
    // The title and actions are immediately available, even if art is slow.
    void loadCampaignFinaleArt().then(texture => {
      if (backdrop.destroyed) return;
      backdrop.setFinaleArt(texture);
      this.layout();
      this.app.render();
    }).catch(() => undefined);
  }

  campaignAchievements(view: CampaignAchievementView): void {
    this.campaignAchievementView = view;
    if (this.languagePickerActive || this.campaignPauseActive) return;
    if (view.kind === 'book') {
      this.boardWallet?.set(view.balance, this.reducedMotion, false);
      this.refreshAchievementWallet?.(view.balance);
      if (this.achievementBook) {
        this.achievementBook.updateBook(view);
        return;
      }
    }
    this.clearCampaignOverlay();
    const modal = view.kind !== 'button';
    const ui: BaubleAchievements = new BaubleAchievements(view, () => this.textResolution, this.achievementMenuActionY, this.reducedMotion,
      () => this.sound.campaignAccent('landing-key', () => !ui.root.destroyed),
      this.art && (view.kind === 'book' || view.toast) ? baubleGoalTexture(this.art, 'stars') : undefined);
    if (modal) this.achievementBook = ui;
    if (view.kind === 'button' && view.toast?.sound) this.sound.campaignCue('objective', () => !ui.root.destroyed);
    this.mountCampaignOverlay(ui.root, modal, view.kind === 'book' || view.toast ? ms => ui.update(ms) : undefined);
  }

  private mountCampaignOverlay(layer: Container, modal: boolean, update?: (ms: number) => void): void {
    this.campaignOverlay = layer;
    this.campaignOverlayModal = modal;
    if (this.facebookInputSuspended) layer.interactiveChildren = false;
    this.content.interactiveChildren = !modal;
    this.content.accessibleChildren = !modal;
    if (modal) {
      this.playView?.cancelInput();
      this.interruptCampaignIdle?.();
      const accessibility = this.app.renderer.accessibility;
      if (accessibility && !accessibility.isActive) {
        accessibility.setAccessibilityEnabled(true);
        layer.once('destroyed', () => accessibility.setAccessibilityEnabled(false));
      }
      this.styleCampaignTapHighlight();
    }
    const meter = this.content.getChildByLabel('campaign-coin-meter', true);
    if (meter) meter.visible = !modal;
    const gestureTarget = layer.getChildByLabel('control:Achievements') ?? layer;
    gestureTarget.on('pointerdowncapture', this.unlockSound);
    gestureTarget.on('pointerupcapture', this.unlockSound);
    this.app.stage.addChild(layer);
    if (this.facebookReturnView) this.app.stage.setChildIndex(this.facebookReturnView, this.app.stage.children.length - 1);
    if (update) {
      const advance = () => update(this.app.ticker.deltaMS);
      this.app.ticker.add(advance);
      layer.once('destroyed', () => this.app.ticker.remove(advance));
    }
    this.layout();
    // Pixi's event boundary uses the last rendered world transforms. Publish
    // the new overlay geometry before another pointer event can hit it.
    this.app.render();
  }

  private clearCampaignOverlay(): void {
    if (!this.campaignOverlay) return;
    this.campaignHud?.setAchievementToastVisible(false);
    this.campaignOverlay.destroy({ children: true });
    this.campaignOverlay = undefined;
    this.campaignOverlayModal = false;
    this.achievementBook = undefined;
    this.content.interactiveChildren = true;
    this.content.accessibleChildren = true;
  }

  board(session: PlaySession, back: () => void, restart: () => void, openPause: (mode?: PauseMode) => void, replaySameSeed?: () => void, leaderboardData?: { records?: PersonalRecordsStore; leaderboards?: Leaderboards; name?: string }): void {
    this.leaderboardData = leaderboardData;
    const saved = this.pausedScores;
    this.pausedScores = undefined;
    const scores = saved?.session === session && saved.skin === this.art?.skin ? saved.scores : undefined;
    if (saved && !scores) saved.scores.destroy();
    this.boardSession = session;
    this.screen('Slide to match', 'Drag a row or column. Connect 3+.', false);
    this.unobserveSound = session.observePlayback({ advance: () => {}, clear: (_board, event) => this.sound.clear(event, () => session.frame.transition?.event === event), lock: (board, event) => this.sound.lock(board, event, () => session.frame.transition?.event === event), levelUp: frame => this.sound.levelUp(() => session.frame.levelUp === frame), blocked: (_reaction, current) => this.sound.blocked(current), starCollect: current => this.sound.starCollect(current) });
    const adStatus = () => session.fullscreenPending ? 'Ad in progress…' : session.reentryMovesRemaining > 0
      ? session.reentryMovesRemaining + ' moves: no new ice · free Hint' : '';
    const progression=this.progressionHud=new ProgressionHud(session,this.soft,this.bandit);
    if (this.bandit && this.art) {
      const hud = new BaubleBanditHud(session, this.art, this.brandArt);
      this.content.addChild(hud.root);
      const { menu, sound } = BANDIT_LAYOUT.controls;
      this.button('Menu', menu.y, () => openPause('menu'), menu);
      const soundLabel = () => this.sound.enabled ? 'Sound on' : 'Sound off';
      const soundButton = this.button(soundLabel(), sound.y, () => {
        this.sound.toggle();
        soundText.text = soundLabel(); soundButton.label = 'control:' + soundText.text;
      }, sound);
      const soundText = soundButton.getChildByLabel('control-caption') as Text;
      let overlay: Container | undefined;
      this.playView = new PixiBoard(this.app, this.content, session, () => {
        hud.update();
        if (overlay && !session.state.gameOver) { overlay.destroy({ children: true }); overlay = undefined; }
        if (session.gameOverReady && !overlay) overlay = this.endGame(session, restart);
        if (overlay) this.updateEndGame(overlay, session);
      }, this.art, scores);
      this.content.addChild(progression.effects); if (overlay) this.content.addChild(overlay);
      this.layout(); return;
    }
    if (this.soft && this.art) {
      const hud = this.warmHud = new WarmMorningHud(session, this.art, this.sound, () => openPause('menu'), this.brandArt);
      this.content.addChild(hud.root,progression.root);
      if (import.meta.env.DEV) this.button('End game (test)', 108, () => session.debugEndGame(), { x: 130, y: 54, width: 130, height: 44 });
      const benefit = this.label('', 660, this.hudInk, 13, this.content); benefit.label = 'ad-reentry-status'; benefit.eventMode = 'none';
      let overlay: Container | undefined;
      this.playView = new PixiBoard(this.app, this.content, session, () => {
        hud.update(); benefit.text = adStatus(); benefit.visible = !!benefit.text && !session.state.gameOver;
        if (overlay && !session.state.gameOver) { overlay.destroy({ children: true }); overlay = undefined; }
        if (session.gameOverReady && !overlay) overlay = this.endGame(session, restart);
        if (overlay) this.updateEndGame(overlay, session);
      }, this.art, scores);
      this.content.addChild(progression.effects);if(overlay)this.content.addChild(overlay);
      this.layout(); return;
    }
    if (this.art) {
      const plaque = this.art.slice('score_panel_frosted_9s', 148, 64);
      plaque.position.set(121, 48); this.content.addChild(plaque);
    }
    const score = this.scoreHud = new ScoreHud(session); this.content.addChild(score.root);
    this.content.addChild(progression.root);
    const toast = new Container(); toast.label = 'gameplay-notice';
    toast.position.set(GAME_LAYOUT.notice.x, GAME_LAYOUT.notice.y); toast.eventMode = 'none';
    if (this.art) toast.addChild(this.art.slice('toast_frosted_9s', GAME_LAYOUT.notice.width, GAME_LAYOUT.notice.height));
    else toast.addChild(new Graphics().roundRect(0, 0, GAME_LAYOUT.notice.width, GAME_LAYOUT.notice.height, 8).fill(0x082c41));
    const notice = this.label('', 3, this.hudInk, 15, toast); notice.x = 160; notice.style.wordWrap = false;
    this.content.addChild(toast);
    this.button('Pause', GAME_LAYOUT.controls.pause.y, () => openPause('pause'), GAME_LAYOUT.controls.pause, this.content, 'pause', true);
    if (import.meta.env.DEV) this.button('End game (test)', 108, () => session.debugEndGame(), { x: 130, y: 54, width: 130, height: 44 });
    this.button(replaySameSeed ? 'Restart same seed' : 'New Game', GAME_LAYOUT.controls.restart.y, replaySameSeed ?? restart, GAME_LAYOUT.controls.restart, this.content, 'restart');
    this.button('‹ Menu', GAME_LAYOUT.controls.menu.y, back, GAME_LAYOUT.controls.menu, this.content, 'back', true);
    let overlay: Container | undefined;
    this.playView = new PixiBoard(this.app, this.content, session, () => {
      const hud = gameplayHud(session);
      progression.update();
      score.update(); notice.text = adStatus() || session.feedback.find(feedback=>feedback.kind==='blocked'||feedback.kind==='lock')?.text || hud.scoreFeedback; toast.visible = notice.text.length > 0;
      if (overlay && !session.state.gameOver) { overlay.destroy({ children: true }); overlay = undefined; }
      if (hud.gameOver && !overlay) {
        overlay = this.endGame(session, restart);
      }
      if (overlay) this.updateEndGame(overlay, session);
    }, this.art, scores);
    this.content.addChild(progression.effects);if(overlay)this.content.addChild(overlay);
    this.layout();
  }
  paused(resume: () => void, newGame?: () => void, privacy?: () => void, leaderboard?: () => void, mode: PauseMode = 'menu', purchase?: () => void): void {
    if (this.playView && this.boardSession) this.pausedScores = { scores: this.playView.detachScores(), skin: this.art?.skin, session: this.boardSession };
    if (this.pausedScores && this.pausedScores.skin !== this.art?.skin) { this.pausedScores.scores.destroy(); this.pausedScores = undefined; }
    this.screen(mode === 'menu' && (this.soft || this.bandit) ? 'Menu' : 'Paused', mode === 'menu' && !this.soft && !this.bandit ? 'Continue when you are ready.' : '', true, true);
    if (mode === 'menu' && this.bandit && this.art) {
      const cat = this.art.sprite('companion_bandit', 83, 67.6);
      cat.position.set(195, 188); this.content.addChild(cat);
    }
    this.button('Resume', 300, resume);
    if (mode === 'pause') return;
    if (purchase) this.button('Remove Interstitials', 230, purchase);
    if (this.features.skinSelection) {
      if (this.penguinArt) this.skinButton(370, () => this.paused(resume, newGame, privacy, leaderboard, mode, purchase));
    } else if (newGame) this.button('New Game', 370, newGame);
    if (leaderboard) this.button('Leaderboard', 510, leaderboard);
    if (this.features.privacy && privacy) this.button('Privacy', 440, privacy);
  }
  removeInterstitials(view: PurchaseView, back: () => void, action?: () => void): void {
    const detail = view.state === 'owned' ? 'Owned. Interstitial ads are off.'
      : view.state === 'available' ? 'Remove interstitial ads permanently. Rewarded ads remain optional.'
      : view.state === 'checkout' ? 'Checking purchase…'
      : view.state === 'checking' ? 'Checking ownership…'
      : view.state === 'pending' ? 'Purchase status is pending. Check again before buying.'
      : 'Purchase is currently unavailable.';
    this.screen('Remove Interstitials', detail, true, true);
    if (view.message) this.label(view.message, 270, this.hudInk, 15);
    if (action && view.state === 'available' && view.price) this.button('Buy · ' + view.price, 320, action);
    if (action && (view.state === 'unavailable' || view.state === 'pending')) this.button('Check again', 320, action);
    this.button('Back', 440, back);
  }
  private endGame(session: PlaySession, restart: () => void): Container {
    const overlay = new Container();
    overlay.label = 'end-game-results';
    const result = session.results!;
    const screen=this.soft?WARM_LAYOUT.screen:LOGICAL_SCREEN;
    overlay.eventMode = 'static'; overlay.hitArea = new Rectangle(0, 0, screen.width, screen.height);
    overlay.addChild(new Graphics().rect(0, 0, screen.width, screen.height).fill({
      color: this.bandit ? BANDIT_PAPER : this.soft ? 0xfff3e9 : 0x041c2b, alpha: this.bandit || this.soft ? 0.8 : 0.75,
    }));
    if(this.brandArt && !this.bandit)overlay.addChild(this.brandArt.logo('horizontal',195,110,260,42));
    this.panel(overlay, { x: 18, y: 42, width: 354, height: 625 });
    if(this.brandArt && this.bandit)overlay.addChild(this.brandArt.logo('horizontal',195,79,253,38));
    const score = this.label(`Score ${result.score}`, 112, 0xf6d779, 32, overlay); score.label = 'result-score-value';
    this.resultStatistic(overlay, 'level', 'Level ', String(result.maxLevel), 115);
    this.resultStatistic(overlay, 'combo', 'Max combo ', result.maxCombo ? `${result.maxCombo}×` : '—', 265);
    const companion = this.resultCompanion(overlay);
    const { personal, friends } = this.scoreTabs(overlay);
    const message = this.label(session.continueMessage || (result.continued ? 'Continue already used' : ''), 500, 0xb8c7d5, 14, overlay);
    message.label = 'continue-status';
    if (session.continueAvailable) {
      this.button('Continue · Watch ad', 535, () => {
        void session.requestContinue().then(() => {
          if (!overlay.destroyed) message.text = session.continueMessage;
        });
        message.text = session.continueMessage;
      }, { x: 45, y: 535, width: 300, height: 42 }, overlay, 'play');
    }
    this.button('Restart', 590, restart, { x: 45, y: 590, width: 300, height: 42 }, overlay);
    void this.loadLeaderboards(session, result, personal, friends, companion);
    this.content.addChild(overlay); return overlay;
  }
  private scoreTabs(overlay: Container): { personal: Container; friends: Container } {
    const personal = new Container(); personal.label = 'leaderboard-personal'; personal.position.set(48, 285); overlay.addChild(personal);
    const friends = new Container(); friends.label = 'leaderboard-friends'; friends.position.set(48, 285); friends.visible = false; overlay.addChild(friends);
    this.resultScoreRows(personal, [], 'Loading…'); this.resultScoreRows(friends, [], 'Unavailable');
    const personalTab = this.button('Personal', 232, () => { personal.visible = true; friends.visible = false; personalTab.alpha = 1; friendsTab.alpha = .55; }, { x: 45, y: 232, width: 145, height: 38 }, overlay);
    const friendsTab = this.button('Friends', 232, () => { personal.visible = false; friends.visible = true; personalTab.alpha = .55; friendsTab.alpha = 1; }, { x: 200, y: 232, width: 145, height: 38 }, overlay);
    friendsTab.alpha = .55;
    return { personal, friends };
  }
  leaderboard(session: PlaySession, back: () => void, data: { records?: PersonalRecordsStore; leaderboards?: Leaderboards; name?: string }): void {
    this.screen('Leaderboard', '', true, true);
    const view = new Container(); view.label = 'pause-leaderboard'; this.content.addChild(view);
    const { personal, friends } = this.scoreTabs(view);
    this.button('Return', 510, back, undefined, view);
    void this.browseLeaderboards(session.runId, data, personal, friends);
    this.layout();
  }
  private personalScoreRows(runs: readonly import('../platform/PersonalRecords').RunSummary[], currentRun?: string): { rank: number; score: number; current: boolean }[] {
    return [...runs].sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt || a.runId.localeCompare(b.runId))
      .map((run, index) => ({ rank: index + 1, score: run.score, current: run.runId === currentRun }));
  }
  private friendEntries(entries: readonly LeaderboardEntry[], own: LeaderboardEntry | null): LeaderboardEntry[] {
    const rows = [...entries];
    if (own && !entries.some(entry => entry.playerId !== null && entry.playerId === own.playerId)) rows.push(own);
    return rows.sort((a, b) => a.rank - b.rank);
  }
  private async browseLeaderboards(runId: string, data: { records?: PersonalRecordsStore; leaderboards?: Leaderboards; name?: string }, personal: Container, friends: Container): Promise<void> {
    const personalRead = async () => {
      try {
        if (!data.records) { this.resultScoreRows(personal, [], 'Unavailable'); return; }
        const saved = await data.records.load();
        if (personal.destroyed) return;
        this.resultScoreRows(personal, this.personalScoreRows(saved.records.recentRuns.filter(run => run.runId !== runId)), 'No scores yet');
      } catch { this.resultScoreRows(personal, [], 'Scores unavailable'); }
    };
    const friendsRead = async () => {
      try {
        if (!data.leaderboards || !data.name) return;
        this.resultScoreRows(friends, [], 'Loading...');
        const entries = await data.leaderboards.entries(data.name, 'connected', 8, 0);
        if (friends.destroyed) return;
        const own = await data.leaderboards.playerEntry(data.name);
        if (friends.destroyed) return;
        const rows = this.friendEntries(entries, own).filter(entry => {
          try { return JSON.parse(entry.extraData ?? 'null')?.runId !== runId; } catch { return true; }
        });
        this.resultScoreRows(friends, rows.map(entry => ({ rank: entry.rank, score: entry.score })), 'No scores yet');
      } catch { this.resultScoreRows(friends, [], 'Friends unavailable'); }
    };
    await Promise.all([personalRead(), friendsRead()]);
  }
  private resultStatistic(overlay: Container, kind: 'level' | 'combo', title: string, number: string, x: number): void {
    const group = new Container(); group.position.set(x, 164); overlay.addChild(group);
    const caption = this.label(title, 0, this.hudInk, 19, group); caption.anchor.set(0); caption.x = 0; caption.style.wordWrap = false;
    const value = this.label(number, 0, this.hudInk, 19, group); value.anchor.set(0); value.x = caption.width; value.style.wordWrap = false;
    value.label = `result-${kind}-value`;
    group.pivot.x = (caption.width + value.width) / 2;
  }
  private resultCompanion(overlay: Container): Container {
    const companion = new Container(); companion.label = 'results-companion'; companion.position.set(275, 414); companion.eventMode = 'none';
    if (this.art?.manifest.assets.some(asset => asset.id === 'companion_warm')) {
      const icon = this.art.sprite('companion_warm', 96, 96); icon.y = 16; companion.addChild(icon);
    }
    if (this.bandit && this.art) {
      const icon = this.art.sprite('companion_bandit', 112, 91.25); icon.y = 15; companion.addChild(icon);
    }
    const speech = this.soft || this.bandit ? 0xffe6bb : 0x244c5c;
    companion.addChild(new Graphics().roundRect(-68, -120, 136, 72, 14).fill(speech)
      .moveTo(-15, -48).lineTo(-4, -36).lineTo(7, -48).fill(speech));
    const caption = this.label('Nice run!\nReady for another?', -108, this.hudInk, 14, companion);
    caption.label = 'results-companion-message'; caption.x = 0; caption.style.wordWrapWidth = 120;
    overlay.addChild(companion); return companion;
  }
  private resultScoreRows(parent: Container, rows: readonly { rank: number; score: number; current?: boolean }[], empty: string): void {
    if (parent.destroyed) return;
    for (const child of parent.removeChildren()) child.destroy({ children: true });
    const add = (value: string, index: number, current = false) => {
      const row = this.label(value, index * 20, this.hudInk, 16, parent);
      row.anchor.set(0, 0); row.x = 8; row.style.wordWrap = false;
      row.label = current ? 'leaderboard-current-score' : 'leaderboard-score';
      // Explicitly set after label(): Warm's default ink mapping must not erase highlighting.
      if (current) { row.style.fill = this.bandit ? 0x965320 : this.soft ? 0xb85b14 : 0xffd36a; row.style.fontWeight = '700'; }
      if (row.width > 142) row.scale.set(142 / row.width);
    };
    if (!rows.length) add(empty, 0);
    else rows.slice(0, 10).forEach((row, index) => add(`${row.rank}.  ${row.score.toLocaleString()}`, index, row.current));
    parent.x = 48; parent.pivot.x = 0;
  }
  private async loadLeaderboards(session: PlaySession, result: { runId: string; score: number; maxLevel: number; maxCombo: number }, personal: Container, friends: Container, companion: Container): Promise<void> {
    const data = this.leaderboardData;
    if (!data) { this.resultScoreRows(personal, [], 'Unavailable'); return; }
    try {
      const prior = data.records ? await data.records.load() : undefined;
      if (personal.destroyed) return;
      const baseline = this.resultBests.get(session) ?? prior?.records;
      if (baseline) this.resultBests.set(session, { bestScore: baseline.bestScore, highestLevel: baseline.highestLevel, maxCombo: baseline.maxCombo });
      const newScore = !!baseline && result.score > baseline.bestScore;
      const newLevel = !!baseline && result.maxLevel > baseline.highestLevel;
      const newCombo = !!baseline && result.maxCombo > baseline.maxCombo;
      const saved = data.records ? await data.records.recordRun({ ...result, updatedAt: Date.now() }) : undefined;
      if (personal.destroyed) return;
      if (saved) {
        this.resultScoreRows(personal, this.personalScoreRows(saved.records.recentRuns, result.runId), 'No scores yet');
        const overlay = personal.parent!;
        for (const [kind, improved] of [['score', newScore], ['level', newLevel], ['combo', newCombo]] as const) {
          if (!improved) continue;
          const value = overlay.getChildByLabel(`result-${kind}-value`, true);
          if (value instanceof Text) { value.style.fill = this.bandit ? 0x965320 : this.soft ? 0xb85b14 : 0xffd36a; value.style.fontWeight = '700'; }
        }
        const message = companion.getChildByLabel('results-companion-message') as Text;
        message.text = newScore ? 'New Best Score!' : newLevel ? 'New Best Level!' : newCombo ? 'New Best Combo!' : 'Nice run!\nReady for another?';
        const icon = companion.getChildByLabel('companion_warm');
        if (icon && (newScore || newLevel || newCombo)) this.resultDances.set(overlay, { startedAt: session.activeMilliseconds, view: icon, scaleX: icon.scale.x, scaleY: icon.scale.y });
      }
    } catch { this.resultScoreRows(personal, [], 'Scores unavailable'); }
    try {
      if (data.leaderboards && data.name) {
        await data.leaderboards.submitScore(data.name, result.score, result.runId);
        const entries = await data.leaderboards.entries(data.name, 'connected', 8, 0);
        const current = await data.leaderboards.playerEntry(data.name);
        if (friends.destroyed) return;
        const rows = this.friendEntries(entries, current);
        this.resultScoreRows(friends, rows.map(entry => ({ rank: entry.rank, score: entry.score, current: !!current?.playerId && entry.playerId === current.playerId && entry.score === result.score })), 'No scores yet');
      }
    } catch { this.resultScoreRows(friends, [], 'Friends unavailable'); }
  }
  private updateEndGame(overlay: Container, session: PlaySession): void {
    const dance = this.resultDances.get(overlay);
    if (dance) {
      const age = this.reducedMotion ? 0 : (session.activeMilliseconds - dance.startedAt) % (COMPANION_DANCE_MS + 900);
      const pose = companionDance(age);
      dance.view.position.set(pose.x * 96 / 256, 16 + pose.y * 96 / 256);
      dance.view.scale.set(dance.scaleX * pose.scaleX, dance.scaleY * pose.scaleY);
      dance.view.rotation = pose.rotation;
    }
    const message = overlay.getChildByLabel('continue-status');
    if (message instanceof Text && session.continueMessage) message.text = session.continueMessage;
    const button = overlay.getChildByLabel('control:Continue · Watch ad');
    if (button) { button.eventMode = session.continuePending ? 'none' : 'static'; button.alpha = session.continuePending ? .6 : 1; }
  }
  destroy(): void {
    this.clearCampaignOverlay();
    this.facebookReturnView?.destroy({ children: true });
    this.stopLoading();
    this.unobserveSound?.(); this.unobserveSound = undefined;
    this.scoreHud?.destroy();this.scoreHud=undefined;
    this.progressionHud?.destroy();this.progressionHud=undefined;
    this.warmHud?.destroy(); this.warmHud = undefined; this.sound.destroy();
    this.destroyed = true; this.pausedScores?.scores.destroy(); this.pausedScores = undefined;
    this.playView?.destroy(); this.campaignLayer?.destroy(); this.app.renderer.off('resize', this.resized);
    if (this.trayArt) for (const texture of Object.values(this.trayArt)) texture.destroy();
    this.app.renderer.runners?.resolutionChange.remove(this);
    this.content.destroy({ children: true }); this.bubbleArt?.destroy(); this.softArt?.destroy(); this.banditArt?.destroy(); this.brandArt?.destroy();
  }
}
