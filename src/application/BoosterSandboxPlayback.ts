import { findMatchGroups, legalMoves, shiftBoard, SIZE, type Board, type ResolutionEvent, type Shift } from '../domain';
import { attemptBoosterSandboxShift, createBoosterSandbox, type BoosterSandboxAttempt } from '../domain/boosterSandbox';
import { boosterForGroup, type BoosterKind } from '../domain/boosters';
import { SlidePlayback } from './CampaignPlayback';
import { planBoosterStrike } from './BoosterStrikePlayback';

const openingSlides: Record<BoosterKind, Shift> = {
  bomb: { axis: 'row', index: 2, offset: -1 },
  crossburst: { axis: 'column', index: 4, offset: -1 },
  'color-sweep': { axis: 'row', index: 2, offset: -2 },
};

function cueForShift(shift: Shift) {
  const start = shift.offset > 0 ? 1 : 4;
  const end = start + shift.offset;
  const row = shift.axis === 'row';
  return {
    shift,
    source: row ? shift.index * SIZE + start : start * SIZE + shift.index,
    destination: row ? shift.index * SIZE + end : end * SIZE + shift.index,
  };
}

function findBoosterSlide(state: BoosterSandboxAttempt, kind: BoosterKind): Shift | undefined {
  if (state.score === 0) return openingSlides[kind];
  const moves = legalMoves(state.board).map(shift => shift.offset > 3 ? { ...shift, offset: shift.offset - SIZE } : shift)
    .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset));
  if (Object.values(state.board.pieces).some(piece => piece.booster === kind)) {
    const firingMove = moves.find(shift => {
      const move = attemptBoosterSandboxShift(state, shift, shift.offset > 0 ? 1.5 : 4.5);
      return move.accepted && move.events.some(event => event.boosterBlasts?.some(blast => blast.kind === kind));
    });
    if (firingMove) return firingMove;
  }
  return moves.find(shift => findMatchGroups(shiftBoard(state.board, shift)).some(group => boosterForGroup(group.length) === kind));
}

export class BoosterSandboxPlayback extends SlidePlayback<BoosterSandboxAttempt> {
  private suggestion?: ReturnType<typeof cueForShift>;

  protected override boosterStrike(board: Board, event: ResolutionEvent, reduced: boolean) {
    return planBoosterStrike(board, event, reduced);
  }

  constructor(reduced: boolean, setNotice: (notice: string) => void) {
    super(createBoosterSandbox(), () => true, (shift, swipeStart) => {
      this.suggestion = undefined;
      const move = attemptBoosterSandboxShift(this.state, shift, swipeStart);
      if (move.accepted) {
        setNotice('');
        this.replay(move, shift);
      } else {
        setNotice(move.reason === 'locked' ? 'That line is frozen.' : 'No match. Try another slide.');
        this.reject(shift, move.reason);
      }
    }, reduced, () => this.suggestion);
  }

  suggest(kind: BoosterKind): Shift | undefined {
    const shift = findBoosterSlide(this.state, kind);
    this.suggestion = shift ? cueForShift(shift) : undefined;
    return shift;
  }
}
