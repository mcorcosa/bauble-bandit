import { Container, Graphics, type Texture } from 'pixi.js';
import { achievementBook } from '../application/CampaignAchievements';
import { BAKED_CAMPAIGN_MATERIALS, type BaublePalette } from './BaubleBanditArt';
import { COLLECTIBLE_STAR_COLORS, COLLECTIBLE_STAR_POINTS } from './CollectibleStarArt';

const ink = 0x513b33, brass = 0xd59a42, honey = 0xffdd85, cream = 0xfff5dc, teal = 0x287a72;
const edge = { color: ink, width: 1.55, join: 'round', cap: 'round' } as const;
const iceEdge = { ...edge, color: 0x407184 };

// Derive ranks from the ordered live tiers so a change in the target prices
// or the number of ranks doesn't require a second copy of the thresholds.
const iconTiers = new Map<string, { metric: string; rank: number }>();
const ranks = new Map<string, number>();
for (const { id } of achievementBook({}, 0, [])) {
  const metric = id.slice(0, id.lastIndexOf('-'));
  const rank = (ranks.get(metric) ?? 0) + 1;
  ranks.set(metric, rank);
  iconTiers.set(id, { metric, rank });
}

function starPoints(x: number, y: number, radius: number) {
  return COLLECTIBLE_STAR_POINTS.flatMap(p => [x + p.x * radius / 10, y + p.y * radius / 10]);
}

function star(g: Graphics, x: number, y: number, radius: number, texture?: Texture) {
  if (texture) {
    g.texture(texture, 0xffffff, x - radius, y - radius, radius * 2, radius * 2);
    return;
  }
  const points = starPoints(x, y, radius);
  g.poly(points).fill(COLLECTIBLE_STAR_COLORS.gold).stroke({ ...edge, color: COLLECTIBLE_STAR_COLORS.edge });
  g.moveTo(x - radius * .26, y - radius * .27).lineTo(x, y - radius * .68)
    .stroke({ color: COLLECTIBLE_STAR_COLORS.highlight, width: 1.7, cap: 'round' });
}

function cap(g: Graphics, x: number, y: number) {
  g.roundRect(x - 4.7, y, 9.4, 5.3, 2).fill(brass).stroke(edge);
  g.moveTo(x - 2.2, y + 1.8).lineTo(x + 1.3, y + 1.8).stroke({ color: honey, width: 1.3, cap: 'round' });
}

function collector(g: Graphics, material: BaublePalette[keyof BaublePalette]) {
  const { body, shade, paint, marking } = material;
  cap(g, -2, -15.6);
  g.circle(-2, .5, 12.4).fill(shade).stroke(edge);
  g.ellipse(-2.6, -.5, 11.6, 11.1).fill(body);
  const print = { color: paint, width: 2.7, cap: 'round', join: 'round' } as const;
  switch (marking) {
    case 'rings':
      g.circle(-2, .5, 6).stroke(print).circle(-2, .5, 1.8).fill(paint);
      break;
    case 'petals':
      g.moveTo(-6, -4).lineTo(2, 4).moveTo(2, -4).lineTo(-6, 4).stroke({ ...print, width: 3.8 });
      break;
    case 'star':
      g.poly(starPoints(-2, .5, 8)).fill(paint);
      break;
    case 'bands':
      g.moveTo(-11, 1).lineTo(6, -5).moveTo(-9, 6).lineTo(7, .4).stroke(print);
      break;
    case 'wave':
      g.moveTo(-12, 1).bezierCurveTo(-5, 9, 0, -7, 8, -.7).stroke({ ...print, width: 3.4 });
      break;
    case 'zigzag':
      g.moveTo(-12, 2).lineTo(-7, -3).lineTo(-2, 3).lineTo(3, -3).lineTo(7.5, 1).stroke(print);
      break;
    case 'dots':
      for (const [x, y] of [[-2,-4],[-7,1],[3,1],[-2,6]]) g.circle(x, y, 2.2).fill(paint);
      break;
    case 'scallops':
      g.moveTo(-12, -1.5).quadraticCurveTo(-7.3, 7, -2.6, -1.5).quadraticCurveTo(2, 7, 7, -1.5).stroke(print);
      break;
    case 'diamonds':
      for (const x of [-8,-1,6]) g.poly([x,-3.3, x+2.9,.7, x,4.7, x-2.9,.7]).fill(paint);
      break;
  }
  g.moveTo(-9.4, -5).quadraticCurveTo(-8.1, -7.5, -5.8, -8.1).stroke({ color: cream, alpha: .8, width: 1.65, cap: 'round' });
}

