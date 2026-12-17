import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { Assets, Container, FillGradient, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { CAMPAIGN_BOOSTERS, type BoosterKind } from '../domain/boosters';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK, BANDIT_TEAL, LANDSCAPE_CAMPAIGN, PORTRAIT_BOOSTER_TRAY } from './BaubleBanditLayout';
import { campaignRailPanel } from './BaubleCampaignHud';
import type { LayoutRect } from './layout';
import { campaignWardrobeEntry } from './WardrobeEntry';

const ORDER: readonly BoosterKind[] = ['bomb', 'crossburst', 'color-sweep'];
const LANDSCAPE_TRAY_GAP = 7;
export function boosterTrayCenter(kind: BoosterKind, { x, y, width }: LayoutRect = PORTRAIT_BOOSTER_TRAY, landscape = false) {
  const gap = landscape ? LANDSCAPE_TRAY_GAP : 0;
  const card = (width - 2 * gap) / 3;
  return { x: x + card / 2 + ORDER.indexOf(kind) * (card + gap), y: y + (landscape ? 18 : 23) };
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

export function campaignCoinMeter(parent: Container, balance: number, resolution: number, x = 195, y = 665): Container {
  const amount = coinAmount(balance);
  const meter = parent.addChild(new Container({ label: 'campaign-coin-meter', eventMode: 'none' }));
  describeAmount(meter, `Wallet balance, ${spokenCoins(balance)}`);
  const label = caption(meter, amount, 32, 0, 21, 0x76522d, resolution);
  label.anchor.x = 0;
  meter.position.set(x - (4 + label.x + label.width) / 2, y);
  const coin = meter.addChildAt(walletCoin(), 0);
  coin.scale.set(1.35);
  coin.x = 14;
  return meter;
}

export function campaignTopControls(parent: Container, pause: () => void, soundOn: () => boolean, toggle: () => void,
  enabled: boolean, wardrobe?: { hasNew: boolean; open: () => void }, landscape = false) {
  const box = LANDSCAPE_CAMPAIGN.utility;
  const unit = landscape ? box.width / 2 : 54;
  const width = (wardrobe ? 3 : 2) * unit;
  const utilities = parent.addChild(new Container({ label: 'campaign-utilities' }));
  utilities.position.set(landscape ? box.x - (width - box.width) / 2 : 213, landscape ? box.y : 0);
  const top = landscape ? 0 : 2;
  const height = landscape ? box.height : 30;
  const pill = utilities.addChild(new Graphics({ eventMode: 'none' }).roundRect(0, top + 1.5, width, height, 15)
    .fill({ color: 0x8c653c, alpha: .22 }).roundRect(0, top, width, height, 15)
    .fill(drawerPaper).stroke({ color: EDGE, width: 1 })
    .moveTo(unit, top + 7).lineTo(unit, top + height - 7).stroke({ color: EDGE, width: 1 }));
  if (wardrobe) pill.moveTo(2 * unit, top + 7).lineTo(2 * unit, top + height - 7).stroke({ color: EDGE, width: 1 });
  const centerY = landscape ? height / 2 : 27;
  const menu = control(utilities, 'Pause', 'Pause game', unit / 2, centerY, unit, 54, enabled ? pause : undefined);
  const sound = control(utilities, 'Sound', 'Sound', 1.5 * unit, centerY, unit, 54, enabled ? toggleSound : undefined);
  if (wardrobe) campaignWardrobeEntry(utilities, 2.5 * unit, centerY, wardrobe.hasNew, enabled ? wardrobe.open : undefined);
  const glyphOffset = landscape ? 9.5 : 0;
  menu.addChild(new Graphics().roundRect(-6, -16 + glyphOffset, 4.5, 13, 1.6)
    .roundRect(1.6, -16 + glyphOffset, 4.5, 13, 1.6).fill(BANDIT_TEAL));
  const speaker = sound.addChild(new Graphics());
  speaker.y = -2 + glyphOffset;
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
  art: Art | undefined, resolution: number, bounds = PORTRAIT_BOOSTER_TRAY, landscape = false) {
  const { y, width, height } = bounds;
  ORDER.forEach(kind => {
    const { name, level, cost } = CAMPAIGN_BOOSTERS[kind];
    const count = controls.stock[kind];
    const locked = view.playback.state.level < level;
    const short = controls.coinBalance < cost;
    const hint = locked ? `${name}. Locked.` : count
      ? `Use ${name}, ${count} owned. Place one on a random bauble.`
      : `Buy ${name} for ${spokenCoins(cost)}. ${short ? 'Insufficient funds. ' : ''}Place one on a random bauble.`;
    const center = boosterTrayCenter(kind, bounds, landscape);
    const card = (width - (landscape ? 2 * LANDSCAPE_TRAY_GAP : 0)) / 3;
    const button = control(parent, name, hint, center.x, y + height / 2, card, height,
      locked || controls.busy || controls.boosterArriving ? undefined : () => view.selectBooster(kind));
    if (landscape) campaignRailPanel(button.addChild(new Graphics({ eventMode: 'none' })), -card / 2, -height / 2, card, height, 12);
    const row = landscape ? button.addChild(new Container({ eventMode: 'none' })) : button;
    if (landscape) row.position.set(-29, -7);
    icon(row, kind, art, center.y - button.y + (landscape ? 7 : 0), landscape ? 35 : 44, count && !locked ? 1 : .48);
    if (locked) {
      button.accessible = true;
      button.accessibleType = 'section';
      button.accessiblePointerEvents = 'none';
      const lock = row.addChild(new Graphics({ label: 'booster-padlock', eventMode: 'none' })
        .roundRect(-4.5, -9, 9, 12, 4.5).stroke({ color: PAPER, width: 4.5 })
        .roundRect(-4.5, -9, 9, 12, 4.5).stroke({ color: BANDIT_TEAL, width: 2.5 })
        .roundRect(-8, -1, 16, 12, 3).fill(BANDIT_TEAL).stroke({ color: PAPER, width: 1.4 })
        .circle(0, 3.5, 1.6).fill(PAPER)
        .roundRect(-.8, 3.5, 1.6, 4, .6).fill(PAPER));
      lock.position.set(19, 0);
    } else if (count) {
      const badgeWidth = Math.max(19, String(count).length * 9 + 5);
      row.addChild(new Graphics({ eventMode: 'none' }).roundRect(19 - badgeWidth / 2, -3, badgeWidth, 18, 9)
        .fill(BANDIT_TEAL).stroke({ color: PAPER, width: 1.2 }));
      caption(row, String(count), 19, 6, 16, 0xffffff, resolution);
    } else {
      if (landscape) row.x += 8;
      row.addChild(new Graphics({ label: 'booster-buy-badge', eventMode: 'none' }).roundRect(9, -6.5, 44, 20, 10)
        .fill(short ? 0xc52c3b : BANDIT_TEAL).stroke({ color: PAPER, width: 1.2 }));
      const coin = row.addChild(walletCoin());
      coin.scale.set(.74);
      const bounds = coin.getLocalBounds();
      coin.position.set(18, 3.5 - (bounds.y + bounds.height / 2) * coin.scale.y);
      const price = caption(row, coinAmount(cost), 37, 3.5, 16, 0xffffff, resolution);
      price.label = 'booster-price';
      // Centre the loaded font's visible ink, excluding its reserved line space.
      price.style.trim = true;
    }
    caption(button, name, 0, landscape ? 15 : 23, landscape ? 15 : 16, BANDIT_INK, resolution).label = 'booster-name';
  });
}
