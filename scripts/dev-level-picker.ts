import { AccessibilitySystem, accessibilityTarget, Application, Container, extensions } from 'pixi.js';
import { bindBrowserLifecycle } from '../src/application/browserLifecycle';
import { CampaignBoot, type CampaignShell } from '../src/application/CampaignBoot';
import { CampaignSession, type CampaignAction } from '../src/application/CampaignSession';
import { withRetryGift } from '../src/application/CampaignRetryGift';
import { awardCampaignAchievements, decodeCampaignSave, emptyCampaignSave, type CampaignSave } from '../src/application/CampaignProgress';
import { attemptCampaignShift, CAMPAIGN_LEVELS, createCampaignAttempt, DEFAULT_COLORS, type CampaignLevelId, type Piece, type Shift } from '../src/domain';
import { campaignAttemptRevision, LEGACY_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { BANDIT_PAPER } from '../src/presentation/BaubleBanditLayout';
import { PixiShell } from '../src/presentation/PixiShell';
import { loadCampaignBoosterArt } from '../src/presentation/BaubleCampaignBoosterArt';
import { BAKED_CAMPAIGN_MATERIALS, loadBaubleBanditArt } from '../src/presentation/BaubleBanditArt';

export const pickerLevels = (Object.keys(CAMPAIGN_LEVELS).map(Number) as CampaignLevelId[]).map(level => ({
  level,
  hasStars: CAMPAIGN_LEVELS[level].goals.some(goal => goal.kind === 'stars'),
}));

export function selectedPracticeLevel(search: string): CampaignLevelId | undefined {
  if (!search) return pickerLevels[0]?.level;
  const params = new URLSearchParams(search);
  const value = params.get('level');
  if (params.size !== 1 || value === null || !/^[1-9][0-9]*$/.test(value)) return undefined;
  return pickerLevels.find(({ level }) => String(level) === value)?.level;
}

// Prefixes start from the authored opening and use exactly the same resolver as a live swipe.
const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });
const effectReviews = {
  bell: { level: 3, prefix: [row(1, -1)] },
  cross: { level: 6, prefix: [row(3, -1)] },
  swirl: { level: 8, prefix: [row(2, -1), row(2, -1)] },
  chain: { level: 9, prefix: [column(2, 1), row(2, -1)] },
  star: { level: 35, prefix: [] },
  ice: { level: 21, prefix: [] },
  cascade: { level: 10, prefix: [] },
  'near-miss': { level: 2, prefix: [row(0, 1), row(2, -1), row(3, -1), row(4, -1)] },
  'last-move': { level: 1, prefix: [column(3, 2), column(0, 2), column(2, 1)] },
  win: { level: 1, prefix: [row(2, 1)] },
  loss: { level: 66, prefix: [row(2, 1)] },
} as const satisfies Record<string, { level: CampaignLevelId; prefix: readonly Shift[] }>;

