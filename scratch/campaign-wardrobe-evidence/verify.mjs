import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const folder = dirname(fileURLToPath(import.meta.url));
const port = '5194';
const fixtureOnly = process.argv.includes('--fixture-only');
const suppliedOrigin = process.argv.slice(2).find(arg => arg !== '--fixture-only');
const origin = suppliedOrigin ?? 'http://127.0.0.1:' + port;
const edgePath = process.env.WARDROBE_EDGE ??
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = await mkdtemp(join(folder, 'edge-profile-'));
const edge = spawn(edgePath, [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--disable-background-networking',
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--force-device-scale-factor=1',
  '--user-data-dir=' + profile, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const exited = new Promise((resolve, reject) => {
  edge.once('exit', resolve);
  edge.once('error', reject);
});
exited.catch(() => {});

async function until(check, label) {
  const stop = Date.now() + 20000;
  while (Date.now() < stop) {
    const value = await check();
    if (value) return value;
    await delay(80);
  }
  throw new Error('Timed out waiting for ' + label);
}

let connection;
let send;
let server;
const errors = [];
try {
  if (!suppliedOrigin) {
    const vite = join(folder, '../../node_modules/vite/bin/vite.js');
    server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', port, '--strictPort'], {
      cwd: join(folder, '../..'), windowsHide: true, stdio: 'ignore',
    });
    await until(async () => {
      if (server.exitCode !== null) throw new Error('Vite exited before it could serve the fixture.');
      try { return (await fetch(origin)).ok; } catch { return false; }
    }, 'Vite');
  }
  const debugPort = await until(async () => {
    try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }, 'Edge DevTools');
  const tabs = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
  connection = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    connection.addEventListener('open', resolve, { once: true });
    connection.addEventListener('error', reject, { once: true });
  });
  const commands = new Map();
  let nextId = 0;
  connection.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args.map(arg => arg.value ?? arg.description).join(' '));
    }
    const callback = commands.get(message.id);
    if (!callback) return;
    commands.delete(message.id);
    if (message.error) callback.reject(new Error(message.error.message));
    else callback.resolve(message.result);
  });
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    commands.set(id, { resolve, reject });
    connection.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: "localStorage.setItem('rowshift.preferences', JSON.stringify({version: 1, analyticsConsent: false}))",
  });

  async function evaluate(expression) {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result.value;
  }

  async function openFixture(name) {
    const url = new URL('/scratch/campaign-wardrobe-evidence/', origin);
    url.searchParams.set('profile', name);
    const error = (await send('Page.navigate', { url: url.href })).errorText;
    assert.equal(error, undefined);
    await until(() => evaluate('Boolean(window.wardrobeDemo)'), 'Wardrobe demo setup');
  }

  async function reloadFixture() {
    const start = await evaluate('performance.timeOrigin');
    await send('Page.reload');
    await until(async () => {
      try { return await evaluate('performance.timeOrigin !== ' + start + ' && Boolean(window.wardrobeDemo)'); }
      catch { return false; }
    }, 'Wardrobe demo reload');
  }

  async function size(width, height) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await until(() => evaluate('innerWidth === ' + width + ' && innerHeight === ' + height), 'viewport resize');
  }

  async function capture(name) {
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(join(folder, name + '.png'), Buffer.from(data, 'base64'));
  }

  const state = () => evaluate('wardrobeDemo.state()');
  const waitState = (check, label) => until(async () => {
    const data = await state();
    return check(data) && data;
  }, label);

  async function click(id) {
    const bounds = await evaluate('wardrobeDemo.bounds(' + JSON.stringify(id) + ')');
    const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    await send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
  }

  async function checkLayout(width) {
    const result = await evaluate('wardrobeDemo.layout()');
    assert.equal(result.innerWidth, width);
    assert.equal(result.scrollWidth, width);
    for (const { id, x, y, width: w, height: h } of result.elements) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= result.innerHeight, id + ' clipped');
      if (id === 'primary' || id === 'preview' || id === 'retry') assert.ok(h >= 44, id + ' too short');
    }
    return result;
  }

  await size(480, 880);
  await openFixture('interactive-proof');
  const locked = await state();
  assert.equal(locked.previewDisabled && locked.primaryDisabled, true);
  assert.match(locked.status, /Clearing Level 5/);
  const preUnlock = await evaluate('wardrobeDemo.denied()');
  assert.deepEqual(preUnlock, ['wardrobe-locked', 'wardrobe-locked']);
  const balances = await evaluate('wardrobeDemo.replayThroughLevelFive()');
  assert.deepEqual(balances, [20, 40, 60, 80, 100]);
  const won = await state();
  assert.equal(won.snapshot.resume.attempt.state.outcome.status, 'won');
  assert.deepEqual(won.snapshot.progress.unlocks, { mainMenu: true, catWardrobe: true });
  assert.equal(won.snapshot.resume.attempt.state.level, 5);
  assert.equal(await evaluate('wardrobeDemo.equipWithoutOwnership()'), 'wardrobe-unowned');
  const initial = won;
  assert.equal(initial.balance, '100 coins');
  assert.equal(initial.visual || initial.menu, false);
  assert.equal(await evaluate('wardrobeDemo.snapshot().progress.wardrobe.bowTieOwned'), false);
  await click('preview');
  const preview = await waitState(value => value.visual, 'preview');
  assert.equal(preview.previewPressed, true);
  assert.equal(preview.menu, false);
  assert.deepEqual(preview.snapshot, initial.snapshot);
  const desktop = await checkLayout(480);
  await capture('portrait-desktop-preview');
  await evaluate('window.resizeEvents = 0; addEventListener("resize", () => window.resizeEvents++); true');
  await size(320, 700);
  await until(() => evaluate('window.resizeEvents > 0'), 'resize event on the loaded page');
  const narrow = await checkLayout(320);
  assert.equal((await state()).previewPressed, true);
  await capture('portrait-320-live-resize-preview');
  await size(480, 880);

  await evaluate('wardrobeDemo.failNextAck()');
  await click('primary');
  const failure = await waitState(value => value.retry, 'retry control after a lost acknowledgement');
  assert.match(failure.status, /Retry to check the save/);
  assert.deepEqual(failure.snapshot, initial.snapshot);
  assert.equal(failure.menu, false);
  await size(320, 700);
  const narrowRetry = await checkLayout(320);
  await capture('purchase-retry');
  await click('retry');
  const bought = await waitState(value => value.ownership === 'Owned · Unequipped', 'recovered ownership');
  assert.equal(bought.balance, '0 coins');
  assert.equal(bought.menu, false);
  assert.equal(bought.snapshot.revision, initial.snapshot.revision + 1);
  assert.deepEqual(bought.snapshot.resume, initial.snapshot.resume);
  await click('preview');
  assert.equal((await state()).visual, false);
  await size(480, 880);
  await capture('menu-unequipped');
  await click('primary');
  const equipped = await waitState(value => value.menu && value.ownership === 'Owned · Equipped', 'equipped portrait and menu');
  assert.equal(equipped.balance, '0 coins');
  assert.equal(equipped.visual, true);
  await capture('menu-equipped');
  await reloadFixture();
  assert.equal((await state()).menu, true);
  assert.equal((await state()).ownership, 'Owned · Equipped');
  await click('primary');
  const unequipped = await waitState(value => !value.menu && value.ownership === 'Owned · Unequipped', 'unequipped portrait and menu');
  assert.equal(unequipped.balance, '0 coins');
  assert.equal(unequipped.visual, false);
  await reloadFixture();
  assert.equal((await state()).visual, false);
  assert.deepEqual((await state()).snapshot, unequipped.snapshot);

  await openFixture('race-proof');
  await evaluate('wardrobeDemo.replayThroughLevelFive()');
  const raceBefore = await state();
  const race = await evaluate('wardrobeDemo.racePurchase()');
  const raceAfter = await state();
  assert.deepEqual(race, ['saved', 'stale']);
  assert.equal(raceAfter.balance, '0 coins');
  assert.equal(raceAfter.snapshot.revision, raceBefore.snapshot.revision + 1);
  assert.equal(raceAfter.ownership, 'Owned · Unequipped');
  assert.deepEqual(raceAfter.snapshot.resume, raceBefore.snapshot.resume);

  await openFixture('legacy-proof');
  await evaluate('wardrobeDemo.replayThroughLevelFive()');
  const legacy = await evaluate(`(async () => {
    const { IndexedDbCampaignStore } = await import('/src/platform/CampaignSave.ts');
    const { CampaignSession } = await import('/src/application/CampaignSession.ts');
    const name = 'bauble-bandit-wardrobe-demo-legacy-proof';
    const store = new IndexedDbCampaignStore(name);
    const open = () => CampaignSession.open(store);
    const native = async (mode, operation) => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open(name, 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const transaction = database.transaction('campaign', mode);
          const request = operation(transaction.objectStore('campaign'));
          transaction.oncomplete = () => resolve(request.result);
          transaction.onabort = () => reject(transaction.error);
        });
      } finally { database.close(); }
    };
    const getRaw = () => native('readonly', records => records.get('current'));
    async function setV1() {
      const { levelDefinitionVersion, clearedThrough, revision, attempt } = await getRaw();
      await native('readwrite', records => records.put({ version: 1, levelDefinitionVersion, clearedThrough, revision, attempt }, 'current'));
    }
    const before = (await open()).snapshot;
    await setV1();
    const won = await open();
    const v1WinReadOnly = (await getRaw()).version === 1;
    const exactWin = JSON.stringify(won.snapshot) === JSON.stringify(before);
    const advance = (await won.advance()).status;
    await setV1();
    const route = await open();
    const v1RouteReadOnly = (await getRaw()).version === 1;
    const routeBeforePurchase = route.snapshot.resume;
    const buy = (await route.buyBowTie()).status;
    const raw = await getRaw();
    return { v1WinReadOnly, exactWin, advance, v1RouteReadOnly, routeBeforePurchase, buy, versionAfterPurchase: raw.version,
      routeAfterPurchase: (await open()).snapshot.resume, balance: route.snapshot.progress.coinBalance };
  })()`);
  assert.deepEqual(legacy, {
    v1WinReadOnly: true, exactWin: true, advance: 'saved', v1RouteReadOnly: true,
    routeBeforePurchase: { kind: 'route', level: 6 }, buy: 'saved', versionAfterPurchase: 2,
    routeAfterPurchase: { kind: 'route', level: 6 }, balance: 0,
  });

  let normalGame = { skipped: true };
  if (!fixtureOnly) {
    const root = new URL('/', origin);
    assert.equal((await send('Page.navigate', { url: root.href })).errorText, undefined);
    await until(() => evaluate(`
      document.readyState === 'complete' && document.querySelector('#game')?.width >= 480 &&
      performance.getEntriesByType('resource').some(e => e.name.includes('/src/main.ts'))
    `), 'the standard game entry');
    await delay(2200);
    normalGame = await evaluate(`({
      canvasCount: document.querySelectorAll('canvas').length,
      wardrobeModuleLoaded: performance.getEntriesByType('resource').some(e => e.name.includes('BaubleWardrobe.ts')),
      primaryEntryLoaded: performance.getEntriesByType('resource').some(e => e.name.includes('/src/main.ts')),
    })`);
    assert.deepEqual(normalGame, { canvasCount: 1, wardrobeModuleLoaded: false, primaryEntryLoaded: true },
      'The original entry smoke expects pre-routing source. Use --fixture-only after Assignment 4 changes the entry.');
    await capture('normal-game-entry');
  }
  assert.deepEqual(errors, []);

  const { product } = await send('Browser.getVersion');
  const proof = {
    origin, product, preUnlock, balances, desktop, narrow, narrowRetry, legacy,
    liveResize: { sameDocument: true, resizeEventObserved: true, previewPreserved: true },
    previewIsolation: true,
    recovery: { status: failure.status, debit: 100, ownership: bought.ownership, revisionIncrease: 1, sameAttempt: true },
    equip: { balanceAfterEquip: equipped.balance, menuTieVisible: true, persistedAcrossReload: true },
    unequip: { balanceAfterUnequip: unequipped.balance, menuTieVisible: false, persistedAcrossReload: true },
    race: { outcomes: race, debit: 100, ownership: raceAfter.ownership, revisionIncrease: 1, sameAttempt: true },
    normalGame, errors,
  };
  await writeFile(join(folder, fixtureOnly ? 'verification-fixture.json' : 'verification.json'), JSON.stringify(proof, null, 2) + '\n');
  console.log(JSON.stringify(proof, null, 2));
} finally {
  if (send && connection?.readyState === WebSocket.OPEN) {
    void send('Browser.close').catch(() => {});
    await Promise.race([exited, delay(4000)]);
  }
  connection?.close();
  if (edge.exitCode === null) edge.kill();
  await exited.catch(() => {});
  server?.kill();
  const cleaned = await realpath(profile);
  const relativeProfile = relative(await realpath(folder), cleaned);
  assert.ok(relativeProfile.startsWith('edge-profile-') && !relativeProfile.includes(sep));
  await rm(cleaned, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
