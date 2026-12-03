import { expect, it } from 'vitest';
import { IdleHintPlayback } from '../src/application/IdleHintPlayback';
import { PlaySession } from '../src/application/PlaySession';
import { collectStars, createGame, legalMoves, starsRequired } from '../src/domain';

function later(level = 10, reward: () => Promise<'cancelled'> = async () => 'cancelled') {
  const game = createGame(1); let director = game.director;
  while (director.level < level) director = collectStars(director, starsRequired(director.level)!);
  return new PlaySession({ ...game, director }, reward);
}
it('starts subtly at15s, ramps to the level wait and stays bounded despite repeated pointer resets', () => {
  const board = createGame(1).board, hint = new IdleHintPlayback(60000);
  hint.advanceAttention(14999, board); expect(hint.attention).toBe(false); expect(hint.urgency).toBe(0);
  hint.interact(); hint.advanceAttention(1, board); expect(hint.attention).toBe(true); expect(hint.urgency).toBe(0);
  hint.advanceAttention(22500, board); expect(hint.urgency).toBe(.5);
  hint.interact(); hint.advanceAttention(22500, board); expect(hint.urgency).toBe(1);
  hint.advanceAttention(1000000, board); expect(hint.urgency).toBe(1);
});
it('uses a minimum5s ramp near the15s threshold and resets only for accepted/new boards', () => {
  const board = createGame(1).board, hint = new IdleHintPlayback(19000);
  hint.advanceAttention(17500, board); expect(hint.urgency).toBe(.5);
  hint.acceptedMove(25000); expect(hint.attention).toBe(false);
  hint.advanceAttention(20000, board); expect(hint.urgency).toBe(.5);
  hint.advanceAttention(1, createGame(2).board); expect(hint.attention).toBe(false);
});
it.each(['manual', 'automatic'] as const)('a visible %s clue permanently ends attention for that board', kind => {
  const board = createGame(1).board, hint = new IdleHintPlayback(60000);
  hint.advanceAttention(30000, board); expect(hint.attention).toBe(true);
  if (kind === 'manual') hint.show(board); else hint.advance(60000, board);
  expect(hint.frame).toBeDefined(); expect(hint.attention).toBe(false);
  hint.interact(); hint.advanceAttention(1000000, board); expect(hint.attention).toBe(false); expect(hint.urgency).toBe(0);
});
it('keeps struggle time through held/rejected full-wrap drags and freezes it during replay/pause/ad requests', async () => {
  let finish!: (result: 'cancelled') => void;
  const session = later(10, () => new Promise(resolve => { finish = resolve; }));
  session.update(10000); session.begin(1, .5, .5); session.move(1, 6.5, .5); session.update(5000);
  expect(session.hintAttention).toBe(true); expect(session.hintUrgency).toBe(0);
  session.end(1); expect(session.locked).toBe(true); session.update(5000); expect(session.hintUrgency).toBe(0);
  session.interact(); session.update(4500); const urgency = session.hintUrgency; expect(urgency).toBe(.1);
  session.pause(); session.update(99999); expect(session.hintAttention).toBe(false); session.resume(); expect(session.hintUrgency).toBe(urgency);
  const request = session.requestHint(); session.update(99999); expect(session.hintAttention).toBe(false);
  finish('cancelled'); await request; expect(session.hintUrgency).toBe(urgency);
});
it('an accepted match resets attention before replay and a new session starts fresh', () => {
  const session = later(); session.update(30000); expect(session.hintAttention).toBe(true);
  const move = legalMoves(session.state.board)[0], x = move.axis === 'row' ? .5 : move.index + .5, y = move.axis === 'row' ? move.index + .5 : .5;
  session.begin(2, x, y); session.move(2, x + (move.axis === 'row' ? move.offset : 0), y + (move.axis === 'column' ? move.offset : 0)); session.end(2);
  expect(session.state.director.acceptedMoves).toBe(1); session.update(10000); expect(session.hintAttention).toBe(false);
  expect(later().hintAttention).toBe(false);
});
it('does not accumulate attention during blocked reaction or terminal gameplay', () => {
  const game = createGame(1), id = game.board.cells[0]!, board = { ...game.board, pieces: { ...game.board.pieces, [id]: { ...game.board.pieces[id], locked: true } } };
  const session = new PlaySession({ ...game, board, director: { ...game.director, level: 10 } });
  session.update(14999); session.begin(1, .5, .5); session.move(1, .9, .5); session.update(900); expect(session.hintAttention).toBe(false);
  session.update(1); expect(session.hintAttention).toBe(true);
  const terminal = new PlaySession({ ...game, gameOver: true }); terminal.update(99999); expect(terminal.hintAttention).toBe(false);
});
