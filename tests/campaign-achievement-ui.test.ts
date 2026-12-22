import { CanvasTextMetrics, Container, Rectangle, Text } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignBoot, type CampaignAchievementView, type CampaignShell } from '../src/application/CampaignBoot';
import { achievementBook } from '../src/application/CampaignAchievements';
import { campaignProgress, decodeCampaignSave, emptyCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { BaubleAchievements } from '../src/presentation/BaubleAchievements';
import { gameLocale } from '../src/localization/GameLocale';
import { beforeLengthProof } from './domain/campaign-proof-history';
import { preLengthCampaignRevision } from '../src/domain/campaignDifficulty';
import preExtension from './domain/campaign-pre-extension-level-100.json';

function fixture(initial = emptyCampaignSave()) {
  let saved = initial;
  const receipts = new Map<number, string>();
  const store = {
    read: async () => structuredClone(saved),
    commit: vi.fn<CampaignStore['commit']>(async (expected, id, next) => {
      if (expected !== saved.revision) {
        const status = receipts.get(next.revision) !== id ? 'stale' : saved.revision > next.revision ? 'superseded' : 'committed';
        return { status, save: structuredClone(saved) };
      }
      saved = decodeCampaignSave(structuredClone(next));
      receipts.set(saved.revision, id);
      return { status: 'committed', save: structuredClone(saved) };
    }),
  };
  const shell = {
    loading: vi.fn(), error: vi.fn(), campaignEnd: vi.fn<CampaignShell['campaignEnd']>(),
    campaignWardrobe: vi.fn<CampaignShell['campaignWardrobe']>(), campaignMenu: vi.fn<CampaignShell['campaignMenu']>(),
    campaignBoard: vi.fn<CampaignShell['campaignBoard']>(), campaignPause: vi.fn<CampaignShell['campaignPause']>(),
    campaignAchievements: vi.fn<NonNullable<CampaignShell['campaignAchievements']>>(),
  };
  function view<K extends CampaignAchievementView['kind']>(kind: K): Extract<CampaignAchievementView, { kind: K }> {
    const current = shell.campaignAchievements.mock.lastCall?.[0];
    if (current?.kind !== kind) throw Error(`Expected ${kind}, saw ${current?.kind}`);
    return current as Extract<CampaignAchievementView, { kind: K }>;
  }
  return { boot: new CampaignBoot(store, shell), store, shell, view, board: () => shell.campaignBoard.mock.lastCall![0] };
}

test('preserves the Level 1 board and pause route while the catalog owns input', async () => {
  const f = fixture();
  await f.boot.run();
  const board = f.board();
  const launch = f.view('button').open;
  launch();
  expect(f.view('book').entries).toHaveLength(88);
  board.selectBooster('bomb');
  board.pause();
  expect(board.playback.begin(1, .5, .5)).toBe(false);
  f.boot.background(true);
  f.view('book').close();
  f.boot.background(false);
  f.view('book').close();
  expect(board.controls().notice).toBeUndefined();
  expect(f.board()).toBe(board);
  launch();
  expect(f.view('button')).toBeDefined();
  board.selectBooster('bomb');
  expect(board.controls().notice).toBeUndefined();
  board.pause();
  const [resume] = f.shell.campaignPause.mock.lastCall!;
  f.view('button').open();
  resume();
  expect(f.shell.campaignBoard).toHaveBeenCalledOnce();
  f.view('book').close();
  resume();
  expect(f.board().playback).toBe(board.playback);
  expect(f.store.commit).toHaveBeenCalledOnce();
});

test('queues transient unlocks after terminal playback and pays only a manually committed claim', async () => {
  const moves = beforeLengthProof(3).moves as Shift[];
  const opening = createCampaignAttempt(3, preLengthCampaignRevision(3));
  const state = moves.slice(0, -1).reduce((s, move) => attemptCampaignShift(s, move).state, opening);
  const f = fixture(decodeCampaignSave({ ...emptyCampaignSave(), clearedThrough: 2, revision: 10 + moves.length - 1,
    levelDefinitionVersion: state.definitionRevision ?? 1, attempt: { id: 10, state, shifts: moves.slice(0, -1) } }));
  await f.boot.run();
  const board = f.board();
  let waitingForWin = true, finishCelebration = false;
  board.playback.observePresentation({ start: () => {}, advance: () => { if (finishCelebration) waitingForWin = false; }, clear: () => {},
    get waitingForWin() { return board.playback.state.outcome.status === 'won' && waitingForWin; } });
  const last = moves.at(-1)!;
  expect(board.playback.begin(1, 2.5, last.index + .5)).toBe(true);
  board.playback.move(1, 2.5 + last.offset, last.index + .5);
  board.playback.end(1);
  await vi.waitFor(() => expect(board.playback.replaying).toBe(true));
  f.view('button').open();
  expect(f.view('button')).toBeDefined();
  board.playback.update(20_000);
  expect(board.playback.state.outcome.status).toBe('won');
  expect(f.view('button')).toBeDefined();
  finishCelebration = true;
  board.playback.update(16);
  const won = await f.store.read();
  const ids = ['group-5', 'follow-ups-1'];
  expect(won.achievements.pending).toEqual(ids);
  expect(f.view('button').count).toBe(0);
  for (const id of ids) {
    const toast = f.view('button').toast!;
    expect(toast.entry).toMatchObject({id, claimed: false, earned: true});
    toast.finished();
    expect(f.view('button').count).toBe(ids.length);
  }
  expect(f.view('button').toast).toBeUndefined();
  const balance = campaignProgress(won).coinBalance;
  expect(board.controls().coinBalance).toBe(balance);
  f.view('button').open();
  const commit = f.store.commit.getMockImplementation()!;
  f.store.commit.mockImplementationOnce(async (...args) => {
    await commit(...args);
    throw Error('Lost claim receipt');
  });
  const first = f.view('book');
  first.claim(ids[0]);
  first.claim(ids[0]);
  expect(f.view('book').saving).toBe(ids[0]);
  await vi.waitFor(() => expect(f.view('book').failed).toBe(ids[0]));
  expect(f.view('book').collectedId).toBeUndefined();
  expect(f.view('book').balance).toBe(balance);
  f.view('book').claim(ids[0]);
  await vi.waitFor(() => expect(f.view('book').entries.find(e => e.id === ids[0])?.claimed).toBe(true));
  expect(f.view('book').collectedId).toBe(ids[0]);
  expect(f.view('book').balance).toBe(balance + 2);
  f.view('book').close();
  expect(f.view('button')).toMatchObject({count: ids.length - 1});
  expect(board.controls().coinBalance).toBe(balance + 2);
  const saved = await f.store.read();
  expect(saved.achievements.pending).toEqual(ids.slice(1));
  expect(saved.attempt).toEqual(won.attempt);
  const reopened = fixture(saved);
  await reopened.boot.run();
  expect(reopened.view('button')).toMatchObject({count: ids.length - 1, toast: undefined});
  expect(reopened.board().playback.state.outcome.status).toBe('won');
});

test('older unclaimed milestones reopen silently and reconcile a simultaneous claim', async () => {
  const f = fixture(decodeCampaignSave(preExtension.completed100));
  await f.boot.run();
  expect(f.view('button')).toMatchObject({count: 5, toast: undefined});
  const other = await CampaignSession.open(f.store);
  await other.claimAchievement('level-10');
  f.view('button').open();
  f.view('book').claim('level-10');
  await vi.waitFor(() => expect(f.view('book').entries.find(e => e.id === 'level-10')?.claimed).toBe(true));
  expect(f.view('book').collectedId).toBeUndefined();
  expect(f.view('book').balance).toBe(1905);
  f.view('book').close();
  expect(f.view('button').count).toBe(4);
  expect(f.shell.campaignMenu).not.toHaveBeenCalled();
});

test('closing a failed claim leaves no pending write attached to the next campaign action', async () => {
  const f = fixture(decodeCampaignSave(preExtension.completed100));
  await f.boot.run();
  f.view('button').open();
  f.store.commit.mockRejectedValueOnce(Error('Offline'));
  f.view('book').claim('level-10');
  await vi.waitFor(() => expect(f.view('book').failed).toBe('level-10'));
  f.view('book').close();
  await vi.waitFor(() => expect(f.view('button').count).toBe(5));
  await vi.waitFor(() => expect(f.board().playback.state.level).toBe(101));
  expect((await f.store.read()).achievements.pending).toContain('level-10');
});

test('All and category filters sort ready, claimed, then relative progress, and scroll through all tiers', () => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const entries = achievementBook({ baubles: 400 }, 10, ['baubles-100', 'level-10'])
    .map(entry => ({...entry, claimed: entry.id === 'level-10'}));
  const model = {kind: 'book', entries, balance: 5, claim: vi.fn(), close: vi.fn()} as const;
  const ui = new BaubleAchievements(model, () => 1);
  const visible = () => ui.root.getChildByLabel('achievement-scroll',true)!.children[0].children.map(c=>c.label.slice('achievement:'.length));
  const scroll = (deltaY: number) => ui.root.getChildByLabel('achievement-scroll',true)!.emit('wheel',{deltaY,deltaMode:0} as never);
  const next = () => ui.root.getChildByLabel('control:›', true)!.emit('pointertap', {} as never);
  try {
    expect(visible().slice(0, 4)).toEqual(['baubles-100','level-10','level-25','baubles-500']);
    const viewport = ui.root.getChildByLabel('achievement-scroll', true)!;
    expect(ui.root.getChildByLabel('achievement-balance',true)!.x).toBeGreaterThan(195);
    expect(ui.root.getChildByLabel('control:Close',true)!.y).toBeGreaterThanOrEqual(viewport.y + (viewport.hitArea as Rectangle).height);
    const [ready, claimed, unfinished, fourth,, sixth] = viewport.children[0].children;
    expect(ready.y).toBe(claimed.y);
    expect(ready.x).toBe(unfinished.x);
    expect(claimed.x).toBe(fourth.x);
    expect(claimed.x).toBeGreaterThan(ready.x);
    expect(fourth.y).toBeGreaterThan(claimed.y);
    expect(sixth.y + sixth.height).toBeLessThanOrEqual((viewport.hitArea as Rectangle).height);
    for (const complete of [ready, claimed]) {
      expect(complete.getChildByLabel('achievement-complete')).toBeTruthy();
      expect(complete.getChildByLabel('achievement-progress')).toBeNull();
      expect(complete.children.some(child => child instanceof Text && child.text.includes(' / '))).toBe(false);
    }
    expect((ready.getChildByLabel('claim:baubles-100')!.hitArea as Rectangle).height * 320 / 390).toBeGreaterThanOrEqual(44);
    expect(claimed.children.some(child => child instanceof Text && child.text === 'Claimed')).toBe(true);
    expect(unfinished.getChildByLabel('achievement-complete')).toBeNull();
    expect(unfinished.getChildByLabel('achievement-progress')).toBeTruthy();
    expect(unfinished.children.some(child => child instanceof Text && child.text === '10 / 25')).toBe(true);
    const seen = new Set(visible());
    for (let i=0;i<30;i++) { scroll(480); for (const id of visible()) seen.add(id); }
    expect(seen).toEqual(new Set(entries.map(entry => entry.id)));
    next(); next();
    expect(visible()[0]).toBe('baubles-100');
    scroll(10_000);
    const last = viewport.children[0].children[viewport.children[0].children.length - 1];
    expect(last.label).toBe('achievement:stars-500');
    expect(last.x).toBe(0);
    expect(last.y + last.parent!.y + last.height).toBeLessThanOrEqual((viewport.hitArea as Rectangle).height + 1);
    scroll(-10_000);
    scroll(400);
    const before = visible();
    ui.updateBook({...model, balance: 7});
    expect(visible()).toEqual(before);
  } finally { ui.root.destroy({children: true}); measure.mockRestore(); }
});

