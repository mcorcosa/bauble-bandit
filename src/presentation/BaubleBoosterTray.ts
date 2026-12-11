import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { CAMPAIGN_BOOSTERS, eligibleBoosterPieces, type BoosterKind } from '../domain/boosters';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';

const ORDER: readonly BoosterKind[] = ['bomb', 'color-sweep', 'crossburst'];
export function boosterTrayCenter(kind: BoosterKind) {
  return { x: 104 + ORDER.indexOf(kind) * 91, y: 626 };
}
const COLORS = { bomb: 'red', 'color-sweep': 'purple', crossburst: 'blue' };
const PAPER = 0xfff4df, EDGE = 0xcda879;
const EFFECT = {
  bomb: 'Match it to blast nearby baubles.',
  'color-sweep': 'Match it to clear baubles of its color.',
  crossburst: 'Match it to clear its row and column.',
};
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

const coinFormat = new Intl.NumberFormat('en');

export function campaignCoinMeter(parent: Container, balance: number, resolution: number): Container {
  const amount = coinFormat.format(balance);
  const description = `Wallet balance, ${amount} ${balance === 1 ? 'coin' : 'coins'}`;
  const meter = parent.addChild(new Container({ label: 'campaign-coin-meter', eventMode: 'none',
    accessible: true, accessibleType: 'section', accessibleHint: description, accessiblePointerEvents: 'none' }));
  const label = caption(meter, amount, 24, 0, 16, BANDIT_INK, resolution);
  label.anchor.x = 0;
  // Keep the full grouped total in the gap between the cat's paw and the right edge.
  if (label.width > 43) label.scale.set(43 / label.width);
  const width = Math.ceil(label.width) + 31;
  meter.position.set(384 - width, 149);
  meter.addChildAt(new Graphics().roundRect(0, -11.5, width, 23, 11.5).fill(PAPER).stroke({ color: EDGE, width: 1 })
    .circle(12, 0.6, 8).fill(0xc38331)
    .circle(12, -0.5, 7.6).fill(0xffdb7d).stroke({ color: 0xbb7a2c, width: 1 })
    .circle(12, -0.5, 5.5).stroke({ color: 0xd89538, width: 0.9 })
    .poly([12,-4.5, 13.4,-1.7, 16,-.5, 13.4,.8, 12,3.5, 10.6,.8, 8,-.5, 10.6,-1.7]).fill(0xb77b2d), 0);
  return meter;
}

export function campaignTopControls(parent: Container, pause: () => void, soundOn: () => boolean, toggle: () => void, enabled: boolean) {
  const menu = control(parent, 'Pause', 'Pause game', 240, 27, 54, 54, enabled ? pause : undefined);
  const sound = control(parent, 'Sound', 'Sound', 298, 27, 54, 54, enabled ? toggleSound : undefined);
  for (const button of [menu, sound]) {
    button.addChild(new Graphics().circle(0, -6, 14.5).fill(EDGE)
      .circle(0, -7.5, 14.5).fill(PAPER).stroke({ width: 1.1, color: EDGE }));
  }
  menu.addChild(new Graphics().roundRect(-5.4, -13.5, 3.8, 12, 1.2).roundRect(1.6, -13.5, 3.8, 12, 1.2).fill(BANDIT_TEAL));
  const speaker = sound.addChild(new Graphics());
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
  ORDER.forEach(kind => {
    const { name, level } = CAMPAIGN_BOOSTERS[kind];
    const count = controls.stock[kind];
    const hint = count ? `${name}, ${count} owned. Place one on a random bauble.`
      : view.playback.state.level < level ? `${name}. Unlocks at Level ${level}.` : `Buy ${name}.`;
    const center = boosterTrayCenter(kind);
    const button = control(parent, name, hint, center.x, center.y + 6, 86, 74,
      controls.busy || controls.shop ? undefined : () => view.selectBooster(kind));
    button.addChild(new Graphics().circle(0, -4, 27).fill(EDGE)
      .circle(0, -6, 27).fill(PAPER).stroke({ width: 1.2, color: EDGE })
      .circle(0, -6, 24).stroke({ width: 1, color: 0xfffcf2 }));
    icon(button, kind, art, -7, 53, count ? 1 : .48);
    button.addChild(new Graphics().circle(21, 8, 10.8).fill(count ? BANDIT_TEAL : 0x246e59).stroke({ color: PAPER, width: 1.7 }));
    if (count) caption(button, String(count), 21, 8, count > 9 ? 12 : 15, 0xffffff, resolution);
    else button.addChild(new Graphics().moveTo(16.6,8).lineTo(25.4,8).moveTo(21,3.6).lineTo(21,12.4)
      .stroke({ width: 2.5, color: 0xffffff, cap: 'round' }));
    caption(button, name, 0, 30, 13, BANDIT_INK, resolution);
  });
  if (controls.shop) purchaseDialog(parent, view, controls, controls.shop, art, resolution);
}

