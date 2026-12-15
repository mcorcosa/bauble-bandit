import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { PENGUIN_TEXTURES, POLAR_IDS } from '../src/presentation/PolarArt';

const root = 'docs/artifacts/legacy-public-assets-2026-11-09/original-png-wav/';
const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8'));
const approved = JSON.parse(readFileSync('docs/art/rounded-shapes-v1/manifest.json', 'utf8'));
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** Independent PNG decoder for the delivered Pillow 8-bit RGB/RGBA outputs. */
function pixels(file: string) {
  const data = readFileSync(root + file), width = data.readUInt32BE(16), height = data.readUInt32BE(20);
  const channels = data[25] === 6 ? 4 : 3, chunks: Buffer[] = [];
  expect(data[24]).toBe(8); expect([2, 6]).toContain(data[25]);
  for (let at = 8; at < data.length;) {
    const length = data.readUInt32BE(at);
    if (data.toString('ascii', at + 4, at + 8) === 'IDAT') chunks.push(data.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks)), stride = width * channels, out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const index = y * stride + x, left = x >= channels ? out[index - channels] : 0;
      const up = y ? out[index - stride] : 0, upperLeft = y && x >= channels ? out[index - stride - channels] : 0;
      const p = left + up - upperLeft, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - upperLeft);
      const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? Math.floor((left + up) / 2)
        : a <= b && a <= c ? left : b <= c ? up : upperLeft;
      out[index] = (raw[y * (stride + 1) + 1 + x] + predictor) & 255;
    }
  }
  return { width, height, alpha: (x: number, y: number) => channels === 4 ? out[(y * width + x) * 4 + 3] : 255,
    rgb: (x: number, y: number) => [...out.subarray((y * width + x) * channels,(y * width + x) * channels+3)] };
}

it('preserves supplied originals, duplicate identity, crop provenance and every output hash', () => {
  for (const source of manifest.sources) expect(hash(readFileSync('good graphics/' + source.file))).toBe(source.sha256);
  const sourceHash = (name: string) => manifest.sources.find((s: { file: string }) => s.file === name).sha256;
  expect(sourceHash('1000098291.png')).toBe(sourceHash('1000098291(1).png'));
  for (const asset of manifest.assets) {
    expect(hash(readFileSync(root + asset.file.replace('.avif', '.png'))), asset.id).toBe(asset.sha256);
    const decoded = pixels(asset.file.replace('.avif', '.png'));
    expect([decoded.width, decoded.height]).toEqual([asset.width, asset.height]);
    expect(asset.sourceRect).toHaveLength(4); expect(asset.anchor).toHaveLength(2);
  }
});

it('registers eight distinct silhouettes with transparent padding at the common 122px baseline', () => {
  expect(Object.keys(PENGUIN_TEXTURES)).toHaveLength(9); expect(POLAR_IDS).toContain('piece_grey');
  const hashes = new Set();
  for (const [color, id] of Object.entries(PENGUIN_TEXTURES).filter(([color]) => color !== 'gray')) {
    const spec = manifest.assets.find((a: { id: string }) => a.id === id), im = pixels(spec.file.replace('.avif', '.png'));
    const source = approved.assets.find((a: { id: string }) => a.id === id);
    expect(spec.source).toBe(`docs/art/rounded-shapes-v1/${source.file}`); expect(spec.runtime).toBe(true);
    expect(spec.approvedSet).toBe('rounded-shapes-v1'); expect(spec.sourceRoot).toBe('project');
    expect(readFileSync(root + spec.file.replace('.avif', '.png'))).toEqual(readFileSync(spec.source));
    expect(spec.sha256).toBe(source.sha256);
    expect(spec.visibleBounds).toEqual(source.visibleBounds);
    expect(spec.visibleBounds[3]).toBe(122);
    expect(spec.historicalSheetCrop.sha256).toBe(source.originalSha256);
    expect([im.width, im.height]).toEqual([128, 128]); expect(spec.baseline).toBe(122);
    expect(spec.displaySize).toBe(60);
    const [left, top, right, bottom] = spec.visibleBounds;
    expect(left).toBeGreaterThanOrEqual(3); expect(top).toBeGreaterThanOrEqual(3);
    expect(right).toBeLessThanOrEqual(125); expect(bottom).toBeLessThanOrEqual(124);
    // No clipped alpha on any edge; visible footprint remains near the full cell.
    expect(Math.max(right - left, bottom - top) * 60 / 128, color).toBeGreaterThan(53);
    for (let i = 0; i < 128; i++) expect([im.alpha(i, 0), im.alpha(i, 127), im.alpha(0, i), im.alpha(127, i)]).toEqual([0, 0, 0, 0]);
    hashes.add(spec.sha256);
  }
  expect(hashes.size).toBe(8);
});