function bauble(g: Graphics) {
  cap(g, -2, -16);
  g.circle(-2, .5, 12.4).fill(0xc67638).stroke(edge);
  g.ellipse(-2.4, -.7, 11.3, 10.8).fill(0xf0af57);
  // A wide satin sash distinguishes the all-colors shell from the nine printed shells.
  g.moveTo(-13, 1).quadraticCurveTo(-3, 8, 9, 0).lineTo(8, 4.8)
    .quadraticCurveTo(-2, 11, -12, 5.8).closePath().fill(0xbf5c36);
  g.ellipse(-7, -5.1, 2.7, 1.4).fill(cream);
}

function trail(g: Graphics) {
  g.moveTo(-10, -14).lineTo(-10, 12).stroke({ color: ink, width: 3.6, cap: 'round' });
  g.moveTo(-8.5, -12).quadraticCurveTo(-4, -15, 2, -12).quadraticCurveTo(7, -10, 12, -12)
    .lineTo(8, -5).lineTo(12, -.5).quadraticCurveTo(5, 2, -.5, -.8)
    .quadraticCurveTo(-5, -3, -8.5, -.8).closePath().fill(teal).stroke(edge);
  g.circle(-10, -14.6, 2.1).fill(brass);
  g.poly([-4,-10, 2,-6.8, -4,-4]).fill(honey);
  g.roundRect(-15, 9, 16, 4.7, 2).fill(brass).stroke(edge);
}

function ice(g: Graphics, split: boolean) {
  if (split) {
    g.poly([-15,-8, -4,-12, -7,-4, -3,-1, -9,9, -15,6]).fill(0x9bdce5).stroke(iceEdge);
    g.poly([5,-12, 13,-8, 12,5, 2,10, 6,1, 2,-2]).fill(0x71b9ce).stroke(iceEdge);
    g.moveTo(-12,-5).lineTo(-9,-7).moveTo(6,-6).lineTo(9,-7).stroke({ color: 0xf6ffff, width: 2, cap: 'round' });
  } else {
    g.poly([-14,-8, -3,-14, 11,-9, 10,6, -1,12, -14,7]).fill(0x80c4d6).stroke(iceEdge);
    g.poly([-13.5,-8, -3,-13.3, 10,-9, -1,-3.2]).fill(0xd3f4f3);
    g.poly([-1,-3.2, 10,-9, 9.4,5.7, -1,11]).fill(0x5ca4c1);
    g.moveTo(-10,1).lineTo(-6,-1.2).stroke({ color: 0xf5ffff, width: 2.2, cap: 'round' });
  }
}

function match(g: Graphics) {
  for (const [x,y] of [[-2,-7],[-9,3],[4,4]]) {
    g.circle(x, y, 6.7).fill(0xb24b68).stroke(edge);
    g.ellipse(x - 1.8, y - 2, 1.9, 1.4).fill(0xffc7ba);
  }
}

function dominoes(g: Graphics) {
  for (const [x,y,lean] of [[3,-12,4],[-6,-8,6],[-15,-4,8]]) {
    g.poly([x,y, x+4.4,y-1.6, x+lean+4.4,y+12.4, x+lean,y+14]).fill(teal).stroke(edge);
    g.circle(x + 2.3 + lean * .3, y + 3.5, 1.35).fill(cream);
  }
}

function shootingStar(g: Graphics, texture?: Texture) {
  g.moveTo(-15,10).quadraticCurveTo(-6,9, 3,-4).quadraticCurveTo(-.5,6,-5,9)
    .quadraticCurveTo(-10,13,-15,10).closePath().fill(brass).stroke(edge);
  g.moveTo(-13,5).quadraticCurveTo(-8,4,-3,-1).stroke({ color: brass, width: 2, cap: 'round' });
  star(g, 3, -6.4, 9.4, texture);
}

