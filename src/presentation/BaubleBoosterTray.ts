import { Assets, Container, FillGradient, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { CAMPAIGN_BOOSTERS, type BoosterKind } from '../domain/boosters';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';

const ORDER: readonly BoosterKind[] = ['bomb', 'color-sweep', 'crossburst'];
const DRAWER = { x: 20, y: 576, width: 350, height: 66 };
export function boosterTrayCenter(kind: BoosterKind) {
  return { x: DRAWER.x + (ORDER.indexOf(kind) + .5) * DRAWER.width / 3, y: DRAWER.y + 27 };
}
const COLORS = { bomb: 'red', 'color-sweep': 'purple', crossburst: 'blue' };
const PAPER = 0xfff4df, EDGE = 0xcda879;
const drawerPaper = new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0xfffaf0 }, { offset: 1, color: 0xffefd7 }] });
type Art = Readonly<Record<BoosterKind, Texture>>;

/** Reuse the board's baked booster sprites, including their painted shadows and rims. */
export async function loadTrayArt(): Promise<Art> {
  const base = BAUBLE_ASSETS + 'baked/';
  const [atlas, manifest] = await Promise.all([
    Assets.load<Texture>(base + 'boosters.png'),
    fetch(base + 'manifest.json').then(response => {
      if (!response.ok) throw new Error('Booster tray artwork could not load.');
      return response.json() as Promise<{ boosterFrames: Record<string, { x: number; y: number; w: number; h: number }> }>;
    }),
  ]);
  const frame = (kind: BoosterKind) => {
    const { x, y, w, h } = manifest.boosterFrames[`booster-${kind}-${COLORS[kind]}-2`];
    return new Texture({ source: atlas.source, frame: new Rectangle(x, y, w, h) });
  };
  return { bomb: frame('bomb'), 'color-sweep': frame('color-sweep'), crossburst: frame('crossburst') };
}

function caption(parent: Container, value: string, x: number, y: number, size: number, color: number, resolution: number) {
  const label = new Text({ text: value, resolution, style: { fontFamily: BANDIT_FONT, fontWeight: '600', fontSize: size, fill: color } });
  label.anchor.set(.5);
  label.position.set(x, y);
  return parent.addChild(label);
}

function control(parent: Container, name: string, hint: string, x: number, y: number, width: number, height: number, tap?: () => void) {
  const button = new Container({ label: 'control:' + name });
  button.position.set(x, y);
  button.hitArea = new Rectangle(-width / 2, -height / 2, width, height);
  button.eventMode = tap ? 'static' : 'none';
  button.accessible = !!tap;
  button.accessibleHint = hint;
  if (tap) {
    button.cursor = 'pointer';
    button.on('pointertap', tap);
  }
  return parent.addChild(button);
}

function icon(parent: Container, kind: BoosterKind, art: Art | undefined, y: number, size: number, alpha = 1) {
  if (!art) return;
  const piece = new Sprite({ texture: art[kind], anchor: .5, eventMode: 'none' });
  piece.y = y;
  piece.scale.set(size / Math.max(piece.texture.width, piece.texture.height));
  piece.alpha = alpha;
  parent.addChild(piece);
}

function coinFace() {
  return new Graphics({ eventMode: 'none' })
    .circle(12, 0.6, 8).fill(0xc38331)
    .circle(12, -0.5, 7.6).fill(0xffdb7d).stroke({ color: 0xbb7a2c, width: 1 })
    .circle(12, -0.5, 5.5).stroke({ color: 0xd89538, width: 0.9 })
    .poly([12,-4.5, 13.4,-1.7, 16,-.5, 13.4,.8, 12,3.5, 10.6,.8, 8,-.5, 10.6,-1.7]).fill(0xb77b2d);
}

const coinFormat = new Intl.NumberFormat('en');

export function campaignCoinMeter(parent: Container, balance: number, resolution: number): Container {
  const amount = coinFormat.format(balance);
  const description = `Wallet balance, ${amount} ${balance === 1 ? 'coin' : 'coins'}`;
  const meter = parent.addChild(new Container({ label: 'campaign-coin-meter', eventMode: 'none',
    accessible: true, accessibleType: 'section', accessibleHint: description, accessiblePointerEvents: 'none' }));
  const label = caption(meter, `${amount} ${balance === 1 ? 'coin' : 'coins'}`, 26, 0, 15, 0x76522d, resolution);
  label.anchor.x = 0;
  meter.position.set(195 - (4 + label.x + label.width) / 2, 660);
  meter.addChildAt(coinFace(), 0);
  return meter;
}