test.each([false, true])('drag tracks the finger, retains overlapping cards and settles on whole rows (reduced motion %s)', reduced => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width:text.length * Number(style.fontSize) * .55, height:Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const entries = achievementBook({}, 100, ['level-10','level-25','level-50','level-75','level-100'])
    .map(entry => ({...entry, claimed:false}));
  const claim = vi.fn();
  const ui = new BaubleAchievements({kind:'book', entries, balance:0, claim, close:vi.fn()}, () => 1, undefined, reduced);
  const viewport = ui.root.getChildByLabel('achievement-scroll',true)!;
  const cards = viewport.children[0];
  const feather = viewport.getChildByLabel('achievement-edge-feather')!;
  const touch = (type: 'pointerdowncapture' | 'globalpointermove' | 'pointerup', y: number, timeStamp: number) =>
    viewport.emit(type, {type, pointerId:1, timeStamp, global:viewport.toGlobal({x:90, y})} as never);
  const wheel = (deltaY: number) => viewport.emit('wheel',{deltaY,deltaMode:0} as never);
  try {
    expect(feather.visible).toBe(false);
    expect(feather.eventMode).toBe('none');
    expect(feather.children).toHaveLength(2);
    const shared = cards.children.slice(2);
    const icon = shared[0].children[1];
    touch('pointerdowncapture', 350, 0);
    for (let i=1;i<=8;i++) touch('globalpointermove',350-i*25,i*100);
    expect(cards.y).toBe(-200);
    expect(feather.visible).toBe(true);
    expect(feather.alpha).toBe(1);
    expect(cards.children.slice(0,6)).toEqual(shared);
    expect(cards.children[0].children[1]).toBe(icon);
    touch('pointerup',150,810);
    ui.update(500);
    expect(cards.y).toBe(-166);
    expect(feather.visible).toBe(false);
    wheel(-2000); ui.update(150); ui.update(500);
    touch('pointerdowncapture',350,1000);
    for (let i=1;i<=8;i++) touch('globalpointermove',350-i*25,1000+i*12);
    touch('pointerup',150,1100);
    ui.update(500);
    expect(cards.y).toBe(reduced ? -166 : -498);

    wheel(-2000); ui.update(150); ui.update(500);
    touch('pointerdowncapture',200,2000);
    touch('globalpointermove',140,2020);
    touch('pointerup',140,2025);
    const control = () => ui.root.getChildByLabel('claim:level-50',true)!;
    control().emit('pointertap',{} as never);
    expect(claim).not.toHaveBeenCalled();
    if (!reduced) {
      ui.update(30);
      touch('pointerdowncapture',250,2055);
      const stopped = cards.y;
      ui.update(500);
      expect(cards.y).toBe(stopped);
      touch('pointerup',250,2600);
      control().emit('pointertap',{} as never);
      expect(claim).not.toHaveBeenCalled();
      ui.update(500);
    }
    touch('pointerdowncapture',250,3200);
    touch('pointerup',250,3220);
    control().emit('pointertap',{} as never);
    expect(claim).toHaveBeenCalledExactlyOnceWith('level-50');
    wheel(-2000); ui.update(150); ui.update(500);
    wheel(18); ui.update(150); ui.update(500);
    expect(cards.y).toBe(-166);
  } finally { ui.root.destroy({children:true}); measure.mockRestore(); }
});

