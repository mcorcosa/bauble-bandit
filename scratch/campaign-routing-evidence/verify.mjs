import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const folder = dirname(fileURLToPath(import.meta.url));
const root = join(folder, '../..');
const production = process.argv.includes('--production');
const recordVideo = process.argv.includes('--video');
const software = process.argv.includes('--swiftshader');
const routeOnly = process.argv.includes('--route-only');
const resizeOnly = process.argv.includes('--resize-only');
const viewport = process.argv.find(arg => arg.startsWith('--fresh='))?.split('=')[1];
const customOrigin = process.argv.find(arg => arg.startsWith('http'));
const servePort = process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1] ?? '5187';
const origin = customOrigin ?? ('http://' + (production ? 'bauble-routing.test' : '127.0.0.1') + ':' + servePort);
const edgePath = process.env.CAMPAIGN_EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = await mkdtemp(join(folder, 'edge-profile-'));
const edge = spawn(edgePath, [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--disable-background-networking',
  '--no-default-browser-check', '--no-proxy-server', '--host-resolver-rules=MAP bauble-routing.test 127.0.0.1',
  ...(software ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : []),
  '--force-device-scale-factor=1',
  '--user-data-dir=' + profile, 'about:blank',
], { cwd: root, stdio: 'ignore', windowsHide: true });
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
    await delay(55);
  }
  throw new Error('Timed out waiting for ' + label);
}

const row = (index, offset) => ({ axis: 'row', index, offset });
const column = (index, offset) => ({ axis: 'column', index, offset });
const solutions = [
  [row(2, 1)],
  [column(2, 1), row(1, -1)],
  [column(1, -1), column(2, -1), row(1, -1)],
  [column(3, -1), column(4, -1), column(4, 1), column(3, 1), row(0, 1), column(3, 1), row(3, -1), column(2, 1)],
  [row(4, -1), row(1, 1), column(1, -1), row(4, 1), column(1, -1), column(0, 1), column(0, 1), row(4, 1), column(4, 1)],
];

function inspectScene() {
  const canvas = globalThis.proofApp.canvas;
  const rect = canvas.getBoundingClientRect();
  const content = globalThis.proofApp.stage.children[0];
  const objects = [];
  function visit(item, ancestors) {
    if (!item.visible || !item.renderable) return;
    if (item.label || typeof item.text === 'string') objects.push({ item, ancestors });
    for (const child of item.children ?? []) visit(child, [...ancestors, item.label]);
  }
  visit(content, []);
  const controls = objects.flatMap(({ item }) => {
    if (!item.label?.startsWith('control:') && !['preview', 'primary', 'retry'].includes(item.label)) return [];
    if (!item.hitArea || item.eventMode !== 'static') return [];
    const { x, y, width, height } = item.hitArea;
    const point = item.toGlobal({ x: x + width / 2, y: y + height / 2 });
    return [{
      label: item.label,
      text: item.children.find(child => typeof child.text === 'string')?.text,
      x: rect.x + point.x, y: rect.y + point.y,
    }];
  });
  const board = objects.find(({ item }) => item.label === 'board-input')?.item;
  const left = board?.toGlobal({ x: 0, y: 0 });
  const right = board?.toGlobal({ x: 360, y: 360 });
  return {
    controls,
    text: objects.filter(({ item }) => typeof item.text === 'string' && item.text !== '').map(({ item }) => item.text),
    labels: objects.map(({ item }) => item.label),
    overlayLocations: objects.filter(({ item }) => ['menu-cat-bow-tie', 'wardrobe-bow-tie'].includes(item.label))
      .map(({ item, ancestors }) => [item.label, ...ancestors]),
    board: left && right ? { x: rect.x + left.x, y: rect.y + left.y, edge: right.x - left.x } : null,
    viewport: { width: innerWidth, height: innerHeight, canvasWidth: rect.width, canvasHeight: rect.height,
      scrollWidth: document.documentElement.scrollWidth, timeOrigin: performance.timeOrigin },
  };
}

async function persistedRecord() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('bauble-bandit-campaign');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('campaign').objectStore('campaign').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

