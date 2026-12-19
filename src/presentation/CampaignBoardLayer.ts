import type { Container, Texture } from 'pixi.js';
import type { BlockerBreakPlayback } from '../application/BlockerBreakPlayback';
import type { PlayFrame } from '../application/PlaySession';
import type { BoosterKind } from '../domain/boosters';
import type { BoardProjection } from './BaubleBoardPerspective';
import type { MatchScoreLabel } from './MatchScores';
import type { TileProjection } from './playProjection';

export interface CampaignCatLayer {
  readonly texture: Texture;
  update(deltaMS: number, reduced: boolean): boolean;
}

export interface BoardGlassFrame {
  deltaMS: number;
  touchedId?: string;
}

interface CampaignBoardSurface {
  readonly mascot?: CampaignCatLayer;
  readonly projection: BoardProjection;
  update(frame: PlayFrame, tiles: readonly TileProjection[], density: number, reduced: boolean,
    scores: readonly MatchScoreLabel[], iceBreaks?: BlockerBreakPlayback, glass?: BoardGlassFrame): boolean;
  flush?(): void;
  detach(): void;
  destroy(): void;
}

export interface PixiCampaignBoardLayer extends CampaignBoardSurface {
  readonly root: Container;
  hasReplacement(kind: BoosterKind, color: string): boolean;
  arrivalArt(kind: BoosterKind, color: string): { body: Texture; star: Texture; density: number };
}

export interface TexturedCampaignBoardLayer extends CampaignBoardSurface {
  readonly texture: Texture;
}

export type CampaignBoardLayer = PixiCampaignBoardLayer | TexturedCampaignBoardLayer;
