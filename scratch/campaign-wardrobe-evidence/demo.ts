import { Application, Rectangle, type Container, type Text } from 'pixi.js';
import { CampaignSession } from '../../src/application/CampaignSession';
import { CAMPAIGN_LEVELS, type Shift } from '../../src/domain';
import { IndexedDbCampaignStore, type CampaignStore } from '../../src/platform/CampaignSave';
import { loadBaubleBanditArt } from '../../src/presentation/BaubleBanditArt';
import { BAUBLE_WARDROBE_SIZE, BaubleWardrobe, createWardrobeMenuCat } from '../../src/presentation/BaubleWardrobe';
import { preloadScoreFont } from '../../src/presentation/MatchScores';

const url = new URL(location.href);
const database = url.searchParams.get('profile') ?? 'interactive';
const store = new IndexedDbCampaignStore('bauble-bandit-wardrobe-demo-' + database);
let loseAcknowledgement = false;
const demoStore: CampaignStore = {
  read: () => store.read(),
  async commit(revision, id, next) {
    const result = await store.commit(revision, id, next);
    if (loseAcknowledgement) {
      loseAcknowledgement = false;
      throw new Error('Demo interrupted the acknowledgement after the native commit');
    }
    return result;
  },
};

const app = new Application();
await app.init({ width: 300, height: 225, backgroundAlpha: 0, antialias: true, resolution: 2, preference: 'webgl' });
const [, art] = await Promise.all([preloadScoreFont(), loadBaubleBanditArt()]);
const wardrobeApp = new Application();
await wardrobeApp.init({ ...BAUBLE_WARDROBE_SIZE, backgroundAlpha: 0, antialias: true, resolution: 2, preference: 'webgl' });
document.querySelector('#view')!.append(wardrobeApp.canvas);
const menu = createWardrobeMenuCat(art);
menu.root.position.set(-136, -4);
app.stage.addChild(menu.root);
document.querySelector('#vignette')!.append(app.canvas);
app.stop();

let session: CampaignSession;
let view: BaubleWardrobe;
const replayButton = document.querySelector<HTMLButtonElement>('#replay-button')!;
const fixtureStatus = document.querySelector('#fixture-status')!;
let lastEquipped: boolean | undefined;

function renderMenu() {
  const { wardrobe } = session.snapshot.progress;
  if (wardrobe.bowTieEquipped === lastEquipped) return;
  lastEquipped = wardrobe.bowTieEquipped;
  menu.setEquipped(wardrobe);
  app.render();
}

async function reopen() {
  session = await CampaignSession.open(demoStore);
  view?.root.destroy({ children: true });
  view = new BaubleWardrobe(session, art, renderMenu);
  wardrobeApp.stage.addChild(view.root);
  replayButton.hidden = session.snapshot.progress.unlocks.catWardrobe;
}
await reopen();

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const col = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });
const replays = [
  [row(2, 1)],
  [col(2, 1), row(1, -1)],
  [col(1, -1), col(2, -1), row(1, -1)],
  [col(3, -1), col(4, -1), col(4, 1), col(3, 1), row(0, 1), col(3, 1), row(3, -1), col(2, 1)],
  [row(4, -1), row(1, 1), col(1, -1), row(4, 1), col(1, -1), col(0, 1), col(0, 1), row(4, 1), col(4, 1)],
];

async function replayThroughLevelFive() {
  const balances: number[] = [];
  if (session.snapshot.resume.kind === 'level') {
    if ((await session.start()).status !== 'saved') throw new Error('Unable to start campaign demo');
  }
  for (const [index, moves] of replays.entries()) {
    const { resume, progress } = session.snapshot;
    if (resume.kind !== 'attempt') throw new Error('Expected campaign attempt');
    if (progress.clearedThrough <= index) {
      const spent = CAMPAIGN_LEVELS[resume.attempt.state.level].moveBudget - resume.attempt.state.movesRemaining;
      for (const move of moves.slice(spent)) {
        const result = await session.shift(move);
        if (result.status !== 'saved' || !result.move?.accepted) throw new Error('Fixture shift did not save');
      }
    }
    balances.push(session.snapshot.progress.coinBalance);
    if (index < 4 && (await session.advance()).status !== 'saved') throw new Error('Fixture did not advance');
  }
  view.refresh();
  replayButton.hidden = true;
  return balances;
}

replayButton.disabled = false;
replayButton.addEventListener('click', async () => {
  replayButton.disabled = true;
  fixtureStatus.textContent = 'Replaying the five campaign boards…';
  try {
    await replayThroughLevelFive();
    fixtureStatus.textContent = '';
  } catch (error) {
    fixtureStatus.textContent = String(error);
  }
});

function widget(id: string) {
  return view.root.getChildByLabel(id)!;
}

function controlText(control: Container) {
  return (control.getChildByLabel('caption') as Text).text;
}

function rectFor(widget: Container) {
  const box = wardrobeApp.canvas.getBoundingClientRect();
  const hit = widget.hitArea;
  const bounds = hit instanceof Rectangle
    ? { x: widget.x + hit.x, y: widget.y + hit.y, width: hit.width, height: hit.height }
    : widget.getBounds();
  const scaleX = box.width / wardrobeApp.screen.width;
  const scaleY = box.height / wardrobeApp.screen.height;
  return { x: box.x + bounds.x * scaleX, y: box.y + bounds.y * scaleY, width: bounds.width * scaleX,
    height: bounds.height * scaleY };
}

// Driver hooks use real session, decoder, wardrobe view and native storage.
Object.assign(window, { wardrobeDemo: {
  state() {
    const preview = widget('preview');
    const primary = widget('primary');
    return {
      visual: widget('wardrobe-bow-tie').visible,
      menu: menu.root.getChildByLabel('menu-cat-bow-tie')!.visible,
      balance: (widget('coin-balance') as Text).text,
      ownership: (widget('ownership') as Text).text,
      previewPressed: controlText(preview) === 'End preview',
      previewDisabled: preview.eventMode !== 'static',
      primary: controlText(primary),
      primaryDisabled: primary.eventMode !== 'static',
      retry: widget('retry').visible,
      status: (widget('save-status') as Text).text,
      snapshot: session.snapshot,
    };
  },
  bounds(id: string) {
    const control = widget(id);
    if (!control.visible || control.eventMode !== 'static') throw new Error('Unavailable control');
    return rectFor(control);
  },
  layout() {
    const elements = [{ id: 'wardrobe', ...rectFor(view.root) }];
    for (const id of ['companion_bandit', 'wardrobe-bow-tie', 'coin-balance', 'ownership', 'preview', 'primary', 'retry', 'save-status']) {
      const current = widget(id);
      if (current.visible && (id !== 'save-status' || (current as Text).text)) elements.push({ id, ...rectFor(current) });
    }
    return { innerWidth, innerHeight, scrollWidth: document.documentElement.scrollWidth, elements };
  },
  snapshot: () => session.snapshot,
  denied: async () => [(await session.buyBowTie()).status, (await session.setBowTieEquipped(true)).status],
  equipWithoutOwnership: async () => (await session.setBowTieEquipped(true)).status,
  reopen,
  replayThroughLevelFive,
  failNextAck: () => { loseAcknowledgement = true; },
  async racePurchase() {
    const first = await CampaignSession.open(new IndexedDbCampaignStore('bauble-bandit-wardrobe-demo-' + database));
    const second = await CampaignSession.open(new IndexedDbCampaignStore('bauble-bandit-wardrobe-demo-' + database));
    const results = await Promise.all([first.buyBowTie(), second.buyBowTie()]);
    await reopen();
    return results.map(result => result.status).sort();
  },
} });