it('pins the approved source stage and keeps unrelated art and the original ice overlay intact', () => {
  const stage = manifest.characterOverride;
  expect(stage.authority).toBe('CHZ-018');
  // The approved digest was made with CRLF; Git checks this text out with LF.
  // Reconstruct those exact bytes so any content change still fails the pin.
  const approvalText = readFileSync(stage.manifest, 'utf8').replace(/\r?\n/g, '\r\n');
  expect(hash(Buffer.from(approvalText))).toBe(stage.manifestSha256);
  expect(hash(readFileSync(stage.archive))).toBe(stage.archiveSha256);
  expect(stage.stage).toContain('no sheet fallback');
  const shapes = Object.fromEntries(manifest.assets.filter((a: { approvedSet: string }) => a.approvedSet)
    .map((a: { id: string; shape: string }) => [a.id, a.shape]));
  expect(shapes).toEqual({piece_red:'round',piece_blue:'square',piece_yellow:'hexagon',piece_green:'jar',
    piece_purple:'triangle',piece_orange:'diamond',piece_cyan:'star',piece_pink:'heart'});
  expect(manifest.assets.find((a: { id: string }) => a.id === 'bg_polar_night_portrait').colorTreatment)
    .toEqual({saturation:.78,paleBlend:.12,paleColor:[226,235,237]});
  expect(manifest.assets.find((a: { id: string }) => a.id === 'board_well_polar').runtime).toBe(false);
  expect(manifest.assets.find((a: { id: string }) => a.id === 'lock_overlay_ice').bodyRegistration)
    .toEqual({scale:1,offsetY:0});
});

it('keeps UI background transparent, frames hollow, and the retained layers explicitly identified', () => {
  for (const id of ['button_ice_square', 'button_home', 'button_retry', 'button_ice_wide_9s']) {
    const spec = manifest.assets.find((a: { id: string }) => a.id === id), im = pixels(spec.file.replace('.avif', '.png'));
    expect(im.alpha(0, 0)).toBe(0); expect(im.alpha(Math.floor(im.width / 2), Math.floor(im.height / 2))).toBeGreaterThan(200);
    expect(spec.alphaPixels.transparent).toBeGreaterThan(500);
  }
  for (const id of ['board_frame_ice', 'panel_frosted_9s']) {
    const spec = manifest.assets.find((a: { id: string }) => a.id === id), im = pixels(spec.file);
    expect(im.alpha(im.width / 2, im.height / 2)).toBe(0);
  }
  // Entire 720px opening corresponds to the enlarged 360px mask at 2x.
  const frame = pixels('board_frame_ice.png');
  let maxOpeningAlpha = 0;
  for (let y = 30; y < 750; y++) for (let x = 30; x < 750; x++) maxOpeningAlpha = Math.max(maxOpeningAlpha, frame.alpha(x, y));
  expect(maxOpeningAlpha).toBe(0);
  expect([frame.width,frame.height]).toEqual([780,780]);
  expect(manifest.assets.find((a: { id: string }) => a.id === 'board_frame_ice').regionMap.output).toEqual([0,30,750,780]);
  expect(manifest.assets.filter((a: { retainedPolar: boolean }) => a.retainedPolar).map((a: { id: string }) => a.id).sort())
    .toEqual(['board_well_polar', 'tile_shadow_soft']);
  const bg = manifest.assets.find((a: { id: string }) => a.id === 'bg_polar_night_portrait');
  expect(bg.source).toBe('1000098296.png'); expect([bg.width, bg.height]).toEqual([780, 1360]);
});

