import { AccessibilitySystem, accessibilityTarget, Application, Container, extensions } from 'pixi.js';
import { bindBrowserLifecycle } from '../src/application/browserLifecycle';
import { CampaignBoot, type CampaignShell } from '../src/application/CampaignBoot';
import { awardCampaignAchievements, emptyCampaignSave, type CampaignSave } from '../src/application/CampaignProgress';
import { CAMPAIGN_LEVELS, createCampaignAttempt, type CampaignLevelId } from '../src/domain';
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

export function createPracticeCampaign(
  level: CampaignLevelId, shell: CampaignShell, reducedMotion: boolean,
  isCurrent: () => boolean, onBoard: (level: CampaignLevelId) => void,
): CampaignBoot {
  const state = createCampaignAttempt(level);
  const revision = campaignAttemptRevision(state);
  const clearedThrough = (level - 1) as CampaignSave['clearedThrough'];
  const fresh = emptyCampaignSave();
  // Simulate the consecutive clears before the selected level for production unlocks and win controls.
  let save: CampaignSave = awardCampaignAchievements({
    ...fresh, clearedThrough, wardrobe: { ...fresh.wardrobe, seenThrough: clearedThrough },
    revision: 1, levelDefinitionVersion: revision,
    attempt: { id: 1, state, ...(revision !== LEGACY_CAMPAIGN_REVISION ? { shifts: [] } : {}) },
  });
  // The earlier level milestones belong to the simulated history, before this practice board.
  save = { ...save, achievements: { ...save.achievements, pending: [] } };
  const store: CampaignStore = {
    async read() { return structuredClone(save); },
    async commit(expectedRevision, _operationId, next) {
      // The store belongs to one boot and its single writer for this practice session.
      if (expectedRevision !== save.revision) return { status: 'stale', save: structuredClone(save) };
      save = structuredClone(next);
      return { status: 'committed', save: structuredClone(save) };
    },
  };

  const present = <Args extends unknown[]>(show: (...args: Args) => void) => (...args: Args): void => {
    if (isCurrent()) show(...args);
  };
  let opening = true;
  return new CampaignBoot(store, {
    loading: present(shell.loading.bind(shell)),
    error: present(shell.error.bind(shell)),
    campaignPause: present(shell.campaignPause.bind(shell)),
    campaignWardrobe: present(shell.campaignWardrobe.bind(shell)),
    campaignEnd: present(shell.campaignEnd.bind(shell)),
    campaignAchievements: shell.campaignAchievements && present(shell.campaignAchievements.bind(shell)),
    campaignMenu: present<Parameters<CampaignShell['campaignMenu']>>((progress, resume, wardrobe) => {
      if (opening) resume();
      else shell.campaignMenu(progress, resume, wardrobe);
    }),
    campaignBoard: present<Parameters<CampaignShell['campaignBoard']>>(view => {
      opening = false;
      shell.campaignBoard(view);
      onBoard(view.playback.state.level);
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

  function start(level: CampaignLevelId, onBoard: (level: CampaignLevelId) => void): void {
    boot?.background(true);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = createPracticeCampaign(level, shell, reducedMotion, () => boot === next, onBoard);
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
  const host = document.querySelector<HTMLElement>('#practice')!;
  const status = document.querySelector<HTMLElement>('#picker-status')!;
  const levels = document.querySelector<HTMLElement>('#levels')!;
  const onlyStars = document.querySelector<HTMLInputElement>('#stars-only')!;
  const restart = document.querySelector<HTMLButtonElement>('#restart-practice')!;
  const starLabel = document.querySelector<HTMLElement>('#star-filter-label')!;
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
    const level = selectedPracticeLevel(location.search);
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
        if (selectedPracticeLevel(location.search) !== current) updateLocation(current);
        markSelection(current);
        restart.disabled = false;
        status.textContent = '';
      });
    }, error => {
      if (renderer === pending) renderer = undefined;
      if (selection !== request) return;
      canvas.hidden = true;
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
