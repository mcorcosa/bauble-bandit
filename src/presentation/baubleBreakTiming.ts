import type { Piece } from '../domain';

export const SHELL_SPLIT_MS = 112;
export const SHELL_SPARK_MS = 184;
export const SHELL_GONE_MS = 326;

export function breaksBaubleShell(piece: Piece): boolean {
  return !piece.locked && !piece.booster;
}