const uiJourneys = {
  'ui-loading': { level: 8, title: 'Loading', action: 'Wait six seconds for Level 8.' },
  'ui-menu': { level: 8, title: 'Main menu', action: 'Choose Continue to resume Level 8.' },
  'ui-pause': { level: 8, title: 'Pause and sound', action: 'Resume, toggle Sound on the board, then open Pause again.' },
  'ui-achievements': { level: 25, title: 'Achievement book', action: 'Claim the Level 25 tier. Check its claimed state and wallet.' },
  'ui-toast': { level: 21, title: 'Achievement toast', action: 'Swipe (2,3) → (2,2) left. Wait for Icebreaker, then open Achievements to claim.' },
  'ui-repeat-win': { level: 1, title: 'Repeat win', action: 'Swipe (1,1) → (1,2) right. Inspect the repeat result and balance.' },
  'ui-loss-moves': { level: 3, title: 'Out of moves', action: 'Swipe (2,3) → (2,4) right, then choose Retry.' },
  'ui-loss': { level: 66, title: 'No matches', action: 'Choose Retry to play the Level 66 opening.' },
  'ui-gift': { level: 66, title: 'Third loss and free booster', action: 'Swipe (2,3) → (2,4) right, then Retry. Inspect the free booster and wallet.' },
  'ui-finale': { level: 200, title: 'Final level and results', action: 'Swipe (2,3) → (2,4) right, then choose Results to see Campaign complete.' },
  'ui-complete': { level: 200, title: 'Campaign complete', action: 'Choose Back to menu, then Campaign Results to return.' },
  'ui-storage': { level: 8, title: 'Storage retry', action: 'Choose Retry to open Level 8.' },
  'ui-save-retry': { level: 1, title: 'Retry a winning save', action: 'Swipe (1,1) → (1,2) right, then Retry save. Inspect the single first-clear reward.' },
  'ui-shop': { level: 8, title: 'Priced boosters', action: 'Tap a priced booster. Watch the debit, flight and placement.' },
  'ui-stocked': { level: 8, title: 'Stocked booster', action: 'Tap Blast Bell. Stock decreases without a coin debit.' },
  'ui-shortfall': { level: 8, title: 'Insufficient coins', action: 'Tap the 150-coin Blast Bell to see the 10-coin shortfall.' },
  'ui-locked': { level: 1, title: 'First lesson and locked controls', action: 'Follow the two rightward lesson swipes. Inspect the locked booster tray.' },
} as const;

type UiJourney = keyof typeof uiJourneys;
type EffectReview = keyof typeof effectReviews;
type ReviewMode = 'level' | 'pieces' | EffectReview | 'ui' | UiJourney;

function isUiJourney(value: string | null | undefined): value is UiJourney {
  return !!value && Object.hasOwn(uiJourneys, value);
}

function isEffectReview(value: string | null | undefined): value is EffectReview {
  return !!value && Object.hasOwn(effectReviews, value);
}

export function pickerSelection(search: string): { level: CampaignLevelId; review?: ReviewMode } | undefined {
  const params = new URLSearchParams(search);
  if (!params.has('review')) {
    const level = selectedPracticeLevel(search);
    return level && { level };
  }
  const review = params.get('review');
  if (params.size === 1 && review === 'ui') return { level: 1, review };
  if (params.size === 1 && isUiJourney(review)) return { level: uiJourneys[review].level, review };
  if (params.size === 1 && isEffectReview(review)) return { level: effectReviews[review].level, review };
  if (review === 'pieces' && params.size === 1) return { level: 40, review: 'pieces' };
  if (params.get('review') !== '1' || params.size !== 2 || !params.has('level')) return undefined;
  params.delete('review');
  const level = selectedPracticeLevel(params.toString());
  return level && { level, review: 'level' };
}

function piecesReviewAttempt() {
  const state = createCampaignAttempt(40);
  // Each 3×3 quadrant contains the full palette in one finish. Shift column 4 up one
  // to complete the red run on row 2 (zero-based).
  const rows = ['812612', '345345', '670078', '012102', '345345', '678678'];
  const pieces: Record<string, Piece> = {};
  for (const [index, id] of state.board.cells.entries()) {
    const row = Math.floor(index / 6), col = index % 6;
    const booster = ([undefined, 'bomb', 'crossburst', 'color-sweep'] as const)[(row >= 3 ? 2 : 0) + (col >= 3 ? 1 : 0)];
    const original = state.board.pieces[id!];
    pieces[original.id] = { id: original.id, kind: 'base', footprint: original.footprint, color: DEFAULT_COLORS[Number(rows[row][col])],
      booster, starred: index === 1, locked: index === 0 };
  }
  return { ...state, board: { ...state.board, pieces } };
}

export function piecesReviewRetry(attempt: NonNullable<CampaignSave['attempt']>) {
  const { openingGift, ...rest } = attempt;
  const state = piecesReviewAttempt();
  if (!openingGift) return { ...rest, state };
  const rerolled = withRetryGift(state, attempt.id);
  return { ...rest, state: rerolled.state, ...(rerolled.gift ? { openingGift: rerolled.gift } : {}) };
}

