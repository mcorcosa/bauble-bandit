import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { CAMPAIGN_BOOSTERS, type BoosterKind } from '../domain/boosters';
import { gameLocale } from '../localization/GameLocale';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { BANDIT_INK, BANDIT_TEAL, LANDSCAPE_CAMPAIGN, PORTRAIT_BOOSTER_TRAY } from './BaubleBanditLayout';
import { fitText } from './LocaleText';
import type { LayoutRect } from './layout';
import { campaignWardrobeEntry } from './WardrobeEntry';

const ORDER: readonly BoosterKind[] = ['bomb', 'crossburst', 'color-sweep'];
const LANDSCAPE_TRAY_GAP = 7;
export function boosterTrayCenter(kind: BoosterKind, { x, y, width }: LayoutRect = PORTRAIT_BOOSTER_TRAY, landscape = false) {
  const gap = landscape ? LANDSCAPE_TRAY_GAP : 0;
  const card = (width - 2 * gap) / 3;
  return { x: x + card / 2 + ORDER.indexOf(kind) * (card + gap), y: y + 15 };
}
const COLORS = { bomb: 'red', 'color-sweep': 'purple', crossburst: 'blue' };
const EDGE = 0xcda879;
const CREAM = 0xfff3dc, GOLD = 0xd9ab61, CRANBERRY = 0xc42e43;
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
  const label = new Text({ text: value, resolution, style: { fontFamily: gameLocale.fonts(), fontWeight: '600', fontSize: size, fill: color } });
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
  describeAmount(meter, gameLocale.text('Wallet balance, {amount}', { amount: spokenCoins(balance) }));
  const label = caption(meter, amount, 32, 0, 22, 0x775021, resolution);
  if (gameLocale.language !== 'en') fitText(label, 88, 24);
  label.anchor.x = 0;
  meter.position.set(x - (4 + label.x + label.width) / 2, y);
  const coin = meter.addChildAt(walletCoin(), 0);
  coin.scale.set(1.35);
  coin.x = 14;
  const width = label.x + label.width + 12;
  meter.addChildAt(new Graphics({ eventMode: 'none' })
    .roundRect(-2, -12, width, 28, 14).fill({ color: 0xa57b40, alpha: .14 })
    .roundRect(-2, -14, width, 28, 14).fill(0xfff7e8).stroke({ color: GOLD, width: 1 })
    .moveTo(13,-11).lineTo(width-18,-11).stroke({ color: 0xffffff, alpha: .85, width: 1.2 }), 0);
  return meter;
}