let connection;
let send;
let server;
let network;
const errors = [];
const evidence = { origin, backend: software ? 'forced SwiftShader' : 'Edge default WebGL', checkpoints: [], browser: '', errors };
try {
  if (production && !customOrigin) {
    const build = resolve(root, 'scratch/campaign-routing-evidence/build');
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png',
      '.woff2': 'font/woff2', '.m4a': 'audio/mp4',
    };
    network = createServer(async (request, response) => {
      try {
        const path = decodeURIComponent(new URL(request.url, origin).pathname);
        const asset = resolve(build, '.' + (path === '/' ? '/index.html' : path));
        if (!asset.startsWith(build + sep)) {
          response.writeHead(403).end();
          return;
        }
        const data = await readFile(asset);
        response.writeHead(200, {
          'Content-Type': mimeTypes[extname(asset)] ?? 'application/octet-stream',
          'Cache-Control': 'no-store',
        }).end(data);
      } catch {
        response.writeHead(404).end();
      }
    });
    await new Promise((resolve, reject) => {
      network.once('error', reject);
      network.listen(Number(servePort), '127.0.0.1', resolve);
    });
  } else if (!customOrigin) {
    const vite = join(root, 'node_modules/vite/bin/vite.js');
    server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', servePort, '--strictPort'], {
      cwd: root, windowsHide: true, stdio: 'ignore',
    });
    await until(async () => {
      if (server.exitCode !== null) throw new Error('Vite exited before it could serve the campaign.');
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
    clearTimeout(callback.timer);
    if (message.error) callback.reject(new Error(message.error.message));
    else callback.resolve(message.result);
  });
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      commands.delete(id);
      reject(new Error('DevTools did not respond to ' + method + ' ' + (params.expression?.slice(0, 100) ?? '')));
    }, 30000);
    timer.unref();
    commands.set(id, { resolve, reject, timer });
    connection.send(JSON.stringify({ id, method, params }));
  });
  await delay(400);
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  evidence.browser = (await send('Browser.getVersion')).product;
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'globalThis.__PIXI_APP_INIT__ = app => { globalThis.proofApp = app; };',
  });

  async function evaluate(expression) {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result.value;
  }
  const scene = () => evaluate('globalThis.proofApp && (' + inspectScene + ')()');
  const record = () => evaluate('(' + persistedRecord + ')()');
  const waitScene = (predicate, label) => until(async () => {
    const current = await scene();
    return current && predicate(current) && current;
  }, label);
  const hasText = text => view => view.text.includes(text);
  const hasControl = text => view => view.controls.some(control => control.text === text);

  async function size(width, height) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await waitScene(view => view.viewport.canvasWidth === width && view.viewport.canvasHeight === height, 'viewport resize');
  }
  async function capture(name) {
    await delay(150);
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, optimizeForSpeed: true });
    await writeFile(join(folder, name + '.png'), Buffer.from(data, 'base64'));
    return data;
  }
  async function startVideo() {
    await evaluate(`(() => {
      const stream = proofApp.canvas.captureStream(24);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
      const chunks = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      const stopped = new Promise((resolve, reject) => {
        recorder.onstop = () => {
          stream.getTracks().forEach(track => track.stop());
          const reader = new FileReader();
          reader.onerror = reject;
          reader.onloadend = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }));
        };
      });
      globalThis.proofVideo = { recorder, stopped };
      recorder.start();
    })()`);
  }

  async function finishVideo() {
    const data = await evaluate('(proofVideo.recorder.stop(), proofVideo.stopped)');
    assert(data.length > 10_000);
    await writeFile(join(folder, 'l5-clear-and-wardrobe.webm'), Buffer.from(data, 'base64'));
  }

  async function waitHit(label, x, y) {
    await until(async () => await evaluate('(() => {'
      + 'const app = proofApp, point = { x: 0, y: 0 }; app.renderer.events.mapPositionToPoint(point, ' + x + ', ' + y + ');'
      + 'const boundary = app.renderer.events.rootBoundary; if (!boundary.rootTarget) return false;'
      + 'let hit = boundary.hitTest(point.x, point.y);'
      + 'while (hit && hit.label !== ' + JSON.stringify(label) + ') hit = hit.parent; return Boolean(hit); })()'), 'hit area for ' + label);
  }

  async function click(text) {
    const view = await waitScene(hasControl(text), 'button ' + text);
    const { x, y, label } = view.controls.find(control => control.text === text);
    await delay(120);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', buttons: 0, x, y });
    await waitHit(label, x, y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, x, y });
    await delay(60);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, x, y });
  }
  async function drag(shift, touch = false) {
    const { board } = await waitScene(view => view.board && hasControl('Pause')(view), 'playable board');
    const cell = board.edge / 6;
    const row = shift.axis === 'row' ? shift.index : 2;
    const column = shift.axis === 'column' ? shift.index : 2;
    const x = board.x + (column + .5) * cell;
    const y = board.y + (row + .5) * cell;
    const dx = shift.axis === 'row' ? shift.offset * cell : 0;
    const dy = shift.axis === 'column' ? shift.offset * cell : 0;
    await delay(120);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', buttons: 0, x, y });
    await waitHit('board-input', x, y);
    if (touch) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      for (const step of [.35, .7, 1]) {
        await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step, y: y + dy * step, id: 1 }] });
      }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, x, y });
      for (const step of [.35, .7, 1]) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', buttons: 1, x: x + dx * step, y: y + dy * step });
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, x: x + dx, y: y + dy });
    }
  }
  async function reload(expected) {
    const { viewport } = await scene();
    await send('Page.reload', { ignoreCache: true });
    await delay(650);
    return await waitScene(view => view.viewport.timeOrigin !== viewport.timeOrigin && expected(view), 'root reload');
  }

  // Sample the material on all 36 tile centers from the rendered screenshot.
  async function boardPixels(data, board) {
    return await evaluate('((async board => {'
      + ' const pic = new Image(); pic.src = "data:image/png;base64,' + data
      + '"; await pic.decode(); const ctx = new OffscreenCanvas(pic.width, pic.height).getContext("2d"); ctx.drawImage(pic, 0, 0);'
      + ' const cell = board.edge / 6; return Array.from({ length: 36 }, (_, index) => {'
      + ' const col = index % 6, row = Math.floor(index / 6);'
      + ' const sample = ctx.getImageData(Math.round(board.x + (col + .5) * cell) - 2, Math.round(board.y + (row + .34) * cell) - 2, 5, 5).data;'
      + ' let vivid = 0; for (let i = 0; i < sample.length; i += 4) {'
      + ' const rgb = [sample[i], sample[i + 1], sample[i + 2]];'
      + ' if (Math.max(...rgb) - Math.min(...rgb) >= 38) vivid++; }'
      + ' return vivid; }); })(' + JSON.stringify(board) + '))');
  }

  async function checkPaint(name) {
    const view = await scene();
    assert(view.board);
    const pixels = await boardPixels(await capture(name), view.board);
    const painted = pixels.filter(count => count >= 20).length;
    assert.equal(painted, 36, JSON.stringify({ name, pixels, board: view.board, viewport: view.viewport }));
    assert.equal(view.viewport.scrollWidth, view.viewport.width);
    console.log(name + ' · 36 painted tiles');
    evidence.checkpoints.push({ step: name, board: view.board, viewport: view.viewport, painted, pixels });
    return view;
  }

  async function open(width, height) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    assert.equal((await send('Page.navigate', { url: origin + '/' })).errorText, undefined);
    const newBoard = await waitScene(hasText('4 moves'), 'fresh playable Level 1');
    assert(newBoard.labels.includes('idle-hint-arrow'));
    assert(newBoard.labels.includes('campaign-goal:red'));
    assert(!newBoard.labels.includes('star-progress-count'));
    assert.deepEqual(newBoard.overlayLocations, []);
    return await record();
  }

  async function winOne(touch = false, failFirstSave = false) {
    await drag(solutions[0][0], touch);
    if (failFirstSave) {
      await waitScene(hasControl('Retry save'), 'recoverable save error');
      const beforeRetry = await record();
      assert.equal(beforeRetry.clearedThrough, 0);
      assert.equal(beforeRetry.attempt.state.movesRemaining, 4);
      await click('Retry save');
    }
    await waitScene(hasControl('Next Level'), 'real Level 1 win');
    const saved = await record();
    assert.equal(saved.attempt.state.movesRemaining, 3);
    assert.equal(saved.clearedThrough, 1);
    assert.equal(saved.attempt.state.goals[0].collected, 3);
    return saved;
  }

  async function retryOne(initial) {
    const before = await record();
    await click('Retry');
    await waitScene(hasText('4 moves'), 'Level 1 Retry');
    const retried = await record();
    assert.deepEqual(retried.attempt.state, initial.attempt.state);
    assert.notEqual(retried.attempt.id, before.attempt.id);
    return retried;
  }

  if (viewport) {
    const [width, height] = viewport.split('x').map(Number);
    const initial = await open(width, height);
    assert.equal(initial.revision, 1);
    await checkPaint('l1-fresh-' + viewport);
    await winOne(width === 320);
    evidence.checkpoints.push({ step: 'approved swipe mapped', input: width === 320 ? 'touch' : 'mouse', saved: await record() });
  } else {
    const initial = await open(390, 680);
    assert.equal(initial.revision, 1);
    const fresh = await checkPaint('l1-fresh-390x680');
    await click('Pause');
    const paused = await waitScene(hasControl('Resume'), 'locked pause');
    assert.deepEqual(paused.controls.map(control => control.text), ['Resume', 'Retry attempt']);
    await click('Resume');
    await waitScene(hasText('4 moves'), 'paused board resumed');
    assert.deepEqual(await record(), initial);
    await drag(row(0, -1));
    await waitScene(hasText('No match. No move spent.'), 'rejected swipe');
    assert.deepEqual(await record(), initial);
    await evaluate(`(() => {
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        if (this.name === 'bauble-bandit-campaign' && args[1] === 'readwrite') {
          IDBDatabase.prototype.transaction = transaction;
          throw new DOMException('Injected unavailable write', 'UnknownError');
        }
        return transaction.apply(this, args);
      };
    })()`);
    const wonOne = await winOne(false, true);
    assert.equal(wonOne.revision, initial.revision + 1);
    evidence.checkpoints.push({ step: 'native write failure recovered through Retry save' });
    await capture('l1-settled-win');
    if (!routeOnly) {
      await size(320, 568); // Resize the same document after animated replay has settled.
      const liveNarrow = await checkPaint('l1-live-390-to-320');
      assert.equal(liveNarrow.viewport.timeOrigin, fresh.viewport.timeOrigin);
      const retried = await retryOne(initial);
      await winOne(true);
      await size(390, 680); // Grow the same document after a second real animated win.
      const liveWide = await checkPaint('l1-live-320-to-390');
      assert.equal(liveWide.viewport.timeOrigin, fresh.viewport.timeOrigin);
      await retryOne(initial);
      await winOne();
      evidence.checkpoints.push({ step: 'pause gate, rejected swipe, accepted mouse/touch after each resize and Retry',
        sameDocument: true, initial, wonOne, retried });
    } else {
      await retryOne(initial);
      await winOne();
    }
    await click('Next Level');
    await waitScene(hasText('7 moves'), 'Level 2 opening');
    assert((await scene()).text.includes('Slide the third column down one space.'));
    await drag(solutions[1][0]);
    await waitScene(hasText('6 moves'), 'mid-Level 2');
    const midLevel = await record();
    const beforeReload = await scene();
    assert.equal(midLevel.attempt.state.goals[0].collected, 3);
    const afterReload = await reload(hasText('6 moves'));
    assert.deepEqual(await record(), midLevel);
    assert.deepEqual(afterReload.text, beforeReload.text);
    await capture('l2-reloaded');
    evidence.checkpoints.push({ step: 'mid-level exact reload', save: midLevel, text: afterReload.text });
    await drag(solutions[1][1]);
    await click('Next Level');

    console.log('Level 2 resumed and cleared');
    const cleared = [];
    for (const [level, budget] of [[3, 9], [4, 11], [5, 14]]) {
      await waitScene(hasText(budget + ' moves'), 'Level ' + level);
      if (level === 5) {
        await capture('l5-hud');
        if (!routeOnly) {
          await size(320, 568);
          await checkPaint('l5-hud-320');
          await size(390, 680);
        }
      }
      for (const [index, shift] of solutions[level - 1].entries()) {
        console.log('Level ' + level + ', swipe ' + (index + 1));
        if (recordVideo && level === 5 && index === solutions[4].length - 1) await startVideo();
        if (!routeOnly && level === 4 && shift.axis === 'row' && shift.index === 0) {
          const beforeResize = await scene();
          await size(320, 568);
          const resized = await scene();
          assert.equal(beforeResize.viewport.timeOrigin, resized.viewport.timeOrigin);
          await checkPaint('l4-live-resize-top-row');
          await drag(shift);
          await waitScene(hasText((budget - index - 1) + ' moves'), 'accepted top-row pointer swipe following resize');
          const saved = await record();
          assert.equal(saved.attempt.state.movesRemaining, budget - index - 1);
          evidence.checkpoints.push({ step: 'accepted row 0 swipe after in-place resize', revision: saved.revision });
          await size(390, 680);
        } else {
          await drag(shift);
          if (index + 1 < solutions[level - 1].length) {
            await waitScene(hasText((budget - index - 1) + ' moves'), 'settled move ' + (index + 1));
          }
        }
      }
      await waitScene(hasControl(level === 5 ? 'Continue to Level 6' : 'Next Level'), 'Level ' + level + ' clear');
      const saved = await record();
      assert.equal(saved.clearedThrough, level);
      cleared.push({ level, outcome: saved.attempt.state.outcome, goals: saved.attempt.state.goals });
      if (level < 5) await click('Next Level');
    }
    const l5 = await scene();
    assert(l5.text.includes('Level 5 cleared · 100 coins'));
    assert.deepEqual(l5.overlayLocations, []);
    await capture('l5-clear');
    evidence.checkpoints.push({ step: 'genuine five-level clear', cleared, saved: await record() });
    if (!resizeOnly) {
      // The shared Wardrobe view mounts here, through a normal click.
      console.log('Opening Wardrobe from the settled L5 board');
      await click('Cat Wardrobe');
      console.log('Wardrobe pointer event returned');
      const wardrobe = await waitScene(hasText('100 coins'), 'shared Wardrobe');
      assert.deepEqual(wardrobe.overlayLocations, []);
      await capture('wardrobe-before-purchase');
      await click('Preview');
      console.log('Wardrobe Preview pointer event returned');
      assert((await waitScene(hasControl('End preview'), 'bow tie preview')).overlayLocations.some(([name]) => name === 'wardrobe-bow-tie'));
      assert.deepEqual((await record()).wardrobe, { bowTieOwned: false, bowTieEquipped: false });
      console.log('Preview visible, buying');
      await click('Buy · 100 coins');
      await waitScene(hasText('Owned · Unequipped'), 'bow tie purchase');
      assert((await scene()).text.includes('0 coins'));
      await click('Equip');
      console.log('Wardrobe Equip pointer event returned');
      await waitScene(hasText('Owned · Equipped'), 'bow tie equip');
      await capture('wardrobe-equipped');
      await click('Unequip');
      const unequipped = await waitScene(hasText('Owned · Unequipped'), 'bow tie unequip');
      assert(unequipped.text.includes('0 coins'));
      // End the local preview if it survived purchase and the equip toggle.
      if (hasControl('End preview')(unequipped)) await click('End preview');
      assert.deepEqual((await scene()).overlayLocations, []);
      assert.deepEqual((await record()).wardrobe, { bowTieOwned: true, bowTieEquipped: false });
      await click('Equip');
      console.log('Wardrobe Equip pointer event returned');
      await waitScene(hasText('Owned · Equipped'), 'bow tie re-equip');
      if (recordVideo) await finishVideo();
      await size(320, 568);
      await capture('wardrobe-equipped-320');
      await click('Back');
      await waitScene(hasControl('Continue to Level 6'), 'return to Level 5 continuation');
      assert.deepEqual((await scene()).overlayLocations, []);
      await capture('l5-return-from-wardrobe');
      await size(390, 680);
      await click('Continue to Level 6');
      const end = await waitScene(hasText('Level 6'), 'Level 6 destination');
      assert.equal(end.board, null);
      assert.equal((await record()).attempt, null);
      await capture('level-6');
      await click('Back to menu');
      await waitScene(hasControl('Continue'), 'back to menu');
      console.log('Reached Level 6 and returned to menu. Reloading');
      const menu = await reload(hasControl('Continue'));
      assert(menu.overlayLocations.some(([name]) => name === 'menu-cat-bow-tie'));
      await capture('menu-equipped');
      await click('Continue');
      await waitScene(hasText('Level 6'), 'persisted Level 6 destination');
      evidence.checkpoints.push({ step: 'Wardrobe preview, purchase, equip, unequip, return, equipped menu reload and Level 6 reentry',
        menuOverlay: menu.overlayLocations, saved: await record() });
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(join(folder, viewport ? 'verification-' + viewport + '.json' : resizeOnly ? 'verification-resize.json' : 'verification.json'), JSON.stringify(evidence, null, 2));
  process.stdout.write(JSON.stringify({ browser: evidence.browser, checkpoints: evidence.checkpoints.map(item => item.step) }, null, 2) + '\n');
} catch (error) {
  if (send) {
    try {
      const response = await send('Runtime.evaluate', { expression: 'globalThis.proofApp && (' + inspectScene + ')()', returnByValue: true });
      console.error(JSON.stringify({ errors, screen: response.result?.value?.text, controls: response.result?.value?.controls, evidence: evidence.checkpoints.map(item => item.step) }));
    } catch { /* Report the original error below. */ }
  }
  throw error;
} finally {
  if (send && connection?.readyState === WebSocket.OPEN) {
    await Promise.race([send('Browser.close').catch(() => {}), delay(1000)]);
  }
  connection?.close();
  server?.kill();
  network?.closeAllConnections();
  network?.close();
  if (edge.exitCode === null) {
    await Promise.race([exited.catch(() => {}), delay(1000)]);
    if (edge.exitCode === null) edge.kill();
  }
  await exited.catch(() => {});
  // Edge can close child processes after the main process exits.
  const resolvedDir = await realpath(folder), resolvedProfile = await realpath(profile);
  const within = relative(resolvedDir, resolvedProfile);
  assert(within && !within.startsWith('..' + sep) && !within.includes(sep) && within.startsWith('edge-profile-'));
  await rm(resolvedProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 220 });
}