function reviewCheckpoint(attempt: NonNullable<CampaignSave['attempt']>, review?: ReviewMode) {
  if (review === 'pieces') return piecesReviewRetry(attempt);
  if (!isEffectReview(review)) return attempt;
  const prefix = effectReviews[review].prefix;
  let state = attempt.state;
  for (const shift of prefix) {
    const move = attemptCampaignShift(state, shift);
    if (!move.accepted || move.state.outcome.status !== 'playing') {
      // An earned gift may change an intermediate clear. Keep its genuine opening and history.
      if (attempt.openingGift) return attempt;
      throw new Error('Unplayable campaign review prefix for ' + review);
    }
    state = move.state;
  }
  return { ...attempt, state, ...(attempt.shifts ? { shifts: [...prefix] } : {}) };
}

async function prepareUiJourney(journey: UiJourney, store: CampaignStore): Promise<void> {
  const session = await CampaignSession.open(store);
  async function apply(action: Promise<CampaignAction>): Promise<void> {
    const result = await action;
    if (result.status !== 'saved') throw new Error('Unplayable checkpoint for ' + journey + ': ' + result.status);
  }
  async function play(shifts: readonly Shift[]): Promise<void> {
    for (const shift of shifts) await apply(session.shift(shift));
  }
  switch (journey) {
    case 'ui-achievements':
      await apply(session.claimAchievement('level-10'));
      break;
    case 'ui-repeat-win':
      await play([row(2, 1), row(0, 1)]);
      await apply(session.retryAttempt());
      await play([row(2, 1)]);
      break;
    case 'ui-save-retry':
      await play([row(2, 1)]);
      break;
    case 'ui-loss-moves':
      await play([row(2, -1), row(1, 1), row(4, 1), row(0, 1), row(2, -1),
        column(4, 1), row(2, 1), column(4, -1), row(1, -1)]);
      break;
    case 'ui-gift':
      for (let loss = 0; loss < 2; loss++) {
        await play([row(2, 1), row(1, 1)]);
        await apply(session.retryAttempt());
      }
      await play([row(2, 1)]);
      break;
    case 'ui-loss':
      await play([row(2, 1), row(1, 1)]);
      break;
    case 'ui-finale':
    case 'ui-complete': {
      const { default: proofs } = await import('../tests/domain/campaign-winning-replays.json');
      const finale = proofs.find(proof => proof.level === 200)!.moves as Shift[];
      await play(journey === 'ui-complete' ? finale : finale.slice(0, -1));
      if (journey === 'ui-complete') await apply(session.advance());
      break;
    }
  }
}