function chain(g: Graphics) {
  const link = (x: number, y: number) => {
    g.moveTo(x-3, y-2).lineTo(x+1.5, y-6).quadraticCurveTo(x+6.6, y-10, x+9, y-5.8)
      .quadraticCurveTo(x+11.5, y-2, x+7.5, y+1.5).lineTo(x+2, y+6)
      .quadraticCurveTo(x-2, y+9, x-4.3, y+5).quadraticCurveTo(x-7, y+1.5, x-3, y-2).closePath();
  };
  for (const [x,y] of [[-8,3],[.5,-5.5]]) {
    link(x,y); g.stroke({ ...edge, width: 5.3 });
    link(x,y); g.stroke({ ...edge, color: brass, width: 2.7 });
  }
}

function whiskers(g: Graphics) {
  g.moveTo(-11,-1).lineTo(-11.5,-13).lineTo(-5,-8.5).quadraticCurveTo(-1,-10,3,-8.5)
    .lineTo(9,-13).lineTo(9,-1).quadraticCurveTo(9,8,-1,9).quadraticCurveTo(-11,8,-11,-1)
    .closePath().fill(0xbe8055).stroke(edge);
  g.ellipse(-4.3, 2.3, 4.7, 3.8).ellipse(2.1, 2.3, 4.7, 3.8).fill(0xffddb1);
  g.moveTo(-4.5,-1.7).quadraticCurveTo(-1,-3.3,2.4,-1.7).quadraticCurveTo(2,0,-1,2.1)
    .quadraticCurveTo(-4.1,0,-4.5,-1.7).fill(ink);
  g.moveTo(-7,.6).lineTo(-15.5,-2).moveTo(-7,3.1).lineTo(-15.5,5)
    .moveTo(4.5,.6).lineTo(13.5,-2).moveTo(4.5,3.1).lineTo(13.5,5).stroke({ ...edge, width: 1.8 });
}

function maker(g: Graphics) {
  g.moveTo(-11,10).lineTo(3,-7).stroke({ ...edge, width: 5.8 });
  g.moveTo(-11,10).lineTo(3,-7).stroke({ color: brass, width: 3, cap: 'round' });
  g.poly([-5,-12, -1,-16, 12,-6, 8,-1]).fill(teal).stroke(edge);
  g.moveTo(-2,-11.8).lineTo(7.6,-4.8).stroke({ color: 0x91cfb0, width: 1.6, cap: 'round' });
}

function bell(g: Graphics) {
  g.circle(-2,9,3.7).fill(brass).stroke(edge);
  g.moveTo(-2,-11).quadraticCurveTo(-2,-17,2,-15).stroke({ color: brass, width: 3, cap: 'round' });
  g.moveTo(-13,5).quadraticCurveTo(-10,2,-9.6,-4).quadraticCurveTo(-8.8,-12,-2,-12)
    .quadraticCurveTo(5,-12,6.6,-4).quadraticCurveTo(7.3,1.8,10,5.4)
    .quadraticCurveTo(10.5,9,-2,9).quadraticCurveTo(-13,9,-13,5).closePath().fill(0xbb224d).stroke(edge);
  g.moveTo(-12,4.9).quadraticCurveTo(-2,7.3,9,5.1).stroke({ color: honey, width: 2, cap: 'round' });
  g.moveTo(-6.8,-3.8).quadraticCurveTo(-6.5,-7,-4.6,-8).stroke({ color: 0xffabb4, width: 2.3, cap: 'round' });
}

function crossKey(g: Graphics) {
  cap(g, -2, -15.8);
  g.moveTo(-6.7,-8.2).quadraticCurveTo(-7,-12.8,-2,-12.8).quadraticCurveTo(2.7,-12.8,2.7,-8.2)
    .quadraticCurveTo(2.8,-5.7,6,-5.6).quadraticCurveTo(11.9,-5.6,11.9,-.6)
    .quadraticCurveTo(11.9,4.4,6,4.4).quadraticCurveTo(2.8,4.4,2.7,7.5)
    .quadraticCurveTo(2.6,12.4,-2,12.4).quadraticCurveTo(-6.7,12.4,-6.7,7.5)
    .quadraticCurveTo(-6.8,4.4,-10,4.4).quadraticCurveTo(-15.5,4.4,-15.5,-.6)
    .quadraticCurveTo(-15.5,-5.6,-10,-5.6).quadraticCurveTo(-6.8,-5.6,-6.7,-8.2)
    .closePath().fill(0x326ea7).stroke(edge);
  g.circle(-2,-1.7,2.45).fill(honey).poly([-3,-1,-1,-1,0,3,-4,3]).fill(honey);
}