test('landscape book fits four list rows, filters at high resolution, and rotates back to the portrait grid', () => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width:text.length * Number(style.fontSize) * .55, height:Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const entries = achievementBook({}, 19, ['level-10']).map(e=>({...e,claimed:false}));
  const ui = new BaubleAchievements({kind:'book',entries,balance:362,claim:vi.fn(),close:vi.fn()},()=>1);
  const node = (label:string) => ui.root.getChildByLabel(label,true)!;
  try {
    ui.layout(true,new Rectangle(-188,-72,821,462));
    const scroll = node('achievement-scroll');
    expect((scroll.hitArea as Rectangle).height).toBe(4*53);
    expect(scroll.children[0].children.slice(0,4).map(row=>row.y)).toEqual([0,53,106,159]);
    node('achievement-filter').emit('pointertap',{} as never);
    const option = node('category-option:Collection');
    for (const control of [node('achievement-filter'), option, node('claim:level-10'), node('control:Close')]) {
      expect((control.hitArea as Rectangle).height * .96).toBeGreaterThanOrEqual(44);
    }
    expect((option.getChildByLabel('button-caption') as Text).resolution).toBeGreaterThanOrEqual(2);
    option.emit('pointertap',{} as never);
    expect(node('achievement-filter').accessibleTitle).toContain('Collection');
    const list = scroll.children[0].children;
    expect(list.every(row=>entries.some(e=>row.label === 'achievement:'+e.id && e.category==='Collection'))).toBe(true);
    ui.layout(false,new Rectangle(0,0,390,680));
    expect(node('achievement-scroll').children[0].children[1].x).toBeGreaterThan(0);
    for (const label of ['control:‹', 'control:›']) {
      const arrow = node(label);
      expect(arrow.getChildByLabel('category-chevron')).toBeTruthy();
      expect((arrow.hitArea as Rectangle).height * 500 / 680).toBeGreaterThanOrEqual(44);
    }
  } finally {ui.root.destroy({children:true}); measure.mockRestore();}
});