export function createPracticeCampaign(
  level: CampaignLevelId, shell: CampaignShell, reducedMotion: boolean,
  isCurrent: () => boolean, onBoard: (level: CampaignLevelId) => void, review?: ReviewMode,
): CampaignBoot {
  const state = createCampaignAttempt(level);
  const revision = campaignAttemptRevision(state);
  const clearedThrough = (level - 1) as CampaignSave['clearedThrough'];
  const fresh = emptyCampaignSave();
  // Simulate the consecutive clears before the selected level for production unlocks and win controls.
  let save: CampaignSave = awardCampaignAchievements({
    ...fresh, clearedThrough, ...(review === 'ui-shop' || ((review === 'level' || review === 'pieces') && (level === 8 || level === 40)) ? { bonusCoins: 1000 } : {}),
    wardrobe: { ...fresh.wardrobe, seenThrough: clearedThrough },
    revision: 1, levelDefinitionVersion: revision,
    attempt: reviewCheckpoint({ id: 1, state, ...(revision !== LEGACY_CAMPAIGN_REVISION ? { shifts: [] } : {}) }, review),
  });
  if (review === 'ui-stocked') {
    const stock = { bomb: 1, crossburst: 0, 'color-sweep': 0 };
    save = decodeCampaignSave({ ...save, version: 2, achievements: undefined,
      wardrobe: { bowTieOwned: false, bowTieEquipped: false }, pouch: { bought: { ...stock }, stock } });
  }
  // The earlier level milestones belong to the simulated history, before this practice board.
  if (review !== 'ui-achievements') save = { ...save, achievements: { ...save.achievements, pending: [] } };
  let lastOperation: string | undefined;
  const memory: CampaignStore = {
    async read() { return structuredClone(save); },
    async commit(expectedRevision, operationId, next) {
      // The store belongs to one boot and its single writer for this practice session.
      if (operationId === lastOperation && next.revision === save.revision) return { status: 'committed', save: structuredClone(save) };
      if (expectedRevision !== save.revision) return { status: 'stale', save: structuredClone(save) };
      const previousAttemptId = save.attempt?.id;
      save = structuredClone(next);
      lastOperation = operationId;
      if (save.attempt?.state.level === level && save.attempt.id !== previousAttemptId && (review === 'pieces' || isEffectReview(review))) {
        save = { ...save, attempt: reviewCheckpoint(save.attempt, review) };
      }
      return { status: 'committed', save: structuredClone(save) };
    },
  };
  let firstRead = true, failSave = review === 'ui-save-retry';
  const store: CampaignStore = {
    async read() {
      if (firstRead) {
        firstRead = false;
        if (review === 'ui-storage') throw new Error('Simulated read failure');
        if (review === 'ui-loading') await new Promise(resolve => setTimeout(resolve, 6000));
        if (isUiJourney(review)) await prepareUiJourney(review, memory);
      }
      return memory.read();
    },
    async commit(expected, operation, next) {
      const result = await memory.commit(expected, operation, next);
      if (failSave && result.status === 'committed') {
        failSave = false;
        throw new Error('Simulated lost commit acknowledgement');
      }
      return result;
    },
  };

  const present = <Args extends unknown[]>(show: (...args: Args) => void) => (...args: Args): void => {
    if (isCurrent()) show(...args);
  };
  let opening = true;
  let enterJourney = true;
  function enter(callback: () => void): void {
    enterJourney = false;
    queueMicrotask(() => { if (isCurrent()) callback(); });
  }
  return new CampaignBoot(store, {
    loading: present(shell.loading.bind(shell)),
    error: present(shell.error.bind(shell)),
    campaignPause: present<Parameters<CampaignShell['campaignPause']>>((resume, retry, menu, wardrobe) => {
      shell.campaignPause(resume, retry, menu, wardrobe);
      if (enterJourney && review === 'ui-menu' && menu) enter(menu);
    }),
    campaignWardrobe: present(shell.campaignWardrobe.bind(shell)),
    campaignEnd: present(shell.campaignEnd.bind(shell)),
    campaignAchievements: shell.campaignAchievements && present<Parameters<NonNullable<CampaignShell['campaignAchievements']>>>((view) => {
      shell.campaignAchievements!(view);
      if (enterJourney && review === 'ui-achievements' && view.kind === 'button') enter(view.open);
    }),
    campaignMenu: present<Parameters<CampaignShell['campaignMenu']>>((progress, resume, wardrobe) => {
      if (opening && review !== 'ui-complete') resume();
      else shell.campaignMenu(progress, resume, wardrobe);
    }),
    campaignBoard: present<Parameters<CampaignShell['campaignBoard']>>(view => {
      if (opening && review === 'level' && (level === 3 || level === 6 || level === 8)) {
        view = { ...view, revealObjectives: true };
      }
      opening = false;
      shell.campaignBoard(view);
      onBoard(view.playback.state.level);
      if (enterJourney && review === 'ui-pause') enter(view.pause);
      if (enterJourney && review === 'ui-menu') queueMicrotask(() => { if (isCurrent()) view.pause(); });
    }),
  }, reducedMotion);
}