export function campaignTopControls(parent: Container, pause: () => void, soundOn: () => boolean, toggle: () => void, enabled: boolean) {
  parent.addChild(new Graphics({ eventMode: 'none' }).roundRect(213, 3.5, 108, 30, 15).fill({ color: 0x8c653c, alpha: .22 })
    .roundRect(213, 2, 108, 30, 15).fill(drawerPaper).stroke({ color: EDGE, width: 1 })
    .moveTo(267, 9).lineTo(267, 25).stroke({ color: EDGE, width: 1 }));
  const menu = control(parent, 'Pause', 'Pause game', 240, 27, 54, 54, enabled ? pause : undefined);
  const sound = control(parent, 'Sound', 'Sound', 294, 27, 54, 54, enabled ? toggleSound : undefined);
  menu.addChild(new Graphics().roundRect(-6, -16, 4.5, 13, 1.6).roundRect(1.6, -16, 4.5, 13, 1.6).fill(BANDIT_TEAL));
  const speaker = sound.addChild(new Graphics());
  speaker.y = -2;
  function drawSound() {
    const on = soundOn();
    sound.label = 'control:Sound ' + (on ? 'on' : 'off');
    sound.accessibleHint = on ? 'Mute sound' : 'Enable sound';
    speaker.clear().poly([-8,-10,-5,-10,0,-14,0,-1,-5,-5,-8,-5]).fill(BANDIT_TEAL);
    if (on) speaker.moveTo(3,-11).quadraticCurveTo(7,-7.5,3,-4).moveTo(6,-14).quadraticCurveTo(13,-7.5,6,-1);
    else speaker.moveTo(3,-10.5).lineTo(9,-4.5).moveTo(9,-10.5).lineTo(3,-4.5);
    speaker.stroke({ width: 1.9, color: BANDIT_TEAL, cap: 'round' });
  }
  function toggleSound() { toggle(); drawSound(); }
  drawSound();
}

export function campaignBoosterTray(parent: Container, view: CampaignBoardView, controls: CampaignBoardControls,
  art: Art | undefined, resolution: number) {
  const { x, y, width, height } = DRAWER;
  const paper = parent.addChild(new Graphics({ label: 'campaign-booster-drawer', eventMode: 'none' })
    .roundRect(x, y + 2, width, height, 20).fill({ color: 0x855b27, alpha: .2 })
    .roundRect(x, y, width, height, 20).fill(drawerPaper).stroke({ color: EDGE, width: 1.1 }));
  for (const i of [1, 2]) {
    const split = x + i * width / 3;
    paper.moveTo(split, y + 6).lineTo(split, y + height - 6).stroke({ color: EDGE, width: .9 });
  }
  ORDER.forEach(kind => {
    const { name, level, cost } = CAMPAIGN_BOOSTERS[kind];
    const count = controls.stock[kind];
    const locked = view.playback.state.level < level;
    const hint = locked ? `${name} unlocks at Level ${level}.` : count
      ? `Use ${name}, ${count} owned. Place one on a random bauble.`
      : `Buy ${name} for ${cost} coins. Place one on a random bauble.`;
    const center = boosterTrayCenter(kind);
    const button = control(parent, name, hint, center.x, y + height / 2, width / 3, height,
      controls.busy || controls.boosterArriving ? undefined : () => view.selectBooster(kind));
    icon(button, kind, art, center.y - button.y, 51, count && !locked ? 1 : .48);
    if (locked) {
      caption(button, `Lv. ${level}`, 37, 4, 12, BANDIT_INK, resolution);
    } else if (count) {
      const badgeWidth = Math.max(15, String(count).length * 7 + 4);
      button.addChild(new Graphics({ eventMode: 'none' }).roundRect(19 - badgeWidth / 2, -1.5, badgeWidth, 15, 7.5)
        .fill(BANDIT_TEAL).stroke({ color: PAPER, width: 1.2 }));
      caption(button, String(count), 19, 6, 12, 0xffffff, resolution);
    } else {
      button.addChild(new Graphics({ eventMode: 'none' }).roundRect(9, -5, 44, 17, 8.5)
        .fill(controls.coinBalance >= cost ? BANDIT_TEAL : 0x705844).stroke({ color: PAPER, width: 1.2 }));
      const coin = button.addChild(coinFace());
      coin.scale.set(.74);
      coin.position.set(9, 3.5);
      caption(button, String(cost), 37, 3.5, 13, 0xffffff, resolution);
    }
    caption(button, name, 0, 22, 13.5, BANDIT_INK, resolution);
  });
}