test.each([undefined, 408])('unlock at action y=%s shows the pending reward and keeps reveal timing', menuY => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width:text.length * Number(style.fontSize) * .55, height:Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const longest = achievementBook({}, 0, []).reduce((a,b) => a.title.length > b.title.length ? a : b);
  const entry = { ...longest, earned: true, claimed: false };
  const finished = vi.fn();
  const ui = new BaubleAchievements({ kind: 'button', count: 2, open: vi.fn(),
    toast: { entry, sound: true, clock: { elapsed: 0 }, finished } }, () => 1, menuY);
  try {
    const toast = ui.root.getChildByLabel('achievement-toast')!;
    const button = ui.root.getChildByLabel('control:Achievements')!;
    expect(toast.eventMode).toBe('none');
    const [title, reward] = toast.children.filter(child => child instanceof Text);
    expect(title.text).toBe(entry.title);
    expect(reward.text).toBe(entry.coins + ' to claim');
    expect(toast.getChildByLabel('wallet-coin')).toBeTruthy();
    expect(toast.getChildByLabel('achievement-icon:' + entry.id)).toBeTruthy();
    expect(button.accessibleHint).toContain(entry.title);
    const bounds = toast.getLocalBounds();
    expect(bounds.width).toBeLessThan(230);
    expect(bounds.height).toBeLessThan(50);
    expect(title.x + title.width).toBeLessThan(bounds.width - 6);
    expect(button.accessibleHint).toContain(entry.coins + ' coins to claim');
    const tick = toast.getChildByLabel('achievement-check')!;
    const startWidth = tick.getLocalBounds().width;
    ui.update(240);
    expect(tick.getLocalBounds().width).toBeGreaterThan(startWidth);
    ui.update(1309);
    expect(finished).not.toHaveBeenCalled();
    ui.update(1);
    expect(finished).toHaveBeenCalledOnce();
    ui.update(1550);
    expect(finished).toHaveBeenCalledOnce();
    const stale = new BaubleAchievements({ kind: 'button', count: 0, open: vi.fn(),
      toast: {entry: {...entry, claimed:true}, sound:false, clock:{elapsed:0}, finished} }, () => 1);
    expect(stale.root.getChildByLabel('achievement-toast')).toBeNull();
    stale.root.destroy({children:true});
  } finally { ui.root.destroy({children: true}); measure.mockRestore(); }
});

