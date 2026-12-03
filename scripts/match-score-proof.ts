window.addEventListener('unhandledrejection', event => { document.body.textContent = String(event.reason?.stack ?? event.reason); });
/** Synthetic real-Pixi contact sheet; production clear projection/scoring/font, fixture-owned states only. */
import { calculateScore } from '../src/domain/scoring';
import { Application } from 'pixi.js';
import { createGame, type ResolutionEvent } from '../src/domain';
import { PlaySession } from '../src/application/PlaySession';
import { PixiShell } from '../src/presentation/PixiShell';
import { MatchScores, preloadScoreFont } from '../src/presentation/MatchScores';
import { loadPolarArt } from '../src/presentation/PolarArt';
import { createBubbleArt } from '../src/presentation/BubbleArt';
import { loadSoftPenguinArt } from '../src/presentation/SoftPenguinArt';
await preloadScoreFont();
const query = new URLSearchParams(location.search), edge = query.has('edge');
const ages = query.has('contact') ? [70, 170] : [Number(query.get('age') ?? (edge ? 70 : 170))];
for (const age of ages) for (const skin of ['penguins', 'bubbles', 'soft-penguins'] as const) {
  const canvas = age === ages[0] ? document.getElementById(skin) as HTMLCanvasElement : document.createElement('canvas');
  if (age !== ages[0]) document.body.appendChild(canvas);
  canvas.title = `Synthetic ${skin}, ${age}ms ${edge ? 'edge peak' : 'clear / popup'}`;
  const app = new Application();
  await app.init({ canvas, width: 390, height: 680, resolution: 1, preference: 'webgl' });
  const art = skin === 'penguins' ? await loadPolarArt() : skin === 'bubbles' ? createBubbleArt() : await loadSoftPenguinArt();
  let state = createGame(72);
  const cells = edge ? [[0, 1, 2], [33, 34, 35]] : [[6, 7, 8], [22, 23, 24, 25, 26, 27, 28, 29]];
  const groups = cells.map(indices => ({ ids: indices.map(cell => state.board.cells[cell]!), locksCleared: edge ? 3 : 0 }));
  const colors = ['yellow', 'cyan'], pieces = { ...state.board.pieces };
  groups.forEach((group, i) => group.ids.forEach(id => { pieces[id] = { ...pieces[id], color: colors[i], locked: edge }; }));
  state = { ...state, board: { ...state.board, pieces } };
  const session = new PlaySession(state);
  session.pause();
  const scores = new MatchScores(skin, false);
  scores.root.position.set(15, 235);
  const cascade = edge ? 3 : 2, base = calculateScore(groups, cascade), delta = Math.round(base.delta * 1.15);
  const removed = new Set(groups.flatMap(group => group.ids));
  const after = {
    cells: state.board.cells.map(id => id && removed.has(id) ? null : id),
    pieces: Object.fromEntries(Object.entries(pieces).filter(([id]) => !removed.has(id))),
  };
  const event = {
    type: 'clear', cascade, cells: [], movements: [], removed: Array.from(removed, id => pieces[id]), added: [],
    scoreTotal: delta, scoreDelta: delta, score: { ...base, levelMultiplier: 1.15, delta, levelBonus: delta - base.delta },
  } as unknown as ResolutionEvent;
  // Inject only the fixture frame: actual projectTiles clear fade/shrink and matching popup clock.
  Object.defineProperty(session, 'frame', { get: () => ({ board: state.board, transition: { event, after, progress: Math.min(1, age / 190) } }) });
  new PixiShell(app, art).board(session, () => {}, () => {}, () => {});
  app.stage.addChild(scores.root);
  scores.clear(state.board, event);
  scores.advance(age);
  app.render();
  const bounds = scores.root.children.filter(child => child.visible).map(child => child.getBounds());
  document.body.setAttribute(`data-bounds-${skin}-${age}`, String(bounds.every(bound =>
    bound.minX >= 15 && bound.maxX <= 375 && bound.minY >= 235 && bound.maxY <= 595)));
}