it('uses the supplied ice cube for locked pieces with a transparent face and visible enclosing edges', () => {
  const spec = manifest.assets.find((a: { id: string }) => a.id === 'lock_overlay_ice');
  expect(spec.source).toBe('1000098291.png');
  expect(spec.sourceSha256).toBe(hash(readFileSync('good graphics/1000098291.png')));
  expect(spec.sourceRect).toEqual([0, 0, 1254, 1254]);
  expect(spec.suppliedAlpha).toBe(true);
  expect(spec.faceCutout).toBeUndefined();
  expect(spec.retainedPolar).toBeUndefined();
  const im = pixels(spec.file.replace('.avif', '.png'));
  expect([im.width, im.height]).toEqual([128, 128]);
  expect(im.alpha(64, 64)).toBe(0);
  // User-selected foreground ice may overlap body edges; the body must stay full size.
  expect(spec.bodyRegistration).toEqual({scale:1,offsetY:0});
  expect(spec.displaySize).toBe(64);
  expect(spec.presentation).toEqual({saturation:.97,iceCanvas:64,applicationMs:400});
  // Encloses the entire piece rather than retaining the previous lower ice band.
  const opaqueIn = (left: number, top: number, right: number, bottom: number) => {
    let count = 0;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) if (im.alpha(x, y) > 128) count++;
    return count;
  };
  expect(opaqueIn(0, 0, 128, 30)).toBeGreaterThan(300);
  expect(opaqueIn(0, 100, 128, 128)).toBeGreaterThan(150);
  expect(opaqueIn(0, 30, 24, 100)).toBeGreaterThan(100);
  expect(opaqueIn(104, 30, 128, 100)).toBeGreaterThan(100);
});

it('pre-renders glass from the registered backdrop crop and confines alpha to the frame interior', () => {
  const spec = manifest.assets.find((a: { id: string }) => a.id === 'board_glass_ice');
  expect(POLAR_IDS).toContain('board_glass_ice');
  expect(spec.sourceRect).toEqual([0,440,780,1220]);
  expect(spec.logicalBounds).toEqual([0,220,390,610]);
  expect(spec.sourceSha256).toBe(manifest.assets.find((a: { id: string }) => a.id === 'bg_polar_night_portrait').sha256);
  expect(spec.maskSourceSha256).toBe(manifest.assets.find((a: { id: string }) => a.id === 'board_frame_ice').sha256);
  expect(spec.treatment).toEqual({blurRadius:10,saturation:.45,navyBlend:.78,navyColor:[32,49,105]});
  expect(spec.maskTreatment.alphaScale).toBe(.92);
  expect(spec.referenceSample.rgb).toEqual([32,49,105]);
  const glass=pixels(spec.file.replace('.avif', '.png')), frame=pixels('board_frame_ice.png');
  expect([glass.width,glass.height]).toEqual([780,780]);
  expect(glass.alpha(390,390)).toBe(235);
  const tones:number[][]=[];
  for(let y=100;y<668;y+=32) for(let x=100;x<668;x+=32) tones.push(glass.rgb(x,y));
  const mean=(c:number)=>tones.reduce((sum,rgb)=>sum+rgb[c],0)/tones.length;
  expect(mean(0)).toBeLessThan(65);expect(mean(1)).toBeLessThan(85);
  expect(mean(2)).toBeGreaterThan(85);expect(mean(2)).toBeLessThan(140);
  expect(Math.max(...tones.map(rgb=>rgb[2]))-Math.min(...tones.map(rgb=>rgb[2]))).toBeGreaterThan(5);
  const side=780, alpha=Buffer.alloc(side*side), interior=new Uint8Array(side*side);
  const queue=[390*side+390]; interior[queue[0]]=1;
  for (let at=0;at<queue.length;at++) {
    const index=queue[at], x=index%side, y=Math.floor(index/side);
    for (const [nx,ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]) {
      if(nx<0||ny<0||nx>=side||ny>=side) continue;
      const next=ny*side+nx;
      if(!interior[next] && frame.alpha(nx,ny)<24) { interior[next]=1;queue.push(next); }
    }
  }
  let escaped=0, feathered=0;
  for(let y=0;y<side;y++) for(let x=0;x<side;x++) {
    const a=glass.alpha(x,y), index=y*side+x;alpha[index]=a;
    if(a>0 && !interior[index]) escaped++;
    if(a>0 && a<255) feathered++;
  }
  expect(escaped).toBe(0);expect(feathered).toBeGreaterThan(100);
  expect(hash(alpha)).toBe(spec.maskSha256);
  for(let i=0;i<side;i++) expect([glass.alpha(i,0),glass.alpha(i,side-1),glass.alpha(0,i),glass.alpha(side-1,i)]).toEqual([0,0,0,0]);
  for(const file of ['PixiBoard.ts','PixiShell.ts','PolarArt.ts'])
    expect(readFileSync('src/presentation/'+file,'utf8')).not.toMatch(/BlurFilter/);
});