export function campaignTopControls(parent: Container, pause: () => void, soundOn: () => boolean, toggle: () => void,
  enabled: boolean, wardrobe?: { hasNew: boolean; open: () => void }, landscape = false) {
  const box = LANDSCAPE_CAMPAIGN.utility;
  const unit = landscape ? box.width / 2 : 54;
  const width = (wardrobe ? 3 : 2) * unit;
  const utilities = parent.addChild(new Container({ label: 'campaign-utilities' }));
  utilities.position.set(landscape ? box.x - (width - box.width) / 2 : wardrobe ? 213 : 332 - width, landscape ? box.y : 0);
  const top = landscape ? 0 : 2;
  const height = landscape ? box.height : 30;
  const pill = utilities.addChild(new Graphics({ eventMode: 'none' })
    .roundRect(0, top+2, width, height, height/2).fill({ color: 0x92632e, alpha: .22 })
    .roundRect(0, top, width, height, height/2).fill(CREAM).stroke({ color: EDGE, width: 1 })
    .roundRect(2, top+2, width-4, height-4, (height-4)/2).stroke({ color: 0xfffdf5, width: 1.2 })
    .moveTo(unit, top + 7).lineTo(unit, top + height - 7).stroke({ color: EDGE, width: 1 }));
  if (wardrobe) pill.moveTo(2 * unit, top + 7).lineTo(2 * unit, top + height - 7).stroke({ color: EDGE, width: 1 });
  const centerY = landscape ? height / 2 : 27;
  const menu = control(utilities, 'Pause', gameLocale.text('Pause game'), unit / 2, centerY, unit, 54, enabled ? pause : undefined);
  const sound = control(utilities, 'Sound', gameLocale.text('Sound'), 1.5 * unit, centerY, unit, 54, enabled ? toggleSound : undefined);
  if (wardrobe) campaignWardrobeEntry(utilities, 2.5 * unit, centerY, wardrobe.hasNew, enabled ? wardrobe.open : undefined);
  const glyphOffset = landscape ? 9.5 : 0;
  menu.addChild(new Graphics().roundRect(-6, -16 + glyphOffset, 4.5, 13, 1.6)
    .roundRect(1.6, -16 + glyphOffset, 4.5, 13, 1.6).fill(BANDIT_TEAL));
  const speaker = sound.addChild(new Graphics());
  speaker.y = -2 + glyphOffset;
  function drawSound() {
    const on = soundOn();
    sound.label = 'control:Sound ' + (on ? 'on' : 'off');
    sound.accessibleHint = gameLocale.text(on ? 'Mute sound' : 'Enable sound');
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
  // Compact profiles can scale the same logical tray differently. Budget text
  // in screen pixels once when constructing the controls, including on reflow.
  const transform = parent.getGlobalTransform();
  const screenScale = Math.hypot(transform.a, transform.b) || 1;
  const readable = (base: number, pixels: number) => Math.min(22, Math.max(base, pixels / screenScale));
  const buttons: Container[] = [];
  ORDER.forEach(kind => {
    const { level, cost } = CAMPAIGN_BOOSTERS[kind];
    const name = kind === 'crossburst' ? 'Cross' : CAMPAIGN_BOOSTERS[kind].name;
    const localizedName = gameLocale.text(name);
    const count = controls.stock[kind];
    const locked = view.playback.state.level < level;
    const short = controls.coinBalance < cost;
    const hint = locked ? gameLocale.text('{name}. Locked.', { name: localizedName }) : count
      ? gameLocale.text('Use {name}, {count} owned. Place one on a random bauble.', { name: localizedName, count: gameLocale.digits(count) })
      : gameLocale.text(short ? 'Buy {name} for {amount}. Insufficient funds. Place one on a random bauble.'
        : 'Buy {name} for {amount}. Place one on a random bauble.', { name: localizedName, amount: spokenCoins(cost) });
    const center = boosterTrayCenter(kind, bounds, landscape);
    const card = (width - (landscape ? 2 * LANDSCAPE_TRAY_GAP : 0)) / 3;
    const button = control(parent, name, hint, center.x, y + height / 2, card, height,
      locked || controls.busy || controls.boosterArriving ? undefined : () => view.selectBooster(kind));
    buttons.push(button);
    // Include the raised badge's lower shadow in the effective finger target.
    button.hitArea = new Rectangle(-card / 2, -height / 2 - (landscape ? 7 : 0), card, height + (landscape ? 11 : 6));
    button.addChild(new Graphics({ label: 'booster-contact-shadow', eventMode: 'none' })
      .ellipse(0, center.y-button.y+11, landscape ? 15 : 18, 1.8).fill({ color: 0x9c6c30, alpha: locked ? .08 : .12 }));
    icon(button, kind, art, center.y - button.y, landscape ? 34 : 40, locked ? .6 : 1);
    const stateY = height / 2 - (landscape ? 12 : 9);
    const nameLabel = caption(button, localizedName, 0, stateY - 23, readable(landscape ? 19 : 18, 12), BANDIT_INK, resolution);
    nameLabel.label = 'booster-name';
    if (gameLocale.language !== 'en') fitText(nameLabel, card - 6, 21);
    nameLabel.style.trim = true;
    if (locked) {
      button.accessible = true;
      button.accessibleType = 'section';
      button.accessiblePointerEvents = 'none';
      const label = caption(button, gameLocale.text('Level {level}', { level: gameLocale.digits(level) }), gameLocale.rtl ? -7 : 7, stateY, readable(landscape ? 18 : 16, 12), 0x81633d, resolution);
      const lock = button.addChild(new Graphics({ label: 'booster-padlock', eventMode: 'none' })
        .roundRect(-3.3, -7, 6.6, 9, 3.3).stroke({ color: 0x81633d, width: 1.5 })
        .roundRect(-5.4, -1, 10.8, 8, 1.5).fill(0x81633d));
      const lockScale = readable(16, 12) / 16;
      lock.scale.set(lockScale);
      if (gameLocale.language !== 'en') fitText(label, card - 26, 20);
      lock.position.set(label.x + (gameLocale.rtl ? 1 : -1) * (label.width / 2 + 9 * lockScale), stateY);
      label.style.trim = true;
    } else if (count) {
      const stock = caption(button, gameLocale.text('×{count} owned', { count: gameLocale.digits(count) }), 0, stateY, readable(landscape ? 18 : 16, 12), 0xffffff, resolution);
      stock.label = 'booster-stock';
      if (gameLocale.language !== 'en') fitText(stock, card - 21, 19);
      const width = Math.max(66, stock.width + 18);
      stock.style.trim = true;
      button.addChildAt(new Graphics({ label: 'booster-stock-badge', eventMode: 'none' })
        .roundRect(-width/2,stateY-10,width,23,11.5).fill(0x0e4941)
        .roundRect(-width/2,stateY-12,width,23,11.5).fill(BANDIT_TEAL).stroke({ color: 0xc3dfc5, width: .9 }),button.children.length-1);
    } else {
      button.addChild(new Graphics({ label: 'booster-buy-badge', eventMode: 'none' })
        .roundRect(-32,stateY-10,64,23,11.5).fill(short ? 0x8e1c2f : 0x0e4941)
        .roundRect(-32,stateY-12,64,23,11.5).fill(short ? CRANBERRY : BANDIT_TEAL).stroke({ color: CREAM, width: 1.1 })
        .moveTo(-22,stateY-9).lineTo(19,stateY-9).stroke({ color: 0xffffff, alpha: .25, width: 1.1, cap: 'round' }));
      const price = caption(button, coinAmount(cost), 9, stateY-.5, readable(landscape ? 19 : 18, 12), 0xffffff, resolution);
      if (gameLocale.language !== 'en') fitText(price, 39, 19);
      const coin = button.addChild(walletCoin());
      coin.scale.set(.84);
      const bounds = coin.getLocalBounds();
      const coinWidth = bounds.width * coin.scale.x;
      // Centre the whole coin / gap / price run on the control and capsule.
      price.x = (coinWidth + 3) / 2;
      coin.position.set(price.x - price.width / 2 - 3 - coinWidth / 2 - (bounds.x + bounds.width / 2) * coin.scale.x,
        stateY-.5 - (bounds.y + bounds.height / 2) * coin.scale.y);
      price.label = 'booster-price';
      // Centre the loaded font's visible ink, excluding its reserved line space.
      price.style.trim = true;
    }
  });
  // The initial footer is constructed before it joins the scaled campaign root.
  // Rebudget once at attachment, before its first render; later reflows already
  // have that transform. No per-frame typography or interaction changes.
  if (!parent.parent) parent.once('added', () => {
    for (const button of buttons) {
      if (!button.destroyed) { parent.removeChild(button); button.destroy({ children: true }); }
    }
    campaignBoosterTray(parent, view, controls, art, resolution, bounds, landscape);
  });
}