test.each(['es', 'fr', 'pt', 'hi', 'ar'] as const)('achievement goals and claims use %s, including earlier targets', language => {
  const previous = gameLocale.preference;
  gameLocale.select(language);
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width:text.length * Number(style.fontSize) * .55, height:Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const model = {kind:'book', entries:[], balance:12345, claim:vi.fn(), close:vi.fn()} as const;
  const ui = new BaubleAchievements(model, () => 1, undefined, true);
  try {
    for (const original of [[], 'all'] as const) {
      const entries = achievementBook({}, 0, [], original).map(entry => ({...entry, claimed:false}));
      for (let i = 0; i < entries.length; i += 6) {
        const page = entries.slice(i, i + 6);
        ui.updateBook({...model, entries:page});
        for (const entry of page) {
          const row = ui.root.getChildByLabel('achievement:' + entry.id, true)!;
          const [name, goal] = row.children.filter(child => child instanceof Text);
          expect(goal.text).not.toBe(entry.description);
          expect(name.text + goal.text).not.toMatch(/\{|NaN|Cross Key/);
          for (const count of entry.description.match(/\d+(?:,\d{3})*/g) ?? []) {
            expect(goal.text).toContain(gameLocale.number(Number(count.replaceAll(',', ''))));
          }
        }
      }
    }
    const entry = {...achievementBook({}, 10, ['level-10'])[0], claimed:false};
    const book = {...model, entries:[entry]};
    ui.updateBook(book);
    const claim = () => ui.root.getChildByLabel('claim:' + entry.id,true)!;
    expect(claim().accessibleTitle).toContain(gameLocale.text('Onward'));
    expect(ui.root.getChildByLabel('control:Close',true)!.accessibleTitle).toBe(gameLocale.text('Close'));
    claim().emit('pointertap', {} as never);
    expect(model.claim).toHaveBeenCalledExactlyOnceWith(entry.id);
    ui.updateBook({...book, failed:entry.id});
    expect((claim().getChildByLabel('button-caption') as Text).text).toBe(gameLocale.text('Retry claim'));
    expect(claim().accessibleHint).not.toContain('Save failed');
  } finally {
    ui.root.destroy({children:true});
    measure.mockRestore();
    gameLocale.select(previous);
  }
});

test('card rewards and the balance use visible amounts and wallet icons through claim, save and retry', () => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const entries = achievementBook({}, 10, ['level-10']).slice(0, 3).map(entry => ({ ...entry, claimed: false }));
  const model = {kind: 'book', entries, balance: 12_271, claim: vi.fn(), close: vi.fn()} as const;
  const onClaim = vi.fn();
  const ui = new BaubleAchievements(model, () => 1, undefined, false, onClaim);
  const labels = (parent: Container): string[] => parent.children.flatMap(child => child instanceof Text ? [child.text] : labels(child));
  try {
    for (const phase of ['ready', 'saving', 'failed', 'claimed'] as const) {
      const { id, coins } = entries[0];
      ui.updateBook({ ...model, saving: phase === 'saving' ? id : undefined, failed: phase === 'failed' ? id : undefined,
        entries: entries.map(entry => ({ ...entry, claimed: entry.id === id && phase === 'claimed' })) });
      const row = ui.root.getChildByLabel('achievement:' + id, true)!;
      if (phase === 'ready') ui.root.getChildByLabel('claim:' + id, true)!.emit('pointertap', {} as never);
      expect(onClaim).not.toHaveBeenCalled();
      expect(row.getChildByLabel('wallet-coin', true)).toBeTruthy();
      expect(labels(ui.root).join(' ')).not.toMatch(/\bcoins?\b/i);
      expect(labels(row)).toContain(phase === 'ready' ? `Claim ${coins}` : phase === 'saving' ? `Saving · ${coins}`
        : phase === 'failed' ? `Save failed · ${coins}` : String(coins));
      const state = {ready: 'Claim', saving: 'Saving', failed: 'Save failed. Retry claim of', claimed: 'Claimed'}[phase];
      expect(row.children.find(child => child.accessible)?.accessibleHint).toBe(`${state} ${coins} coins for ${entries[0].title}`);
      expect(ui.root.getChildByLabel('achievement-balance',true)?.accessibleHint).toBe('Wallet balance, 12,271 coins');
    }
  } finally { ui.root.destroy({children: true}); measure.mockRestore(); }
});

