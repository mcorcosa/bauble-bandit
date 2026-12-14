import { BLOCKED_LINE_MS, blockedLinePose } from '../application/BlockedLinePlayback';
import { boosterStrikeTilePoses } from '../application/BoosterStrikePlayback';
import { END_GAME_EMPTY_MS, terminalTile } from '../application/TerminalPlayback';
import type { PlayFrame, PlaySession } from '../application/PlaySession';
import { SIZE, levelMultiplier, starsRequired } from '../domain';
import type { BoosterKind } from '../domain/boosters';
import { tilePopPose } from './TilePopMotion';
import { fallContact, tileFallPose } from './TileFallMotion';

export const TILE_POOL_SIZE = SIZE * (SIZE + 1); // Board identities plus one line of wrap copies or awards.

export interface TileProjection {
  readonly id: string; readonly color: string; readonly locked: boolean; readonly starred: boolean;
  readonly booster?: BoosterKind;
  readonly airborne?: boolean;
  readonly x: number; readonly y: number; readonly alpha: number; readonly scale: number;
  readonly stretchX: number; readonly stretchY: number;
  readonly lockAlpha: number;
  readonly rotation: number;
  readonly blockedAge?: number;
  readonly wrap?: { readonly travel: number; readonly tuck: number; readonly insetX: number; readonly insetY: number };
  readonly matchGlow?: number;
}

const WRAP_DESCENT_CELLS = .49;
const WRAP_SHRINK_CELLS = .19;
const MATCH_PREVIEW_RANGE = .14;
const CAMPAIGN_HINT_CYCLE_MS = 2520;
const CAMPAIGN_HINT_BEAT_MS = 620;
const CAMPAIGN_HINT_SECOND_BEAT_MS = 920;
const CAMPAIGN_HINT_TILE_LAG_MS = 34;

function campaignHintBeat(age: number) {
  const second = age >= CAMPAIGN_HINT_SECOND_BEAT_MS;
  const progress = (age - (second ? CAMPAIGN_HINT_SECOND_BEAT_MS : 0)) / CAMPAIGN_HINT_BEAT_MS;
  if (progress <= 0 || progress >= 1) return;
  const strength = second ? .72 : 1;
  return { progress, envelope: strength * Math.sin(Math.PI * progress) ** 2 };
}

export function campaignHintAlpha(elapsed: number): number {
  const beat = campaignHintBeat(elapsed % CAMPAIGN_HINT_CYCLE_MS);
  return .38 + .60 * (beat?.envelope ?? 0);
}

function smoothStep(value: number): number {
  return value * value * (3 - 2 * value);
}

