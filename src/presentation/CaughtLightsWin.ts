import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { winExitOpacity } from './campaignWinTiming';
import { LIGHTS_SCALE } from './BaubleCampaignEvergreen';

export interface TreeLightArt { expression: Texture; halo: Texture; topper: Texture }

const ramp = (age: number, start: number, duration: number) => Math.min(1, Math.max(0, (age - start) / duration));

// Coordinates in the 912px stage artwork. Each run ends where the cord goes behind
// the checklist, the cat or its tail. No light travels across those occluded gaps.
const WIRES = [
  {
    start: 130, duration: 218,
    points: [
      [11,284], [13,312], [22,330], [41,350], [64,375], [92,388], [118,392], [158,395],
      [193,393], [225,385], [252,379], [280,376], [310,375], [338,380], [359,388], [378,401],
      [397,414], [414,418], [431,415], [441,406], [446,394], [443,383], [433,372], [421,367],
      [409,367], [394,374], [384,386], [382,397], [387,407], [400,414], [420,416], [444,411],
      [472,401], [502,392], [527,389], [548,390], [561,394],
    ],
  },
  { start: 340, duration: 85, points: [[763,291], [759,277], [748,265], [737,256], [723,249]] },
  {
    start: 403, duration: 119,
    points: [[787,212], [778,203], [765,195], [742,186], [725,178], [714,169], [706,155], [706,141]],
  },
] as const;
const LAMPS = [
  // Bulb center, halo diameter and ignition time.
  [33,358,77,145],[160,394,60,177],[419,396,103,288],
  [740,211,91,414],[709,123,110,469],
  [850,246,95,502],[805,224,80,532],[890,211,82,550],
  [820,157,86,578],[846,109,82,601],[837,56,192,626],
] as const;
/** A single pass through the existing last-arrival hold. All objects stay outside input. */
export class CaughtLightsWin {
  readonly root = new Container({ label: 'campaign-tree-win', eventMode: 'none', visible: false });
  private cordComplete = false;
  private readonly cord = new Graphics({ label: 'campaign-win-cord' });
  private readonly face: Sprite;
  private readonly topper: Sprite;
  private readonly lamps: Sprite[];

  constructor(art: TreeLightArt, private readonly milestone: boolean) {
    this.root.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.face = new Sprite({ texture: art.expression, label: 'campaign-win-expression' });
    this.face.position.set(481, 135);
    this.root.addChild(this.face, this.cord);
    this.lamps = LAMPS.map(([x, y]) => {
      const bulb = new Sprite({ texture: art.halo, anchor: .5, label: 'campaign-win-lamp' });
      bulb.position.set(x, y);
      return this.root.addChild(bulb);
    });
    this.topper = new Sprite({ texture: art.topper, label: 'campaign-win-topper' });
    this.topper.position.set(801, 24);
    this.root.addChild(this.topper);
  }

  update(age: number, reduced: boolean, gestureOwnsFace = false): void {
    this.root.alpha = winExitOpacity(age);
    this.root.visible = age >= 0 && this.root.alpha > 0;
    if (!this.root.visible) return;
    this.face.visible = !gestureOwnsFace;
    this.face.alpha = reduced ? 1 : ramp(age, 265, 60);
    this.cord.visible = !reduced;
    const ignitionAge = age * 1.55;
    if (!reduced && !this.cordComplete) {
      this.drawCord(ignitionAge);
      this.cordComplete = ignitionAge >= 525;
    }
    this.lamps.forEach((lamp, i) => {
      const [, , size, ignition] = LAMPS[i];
      const warmth = reduced ? ramp(age, 95, 250) : ramp(ignitionAge, ignition, 90);
      lamp.alpha = warmth * (reduced ? .64 : .93);
      const bloom = this.milestone ? 1.38 : 1.13;
      lamp.setSize(size * bloom * (reduced ? 1 : .82 + .18 * warmth));
    });
    this.topper.alpha = reduced ? ramp(age, 95, 250) : ramp(age, 398, 77);
  }

  private drawCord(age: number): void {
    const path = this.cord.clear();
    for (const { start, duration, points } of WIRES) {
      const end = ramp(age, start, duration) * (points.length - 1);
      if (end === 0) continue;
      path.moveTo(points[0][0], points[0][1]);
      const whole = Math.floor(end);
      for (let i = 1; i <= whole; i++) path.lineTo(points[i][0], points[i][1]);
      if (whole < points.length - 1) {
        const [x, y] = points[whole], [nextX, nextY] = points[whole + 1];
        path.lineTo(x + (nextX - x) * (end - whole), y + (nextY - y) * (end - whole));
      }
      path.stroke({ width: this.milestone ? 10 : 8, color: 0xffb438, alpha: .56, cap: 'round', join: 'round' })
        .stroke({ width: 3.2, color: 0xffe890, cap: 'round', join: 'round' });
    }
  }
}