function purchaseDialog(parent: Container, view: CampaignBoardView, controls: CampaignBoardControls,
  kind: BoosterKind, art: Art | undefined, resolution: number) {
  const { name, cost, level } = CAMPAIGN_BOOSTERS[kind];
  const gated = view.playback.state.level < level;
  const short = controls.coinBalance < cost;
  const block = gated ? `Unlocks at Level ${level}` : short ? `Need ${cost - controls.coinBalance} more coins`
    : eligibleBoosterPieces(view.playback.state.board).length ? '' : 'No eligible baubles';
  const modal = parent.addChild(new Container({ label: 'booster-purchase', eventMode: 'static' }));
  modal.hitArea = new Rectangle(0, 0, 390, 680);
  modal.addChild(new Graphics().rect(0, 0, 390, 680).fill({ color: 0x123b35, alpha: .68 })
    .roundRect(35, 185, 320, 313, 24).fill({ color: 0x163630, alpha: .32 })
    .roundRect(35, 180, 320, 313, 24).fill(PAPER).stroke({ width: 2, color: EDGE })
    .roundRect(39, 184, 312, 305, 21).stroke({ width: 1.3, color: 0xfffcf2 }));
  const medallion = modal.addChild(new Container());
  medallion.position.set(195, 234);
  medallion.addChild(new Graphics().circle(0, 0, 36).fill(0xffe6b3).stroke({ color: EDGE, width: 1.1 }));
  icon(medallion, kind, art, 0, 75);
  caption(modal, name, 195, 296, 27, BANDIT_INK, resolution);
  caption(modal, EFFECT[kind], 195, 326, 16, BANDIT_INK, resolution);
  caption(modal, 'Places on a random bauble', 195, 362, 18, BANDIT_INK, resolution);
  caption(modal, `Your balance · ${controls.coinBalance.toLocaleString()} coins`, 195, 388, 16, BANDIT_INK, resolution);
  if (block) caption(modal, block, 195, 415, 16, 0x85501c, resolution);
  const cancel = control(modal, 'Cancel', `${name}, ${cost} coins. Balance ${controls.coinBalance}. ${block}. Cancel.`,
    120, 454, 132, 54, view.cancelBooster);
  const buy = control(modal, 'Buy ' + name, `Place one ${name} on a random bauble for ${cost} coins`, 269, 454, 138, 54,
    block ? undefined : () => view.confirmPurchase(kind));
  cancel.addChild(new Graphics().roundRect(-63,-20,126,40,16).fill(0xfffbf3).stroke({ width: 1.4, color: EDGE }));
  buy.addChild(new Graphics().roundRect(-66,-20,132,40,16).fill(block ? 0xdcd3c2 : BANDIT_TEAL));
  caption(cancel, 'Cancel', 0, 0, 17, BANDIT_INK, resolution);
  caption(buy, `Buy · ${cost} coins`, 0, 0, 17, block ? 0x635d51 : 0xffffff, resolution);
}