/** Curve the visible copies under the rim; use the game's existing preview IDs to light matches. */
export function projectBaublePreview(tiles: readonly TileProjection[], { preview, potentialMatches }: Pick<PlayFrame, 'preview' | 'potentialMatches'>, reduced = false): readonly TileProjection[] {
  if (!preview) return tiles;
  const { shift, offset } = preview;
  const row = shift.axis === 'row';
  const error = Math.abs(offset - Math.round(offset));
  const intensity = smoothStep(Math.max(0, 1 - error / MATCH_PREVIEW_RANGE));
  return tiles.map(tile => {
    const moving = !reduced && (row ? tile.y : tile.x) === shift.index;
    const center = (row ? tile.x : tile.y) + .5;
    const edgeDistance = Math.min(center, SIZE - center);
    const travel = moving ? Math.max(0, 1 - Math.max(0, edgeDistance) / WRAP_DESCENT_CELLS) : 0;
    // Let the visible arc lead, then pull the shell down quickly at the crossing.
    const tuck = .32 * travel + .68 * travel ** 5;
    const matchGlow = potentialMatches?.includes(tile.id) ? intensity * (1 - tuck) : 0;
    if (!travel && !matchGlow) return tile;
    // Bend inward before dropping. Near the seam the center is still on the tray side of the lip.
    const inset = (center < SIZE / 2 ? 1 : -1) * .26 * travel ** 2;
    const wrap = travel ? { travel, tuck, insetX: row ? inset : 0, insetY: row ? 0 : inset } : undefined;
    const shrink = travel ? smoothStep(Math.max(0, 1 - Math.max(0, edgeDistance) / WRAP_SHRINK_CELLS)) : 0;
    const lift = reduced ? 0 : .075 * matchGlow;
    return { ...tile, wrap, matchGlow, scale: tile.scale * (1 - .52 * shrink + lift) };
  });
}
/** One projection per visible identity/circular copy. Metadata replacements never spawn tiles. */
export function projectTiles({ board, preview, transition, terminal, blocked, hint, boosterStrike }: PlayFrame, reduced = false): TileProjection[] {
  const tiles: TileProjection[] = [];
  if (terminal && terminal.elapsed >= END_GAME_EMPTY_MS) return tiles;
  const strikePoses = boosterStrike && boosterStrikeTilePoses(boosterStrike);
  const earlyRemoved = boosterStrike?.strike.hits.length
    ? new Set(boosterStrike.strike.hits.filter(hit => hit.atMs <= boosterStrike.age).map(hit => hit.piece.id))
    : transition?.earlyRemoved;
  const releaseFade = transition?.event.type === 'clear' && transition.event.removed.some(piece => piece.locked);
  const matchSizes = transition?.event.type === 'clear'
    ? new Map(transition.event.score?.groups.flatMap(group => group.ids.map(id => [id, group.ids.length] as const)) ?? [])
    : undefined;
  // Settled frames do not need transition target lookups. Avoid allocating a
  // Map (and the intermediate flatMap array) on every idle ticker frame.
  const positions = transition
    ? new Map(transition.after.cells.flatMap((id, i) => id ? [[id, i] as const] : []))
    : undefined;
  const idleHint = !reduced && !preview && !transition && !terminal && !blocked && !boosterStrike ? hint : undefined;
  board.cells.forEach((id, index) => {
    if (!id) return;
    const consumed = earlyRemoved?.has(id);
    // Keep a struck booster continuously visible through its own launch. Its old badges are already consumed.
    const relay = consumed && boosterStrike && boosterStrike.age < (boosterStrike.strike.relayUntil.get(id) ?? 0);
    if (consumed && !relay) return;
    let x = index % SIZE, y = Math.floor(index / SIZE), alpha = 1, scale = 1, rotation = 0, stretchX = 1, stretchY = 1;
    const strike = strikePoses?.get(index);
    if (strike) { x += strike.x; y += strike.y; scale *= strike.scale; rotation += strike.rotation; }
    const piece = transition?.event.type === 'lock' ? transition.after.pieces[id] : board.pieces[id];
    if (terminal) {
      const exit = terminalTile(index, id, terminal.elapsed, reduced);
      x += exit.x; y += exit.y; alpha *= exit.alpha; rotation = exit.rotation;
    }
    let airborne = false;
    let blockedAge: number | undefined;
    if (blocked && blocked.elapsed < BLOCKED_LINE_MS && (blocked.axis === 'row' ? Math.floor(index / SIZE) : index % SIZE) === blocked.index) {
      if (piece.locked) blockedAge = blocked.elapsed;
      else {
        const offset = blockedLinePose(blocked.elapsed, reduced).offset * blocked.direction / 60;
        if (blocked.axis === 'row') x += offset; else y += offset;
      }
    }
    if (idleHint?.boardOnly && !piece.locked) {
      const { shift, elapsed, source, piece: keyPiece } = idleHint;
      const row = shift.axis === 'row';
      if ((row ? y : x) === shift.index) {
        const from = row ? source % SIZE : Math.floor(source / SIZE);
        const lag = Math.abs((row ? x : y) - from) * CAMPAIGN_HINT_TILE_LAG_MS;
        const beat = campaignHintBeat(elapsed % CAMPAIGN_HINT_CYCLE_MS - lag);
        if (beat) {
          const { progress, envelope } = beat;
          const push = Math.sin(progress * Math.PI * 2) * envelope * (1 - .55 * progress);
          const swing = push * Math.sign(shift.offset);
          const key = id === keyPiece;
          const travel = swing * (key ? .26 : .13);
          if (row) x += travel; else y += travel;
          rotation = swing * (key ? .18 : .08);
          scale = 1 + envelope * (key ? .062 : .016);
          const stretch = 1 + push * (key ? .085 : .036);
          stretchX = row ? stretch : 1 / stretch;
          stretchY = 1 / stretchX;
        }
      }
    }
    if (hint && !hint.boardOnly && !reduced && !preview && !transition && !terminal && !blocked) {
      const row = hint.shift.axis === 'row', coordinate = row ? index % SIZE : Math.floor(index / SIZE);
      if ((row ? Math.floor(index / SIZE) : index % SIZE) === hint.shift.index) {
        // Two short, softly enveloped wiggles. A small ripple leads out from the key mover.
        const source = row ? hint.source % SIZE : Math.floor(hint.source / SIZE);
        const lag = Math.abs(coordinate - source) * 18;
        let age = hint.elapsed - 80 - lag;
        if (age >= 600) age = hint.elapsed - 1080 - lag;
        if (age > 0 && age < 600) {
          const t = age / 600, envelope = Math.sin(Math.PI * t) ** 2;
          const swing = Math.sin(t * Math.PI * 4) * envelope * Math.sign(hint.shift.offset);
          const key = id === hint.piece;
          if (row) x += swing * (key ? .04 : .025); else y += swing * (key ? .04 : .025);
          rotation = swing * (key ? .045 : .028);
          scale = 1 + envelope * (key ? .022 : .006);
          stretchX = 1 + swing * .012; stretchY = 1 / stretchX;
        }
      }
    }
    const tile = () => ({ id, color: piece.color, locked: !relay && piece.locked === true, starred: !relay && piece.starred === true, x, y, alpha, scale, stretchX, stretchY, rotation, blockedAge,
      ...(piece.booster ? { booster: piece.booster } : {}),
      ...(airborne ? { airborne } : {}),
      lockAlpha: transition?.event.type === 'lock' && !board.pieces[id].locked && piece.locked ? transition.progress : 1 });
    if (preview && (preview.shift.axis === 'row' ? y : x) === preview.shift.index) {
      if (!reduced) {
        const pull = Math.abs(preview.offset - Math.round(preview.offset)) * .1;
        stretchX = preview.shift.axis === 'row' ? 1 + pull : 1 / (1 + pull);
        stretchY = 1 / stretchX;
      }
      if (preview.shift.axis === 'row') x = ((x + preview.offset) % SIZE + SIZE) % SIZE;
      else y = ((y + preview.offset) % SIZE + SIZE) % SIZE;
      tiles.push(tile());
      tiles.push({ ...tile(), x: preview.shift.axis === 'row' ? x - SIZE : x, y: preview.shift.axis === 'column' ? y - SIZE : y });
    } else {
      if (transition && !transition.anticipation) {
        const target = positions!.get(id), t = transition.progress;
        if (target === undefined) {
          const frozen = releaseFade && piece.locked;
          if (reduced) {
            alpha = frozen ? 1 - Math.max(0, (t - .5) * 2) : 1 - t;
          } else if (frozen && t <= .5) {
            // Hold the original body through the ice rupture's hero phase.
            alpha = 1;
          } else {
            const pose = tilePopPose(frozen ? (t - .5) * 2 : t, matchSizes?.get(id) ?? 3,
              (index % SIZE + Math.floor(index / SIZE)) % 2 ? -1 : 1);
            scale = pose.scale; stretchX = pose.stretchX; stretchY = pose.stretchY;
            alpha = pose.alpha; y += pose.y; rotation = pose.rotation;
          }
        }
        else if (transition.event.type === 'gravity' && Math.floor(target / SIZE) > y) {
          const destination = Math.floor(target / SIZE), pose = tileFallPose(t, destination - y, reduced);
          airborne = !!piece.booster && !reduced && t < fallContact(destination - y);
          y = destination + pose.y;
          if (!piece.locked) { stretchX = pose.stretchX; stretchY = pose.stretchY; }
          else y -= (1 - pose.stretchY) * .38;
        }
        else { x += (target % SIZE - x) * t; y += (Math.floor(target / SIZE) - y) * t; }
      }
      tiles.push(tile());
    }
  });
  if (transition?.event.type === 'clear' && !transition.anticipation) {
    // Earned boosters are visible in their matched cells during the clear, before gravity begins.
    for (const piece of transition.event.added) {
      if (!piece.booster) continue;
      const i = positions!.get(piece.id)!;
      const scale = reduced ? 1 : .86 + .14 * Math.min(1, transition.progress * 3);
      tiles.push({ id: piece.id, color: piece.color, locked: false, starred: false, booster: piece.booster,
        x: i % SIZE, y: Math.floor(i / SIZE), alpha: 1, scale, stretchX: 1, stretchY: 1, rotation: 0, lockAlpha: 1 });
    }
  }
  if (transition?.event.type === 'refill') {
    const counts = Array<number>(SIZE).fill(0);
    for (const piece of transition.event.added) counts[positions!.get(piece.id)! % SIZE]++;
    for (const piece of transition.event.added) {
      const i = positions!.get(piece.id)!, pose = tileFallPose(transition.progress, counts[i % SIZE], reduced);
      tiles.push({ id: piece.id, color: piece.color, locked: piece.locked === true, starred: piece.starred === true, booster: piece.booster,
        ...(piece.booster && !reduced && transition.progress < fallContact(counts[i % SIZE]) ? { airborne: true } : {}), x: i % SIZE,
        y: Math.floor(i / SIZE) + pose.y, alpha: pose.alpha, scale: 1, stretchX: pose.stretchX, stretchY: pose.stretchY, rotation: 0, lockAlpha: 1 });
    }
  }
  return tiles;
}
export function gameplayHud(session: PlaySession) {
  const d = session.state.director, required = starsRequired(d.level);
  const priority = session.feedback.some(item => item.kind === 'level' || item.kind === 'color');
  return {
    collection: priority ? '' : session.feedback.find(item => item.kind === 'star')?.text ?? '',
    collectionPulse: priority ? 0 : session.collectionPulse,
    level: `Level ${d.level}  ×${levelMultiplier(d.level).toFixed(2)}  ★ ${d.stars}/${required}`,
    progress: required === null ? 1 : d.stars / required,
    score: `Score ${session.scoreDisplay.displayed}`,
    scoreFeedback: session.feedback.find(item => item.kind === 'score')?.text ?? '',
    notice: session.feedback.filter(item => item.kind !== 'score' && item.kind !== 'star').map(item => item.text).join(' · '),
    gameOver: session.gameOverReady,
    finalScore: `Final score: ${session.state.score}`,
  };
}