async function createPracticeBoard(canvas: HTMLCanvasElement, host: HTMLElement) {
  extensions.add(AccessibilitySystem);
  extensions.mixin(Container, accessibilityTarget);
  const app = new Application();
  await app.init({ canvas, resizeTo: host, background: BANDIT_PAPER, antialias: true, autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2) });
  const [boosterArt, baked] = await Promise.all([
    loadCampaignBoosterArt(),
    import('../src/presentation/BakedCampaignBoard').then(m => m.loadBakedCampaignBoard()).catch(() => undefined),
  ]);
  const shell = new PixiShell(app, undefined, undefined, undefined, undefined, undefined, 'bauble-bandit',
    baked ? () => loadBaubleBanditArt(BAKED_CAMPAIGN_MATERIALS) : undefined, () => undefined,
    baked ? async () => baked : undefined, boosterArt);
  const observer = new ResizeObserver(() => app.queueResize());
  observer.observe(host);
  await shell.preload();

  let boot: CampaignBoot | undefined;
  let inactive = false;
  bindBrowserLifecycle(document, window, backgrounded => {
    inactive = backgrounded;
    boot?.background(inactive);
    shell.background(inactive || !boot);
  }, async () => {});

  function clear(): void {
    boot?.background(true);
    boot = undefined;
    shell.loading('Choose a level…');
    shell.background(true);
  }

  function start(level: CampaignLevelId, onBoard: (level: CampaignLevelId) => void, review?: ReviewMode): void {
    boot?.background(true);
    app.renderer.background.color = BANDIT_PAPER;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = createPracticeCampaign(level, shell, reducedMotion, () => boot === next, onBoard, review);
    boot = next;
    app.resize();
    next.background(inactive);
    shell.background(inactive);
    void next.run();
  }

  return { start, clear };
}