test('landscape claim, saving and retry keep three-digit rewards inside the button', () => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .68, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const entry = { ...achievementBook({}, 10, ['level-10'])[0], coins: 999, earned: true, claimed: false };
  const model = {kind: 'book', entries: [entry], balance: 123, claim: vi.fn(), close: vi.fn()} as const;
  const ui = new BaubleAchievements(model, () => 1);
  try {
    ui.layout(true, new Rectangle(0, 0, 446, 319));
    for (const phase of ['ready', 'saving', 'failed']) {
      ui.updateBook({ ...model, saving: phase === 'saving' ? entry.id : undefined,
        failed: phase === 'failed' ? entry.id : undefined });
      const button = ui.root.getChildByLabel('claim:' + entry.id, true)!;
      const face = button.getChildAt(0).getBounds();
      expect(button.accessibleTitle).toContain('999 coins');
      expect(button.accessiblePointerEvents).toBe('none');
      for (const child of button.children.slice(1)) {
        expect(child.getBounds().minX, phase + ' ' + child.label).toBeGreaterThanOrEqual(face.minX + 4);
        expect(child.getBounds().maxX).toBeLessThanOrEqual(face.maxX - 4);
      }
      if (phase === 'ready') {
        button.emit('pointerdown', {} as never);
        expect(button.tint).not.toBe(0xffffff);
        button.emit('pointerupoutside', {} as never);
        expect(button.tint).toBe(0xffffff);
        expect(model.claim).not.toHaveBeenCalled();
      }
    }
  } finally { ui.root.destroy({children: true}); measure.mockRestore(); }
});