function lantern(g: Graphics) {
  cap(g,-2,-16);
  g.moveTo(-6.5,-11).quadraticCurveTo(-8,-8,-12,-3).quadraticCurveTo(-17,5,-8,10)
    .quadraticCurveTo(-2.2,14,4,10).quadraticCurveTo(12,5,9,-2).quadraticCurveTo(7,-6,2.6,-11)
    .closePath().fill(0x874674).stroke(edge);
  g.moveTo(.5,-10).bezierCurveTo(7.8,-3,-12,1.9,-7.5,8.6)
    .moveTo(8.7,.3).quadraticCurveTo(7,4.5,.4,9).stroke({ color: honey, width: 2.6, cap: 'round' });
}

const drawings: Readonly<Record<string, (g: Graphics, starTexture?: Texture) => void>> = {
  level: trail, baubles: bauble, ice: g => ice(g,false), stars: (g, texture) => star(g,-2,-1,14,texture),
  group: match, 'follow-ups': dominoes, 'swipe-ice': g => ice(g,true), 'swipe-stars': shootingStar,
  chain, 'last-move-wins': whiskers, boosters: maker, 'made-bomb': bell, 'made-crossburst': crossKey, 'made-color-sweep': lantern,
};

// Draw the numeral strokes directly. At the smallest size the mark is about
// nine pixels tall and has the same contrast on every shell color.
const numerals = [
  [7.6,8, 10.3,5.7, 10.3,13.3],
  [7.3,7.6, 8.6,5.9, 11.1,5.9, 12.4,7.6, 12,9.3, 7.3,13.3, 12.5,13.3],
  [7.4,6.3, 11.3,5.9, 12.3,7.4, 11.4,9.4, 9.2,9.5, 11.5,9.8, 12.5,11.6, 11.2,13.3, 7.4,13],
  [11.2,13.4, 11.2,5.8, 6.8,10.8, 13,10.8],
  [12.4,5.9, 8,5.9, 7.5,9.1, 11,9.1, 12.4,10.4, 12,12.6, 10.6,13.4, 7.4,12.8],
  [11.6,5.9, 9.4,6.1, 7.6,8.6, 7.5,11.7, 9,13.3, 11.4,13.2, 12.5,11.5, 11.5,9.5, 9.4,9.3, 7.6,10.3],
  [7.4,6, 12.5,6, 8.9,13.3],
];

function rankMark(g: Graphics, rank: number) {
  g.roundRect(3.2,3.2,13.4,13.4,4.1).fill(0x313e42).stroke({ color: cream, width: 1.5 });
  g.poly(numerals[rank - 1], false).stroke({ color: 0xfff9df, width: 1.85, join: 'round', cap: 'round' });
}

class Icon extends Container {
  override destroy(): void { super.destroy({ children: true, context: true }); }
}

/** One synchronous, owned drawing. Both campaign surfaces use the same local origin and silhouette. */
export function baubleAchievementIcon(id: string, size: number, starTexture?: Texture): Container {
  const root = new Icon({ label: `achievement-icon:${id}`, eventMode: 'none' });
  const art = root.addChild(new Graphics({ eventMode: 'none' }));
  const tier = iconTiers.get(id);
  if (tier?.metric.startsWith('color-')) {
    collector(art, BAKED_CAMPAIGN_MATERIALS[tier.metric.slice(6) as keyof BaublePalette]);
  } else {
    (drawings[tier?.metric ?? 'baubles'] ?? bauble)(art, starTexture);
  }
  if (tier) rankMark(art, tier.rank);
  const bounds = art.getLocalBounds();
  art.pivot.set(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  art.scale.set(Math.max(0, size) / Math.max(bounds.width, bounds.height));
  return root;
}