function runPicker(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  const practiceLabel = canvas.getAttribute('aria-label')!;
  const host = document.querySelector<HTMLElement>('#practice')!;
  const status = document.querySelector<HTMLElement>('#picker-status')!;
  const levels = document.querySelector<HTMLElement>('#levels')!;
  const onlyStars = document.querySelector<HTMLInputElement>('#stars-only')!;
  const restart = document.querySelector<HTMLButtonElement>('#restart-practice')!;
  const starLabel = document.querySelector<HTMLElement>('#star-filter-label')!;
  const journeys = document.querySelector<HTMLElement>('#journeys')!;
  const links = document.querySelector<HTMLUListElement>('#journey-links')!;
  const featured = document.querySelector<HTMLUListElement>('#featured-links')!;
  const quickLinks = document.querySelector<HTMLUListElement>('#quick-links')!;
  function addJourney(list: HTMLUListElement, href: string, title: string, action: string): void {
    const item = document.createElement('li'), link = document.createElement('a');
    const name = document.createElement('strong'), detail = document.createElement('span');
    link.href = href;
    name.textContent = title;
    detail.textContent = action;
    link.append(name, detail);
    item.append(link);
    list.append(item);
  }
  for (const [alias, entry] of Object.entries(uiJourneys)) addJourney(links, '?review=' + alias, entry.title, entry.action);
  addJourney(featured, '?review=win', 'First win', 'Swipe (1,1) → (1,2) right.');
  addJourney(featured, '?review=pieces', 'All pieces', 'Inspect all nine colors and four finishes. Swipe (3,5) → (2,5) up.');
  for (const [alias, title, action] of [
    ['bell', 'Blast Bell', 'Swipe (4,3) → (4,4) right.'],
    ['cross', 'Cross', 'Swipe (3,3) → (4,3) down.'],
    ['swirl', 'Swirl Lantern', 'Swipe (3,4) → (4,4) down.'],
    ['chain', 'Booster chain', 'Swipe (3,3) → (4,3) down.'],
    ['star', 'Star collection', 'Swipe (3,2) → (4,2) down.'],
    ['ice', 'Ice break', 'Swipe (2,3) → (2,2) left.'],
    ['cascade', 'Three clear waves', 'Swipe (3,1) → (2,1) up.'],
    ['near-miss', 'Near miss', 'Swipe (2,3) → (2,4) right.'],
    ['last-move', 'Last move warning', 'Swipe (1,1) → (1,2) right.'],
    ['loss', 'Last legal shift', 'Swipe (2,3) → (2,4) right.'],
  ]) addJourney(quickLinks, '?review=' + alias, title, action);
  for (const level of [1, 3, 8, 40]) addJourney(quickLinks, '?level=' + level + '&review=1', 'Level ' + level, 'Play the authored opening.');
  let renderer: ReturnType<typeof createPracticeBoard> | undefined;
  let board: Awaited<ReturnType<typeof createPracticeBoard>> | undefined;
  let selection = 0;

  const buttons = pickerLevels.map(({ level, hasStars }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(level) + (hasStars ? ' ★' : '');
    button.setAttribute('aria-label', `Level ${level}${hasStars ? ', star goal' : ''}`);
    button.addEventListener('click', () => {
      updateLocation(level);
      showSelection();
    });
    levels.append(button);
    return { level, hasStars, button };
  });

  function updateLocation(level: CampaignLevelId): void {
    const search = `?level=${level}`;
    if (location.search !== search) history.pushState(null, '', search);
  }

  function markSelection(level: CampaignLevelId | undefined): void {
    for (const entry of buttons) entry.button.setAttribute('aria-pressed', String(entry.level === level));
  }

  function showSelection(): void {
    const request = ++selection;
    const selected = pickerSelection(location.search);
    const level = selected?.level;
    const review = selected?.review;
    document.documentElement.classList.toggle('review-boot', !!review);
    document.body.classList.toggle('review', !!review && review !== 'ui');
    document.body.classList.toggle('journeys', review === 'ui');
    journeys.hidden = review !== 'ui';
    if (review === 'ui') {
      board?.clear();
      return;
    }
    const label = review === 'pieces' ? 'Playable all-pieces review fixture'
      : isUiJourney(review) ? uiJourneys[review].title : isEffectReview(review) ? 'Playable campaign review: ' + review : practiceLabel;
    canvas.setAttribute('aria-label', label);
    restart.disabled = true;
    markSelection(level);
    if (level === undefined) {
      board?.clear();
      canvas.hidden = true;
      status.textContent = 'Invalid level selection. Choose a level below.';
      return;
    }

    canvas.hidden = false;
    status.textContent = 'Loading practice board…';
    const pending = renderer ??= createPracticeBoard(canvas, host);
    void pending.then(ready => {
      if (selection !== request) return;
      board = ready;
      ready.start(level, current => {
        if (selection !== request) return;
        if (!isUiJourney(review) && pickerSelection(location.search)?.level !== current) {
          if (selected?.review) history.replaceState(null, '', '?level=' + current + '&review=1');
          else updateLocation(current);
        }
        markSelection(current);
        restart.disabled = false;
        status.textContent = '';
      }, selected?.review);
    }, error => {
      if (renderer === pending) renderer = undefined;
      if (selection !== request) return;
      canvas.hidden = true;
      document.body.classList.remove('review');
      document.documentElement.classList.remove('review-boot');
      status.textContent = 'The practice board could not load. Select a level to retry.';
      console.error('Practice board could not load', error);
    });
  }

  starLabel.textContent = `Star goals only (${pickerLevels.filter(({ hasStars }) => hasStars).length})`;
  onlyStars.disabled = false;
  onlyStars.checked = false;
  onlyStars.addEventListener('change', () => {
    for (const { button, hasStars } of buttons) button.hidden = onlyStars.checked && !hasStars;
  });
  restart.addEventListener('click', showSelection);
  window.addEventListener('popstate', showSelection);
  showSelection();
}

if (import.meta.env.DEV && typeof window !== 'undefined' && window.location.pathname === '/__dev/level-picker' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname)) {
  runPicker();
}