test.each([false, true])('committed rewards reach the wallet across scroll and rapid claims (reduced motion %s)', reduced => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const ids = ['level-25','level-10'];
  const entries = achievementBook({}, 25, ids).map(entry => ({...entry, claimed:false}));
  const book = {kind:'book', entries, balance:85, close:vi.fn(), claim:vi.fn()} as const;
  const onClaim = vi.fn();
  const ui = new BaubleAchievements(book, () => 1, undefined, reduced, onClaim);
  const layer = ui.root.getChildByLabel('achievement-coin-flight')!;
  const sparks = ui.root.getChildByLabel('reward-coin-sparks');
  const balance = () => (ui.root.getChildByLabel('coin-balance',true) as Text).text;
  const scroll = (deltaY: number) => ui.root.getChildByLabel('achievement-scroll',true)!.emit('wheel',{deltaY,deltaMode:0} as never);
  try {
    const first = ui.root.getChildByLabel('claim:' + ids[0],true)!;
    const origin = first.getChildByLabel('wallet-coin')!.toGlobal({x:0,y:0});
    expect(origin.x).toBeGreaterThan(195);
    first.emit('pointertap', {} as never);
    ui.updateBook({...book, saving:ids[0]});
    expect(onClaim).not.toHaveBeenCalled();
    scroll(1400);
    const cards = ui.root.getChildByLabel('achievement-scroll',true)!.children[0];
    const offsetWhileSaving = cards.y;
    expect(ui.root.getChildByLabel('claim:' + ids[0],true)).toBeNull();
    const committed = {...book, entries:entries.map(entry=>({...entry, claimed:entry.id === ids[0]})), balance:95, collectedId:ids[0]};
    ui.updateBook(committed);
    ui.updateBook(committed);
    expect(onClaim).toHaveBeenCalledOnce();
    expect(cards.y).toBe(offsetWhileSaving);
    expect(layer.children).toHaveLength(reduced ? 0 : 6);
    if (!reduced) expect(layer.children[0].position).toMatchObject({x:origin.x, y:origin.y});
    expect(balance()).toBe(reduced ? '95' : '85');
    ui.update(180);
    if (reduced) expect(sparks).toBeNull();
    else expect(sparks?.children.some(coin => coin.visible)).toBe(true);
    expect(balance()).toBe(reduced ? '95' : '85');
    ui.update(330);
    if (!reduced) {
      const wallet = ui.root.getChildByLabel('achievement-balance',true)!;
      expect(sparks?.children.some(coin => coin.visible && coin.x === wallet.x && coin.y === wallet.y)).toBe(true);
    }
    expect(balance()).toBe('95');
    const meter = ui.root.getChildByLabel('achievement-balance', true) as import('../src/presentation/BaubleWallet').WalletCounter;
    if (!reduced) {
      const revision = meter.motion.revision;
      expect(meter.motion.age).toBe(0);
      ui.update(38);
      expect(meter.motion.revision).toBe(revision);
      expect(meter.motion.age).toBe(38);
      expect(meter.motion.delta).toBe(10);
    }
    scroll(-2000);
    const second = ui.root.getChildByLabel('claim:' + ids[1],true)!;
    const leftOrigin = second.getChildByLabel('wallet-coin')!.toGlobal({x:0,y:0});
    expect(leftOrigin.x).toBeLessThan(195);
    second.emit('pointertap', {} as never);
    ui.updateBook({...committed, collectedId:undefined, saving:ids[1]});
    ui.updateBook({...committed, balance:100, collectedId:ids[1], entries:entries.map(e=>({...e,claimed:e.earned}))});
    expect(layer.children).toHaveLength(reduced ? 0 : 9);
    if (!reduced) expect(layer.children[4].position).toMatchObject({x:leftOrigin.x, y:leftOrigin.y});
    ui.root.getChildByLabel('control:›',true)!.emit('pointertap',{} as never);
    expect(balance()).toBe(reduced ? '100' : '95');
    ui.update(900);
    expect(balance()).toBe('100');
    expect(layer.children).toHaveLength(0);
    if (!reduced) expect(sparks?.children.every(coin => !coin.visible)).toBe(true);
    ui.root.getChildByLabel('control:Close',true)!.emit('pointertap',{} as never);
    expect(book.close).toHaveBeenCalledOnce();
  } finally { ui.root.destroy({children:true}); measure.mockRestore(); }
});
