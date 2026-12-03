"""Deterministic source-art extraction. Requires Python 3, Pillow and numpy; no generation.

Run from any directory. Originals are read-only. Rectangles use PIL [left,top,right,bottom].
"""
from pathlib import Path
from collections import deque
import hashlib
import json
import shutil
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'good graphics'
OUT = ROOT / 'public/assets/good-v1'
OUT.mkdir(parents=True, exist_ok=True)
assets = []

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

# Mandatory approved-source stage: fail before writing assets if a source is
# missing/changed. Never silently fall back to the superseded sheet characters.
APPROVED = ROOT / 'docs/art/rounded-shapes-v1'
approved_manifest = json.loads((APPROVED/'manifest.json').read_text(encoding='utf-8'))
colors = ('red','blue','yellow','green','purple','orange','cyan','pink')
approved_assets = {a['id']: a for a in approved_manifest['assets']}
assert len(approved_manifest['assets']) == 8 and set(approved_assets) == {'piece_'+c for c in colors}
for id, spec in approved_assets.items():
    path = APPROVED/spec['file']
    assert sha(path) == spec['sha256'], f'Approved source hash changed: {path}'
    with Image.open(path) as im:
        assert im.size == (128,128) and im.mode == 'RGBA', f'Invalid approved sprite: {id}'
        assert list(im.getchannel('A').getbbox()) == spec['visibleBounds']
        assert spec['visibleBounds'][3] == 122

def clean(im):
    """Keep largest alpha component plus its original antialiased fringe.

    The source sheets already have real alpha, even though hidden RGB contains
    a painted backdrop. Threshold 24 finds the object; 2px dilation retains
    its soft silhouette but discards detached source speckles/adjacent objects.
    RGB remains untouched. Pillow resizes RGBA with premultiplied alpha.
    """
    im = im.convert('RGBA')
    a = np.array(im.getchannel('A'))
    solid = a >= 24
    seen = np.zeros(solid.shape, dtype=bool)
    largest = []
    h, w = solid.shape
    for y, x in zip(*np.where(solid)):
        if seen[y, x]:
            continue
        q = deque([(int(y), int(x))]); seen[y, x] = True; component = []
        while q:
            cy, cx = q.popleft(); component.append((cy, cx))
            for ny, nx in ((cy-1,cx),(cy+1,cx),(cy,cx-1),(cy,cx+1)):
                if 0 <= ny < h and 0 <= nx < w and solid[ny,nx] and not seen[ny,nx]:
                    seen[ny,nx] = True; q.append((ny,nx))
        if len(component) > len(largest):
            largest = component
    mask = np.zeros_like(a)
    for y, x in largest:
        mask[y,x] = 255
    fringe = np.array(Image.fromarray(mask).filter(ImageFilter.MaxFilter(5))) > 0
    a[~fringe] = 0
    a[a <= 3] = 0
    im.putalpha(Image.fromarray(a))
    return im

def emit(id, im, source, rect, anchor=(.5,.5), copy_from=None, **extra):
    path = OUT / (id + '.png')
    if copy_from is not None:
        shutil.copyfile(copy_from,path)  # Preserve approved PNG bytes and alpha exactly.
    else:
        im.save(path, optimize=True)
    a = np.array(im.convert('RGBA').getchannel('A'))
    assets.append(dict(id=id, file=path.name, width=im.width, height=im.height,
        anchor=list(anchor), source=source, sourceRect=list(rect), sha256=sha(path),
        visibleBounds=im.convert('RGBA').getchannel('A').getbbox(),
        alphaPixels=dict(transparent=int((a==0).sum()), partial=int(((a>0)&(a<255)).sum()), opaque=int((a==255).sum())), **extra))

sheet = Image.open(SOURCE / '1000098292(1).png')
rects = {
    'red': (40,0,443,412), 'blue': (450,0,850,412), 'yellow': (850,0,1270,412),
    'green': (40,412,443,785), 'purple': (443,412,855,785), 'orange': (855,412,1270,785),
    'cyan': (35,785,443,1150), 'pink': (443,785,855,1150), 'grey': (855,785,1270,1150),
}
historical = {}
for color, rect in rects.items():
    crop = clean(sheet.crop(rect)); bbox = crop.getchannel('A').getbbox(); crop = crop.crop(bbox)
    factor = min(116/crop.width, 116/crop.height)
    size = (round(crop.width*factor), round(crop.height*factor))
    canvas = Image.new('RGBA', (128,128)); canvas.alpha_composite(crop.resize(size, Image.Resampling.LANCZOS), ((128-size[0])//2,122-size[1]))
    historical[color] = canvas
    if color != 'grey':
        id='piece_'+color; approved=approved_assets[id]; path=APPROVED/approved['file']
        emit(id,Image.open(path),path.relative_to(ROOT).as_posix(),(0,0,128,128),
            copy_from=path,sourceRoot='project',displaySize=60,baseline=122,runtime=True,
            approvedSet='rounded-shapes-v1',sourceKind='approved generative sprite',
            shape=approved['shape'],historicalSheetCrop=dict(source='1000098292(1).png',
                sourceRect=list(rect),sha256=approved['originalSha256']))
        continue
    emit('piece_'+color, canvas, '1000098292(1).png', rect, displaySize=60,
        baseline=122, sourceAlphaBounds=list(bbox), runtime=True)

bg = Image.open(SOURCE/'1000098296.png').convert('RGB')
# Center crop to the existing 390:680 scene rather than distort the landscape.
cropw = round(bg.height*390/680); left = (bg.width-cropw)//2
rect = (left,0,left+cropw,bg.height)
portrait=bg.crop(rect).resize((780,1360),Image.Resampling.LANCZOS)
portrait=ImageEnhance.Color(portrait).enhance(.78)
portrait=Image.blend(portrait,Image.new('RGB',portrait.size,(226,235,237)),.12)
emit('bg_polar_night_portrait', portrait, '1000098296.png',rect,
    colorTreatment=dict(saturation=.78,paleBlend=.12,paleColor=[226,235,237]))

def remap_frame(im, cuts, target):
    """Nine-region border registration; only resampling, no repainting.

    The central source region is already transparent. Compress source caps to
    30 output pixels so the hollow opening matches the 720px (2x) board.
    """
    out = Image.new('RGBA',(target[-1],target[-1]))
    for iy in range(3):
        for ix in range(3):
            box=(cuts[ix],cuts[iy],cuts[ix+1],cuts[iy+1])
            size=(target[ix+1]-target[ix],target[iy+1]-target[iy])
            out.alpha_composite(im.crop(box).resize(size,Image.Resampling.LANCZOS),(target[ix],target[iy]))
    return out

frame = clean(Image.open(SOURCE/'1000098291.png'))
emit('board_frame_ice',remap_frame(frame,[0,300,954,1254],[0,30,750,780]),'1000098291.png',(0,0,1254,1254),displaySize=390,
    regionMap=dict(source=[0,300,954,1254],output=[0,30,750,780]),nominalInnerOpening=720)

# Pre-render displayed backdrop beneath the 390px frame: [0,220,390,610].
frame_rgba=Image.open(OUT/'board_frame_ice.png').convert('RGBA')
fa=np.array(frame_rgba.getchannel('A'))
opening=np.zeros(fa.shape,dtype=np.uint8)
frame_pixels=frame_rgba.width
queue=deque([(frame_pixels//2,frame_pixels//2)]); opening[frame_pixels//2,frame_pixels//2]=255
while queue:
    y,x=queue.popleft()
    for ny,nx in ((y-1,x),(y+1,x),(y,x-1),(y,x+1)):
        if 0<=ny<frame_pixels and 0<=nx<frame_pixels and fa[ny,nx]<24 and not opening[ny,nx]:
            opening[ny,nx]=255; queue.append((ny,nx))
assert not opening[0].any() and not opening[-1].any() and not opening[:,0].any() and not opening[:,-1].any(), 'Frame opening leaks to exterior'
feather=np.array(Image.fromarray(opening).filter(ImageFilter.GaussianBlur(.8)))
mask=np.where(opening>0,np.minimum(feather,255-fa),0).astype(np.uint8)
base_mask_sha=hashlib.sha256(mask.tobytes()).hexdigest()
mask=((mask.astype(np.uint16)*92+50)//100).astype(np.uint8)
glass_rect=(0,440,780,1220)
glass=portrait.crop(glass_rect).filter(ImageFilter.GaussianBlur(10))
glass=ImageEnhance.Color(glass).enhance(.45)
glass=Image.blend(glass,Image.new('RGB',glass.size,(32,49,105)),.78).convert('RGBA')
glass.putalpha(Image.fromarray(mask))
emit('board_glass_ice',glass,'public/assets/good-v1/bg_polar_night_portrait.png',glass_rect,
    sourceRoot='project',sourceSha256=sha(OUT/'bg_polar_night_portrait.png'),displaySize=390,
    logicalBounds=[0,220,390,610],
    treatment=dict(blurRadius=10,saturation=.45,navyBlend=.78,navyColor=[32,49,105]),
    referenceSample=dict(file='codex-clipboard-1ae90fce-e047-4216-85f8-828d78a2e297.png',
        sha256='2a077ecfbaa4dc77fc38bad884100097f0e9c39c1397880b4877548fd4c62ae4',
        size=[37,50],method='whole-image per-channel RGB median',rgb=[32,49,105]),
    maskSource='public/assets/good-v1/board_frame_ice.png',maskSourceSha256=sha(OUT/'board_frame_ice.png'),
    maskTreatment=dict(component='center-connected interior',barrierAlpha=24,inwardFeather=.8,
        alphaScale=.92,rounding='nearest integer'),baseMaskSha256=base_mask_sha,
    maskSha256=hashlib.sha256(mask.tobytes()).hexdigest())
panel=clean(Image.open(SOURCE/'1000098299.png')).resize((256,256),Image.Resampling.LANCZOS)
emit('panel_frosted_9s',panel,'1000098299.png',(0,0,1254,1254),nineSlice=dict(left=48,top=48,right=48,bottom=48))

ui=Image.open(SOURCE/'1000098294.png')
# Existing alpha preserves all ice contours and icon details. No RGB masking.
for id,rect in [('button_ice_square',(354,300,550,486)),('button_home',(940,300,1135,486)),('button_retry',(550,300,745,486))]:
    crop=clean(ui.crop(rect)); crop=crop.crop(crop.getchannel('A').getbbox())
    crop.thumbnail((152,152),Image.Resampling.LANCZOS)
    canvas=Image.new('RGBA',(160,160));canvas.alpha_composite(crop,((160-crop.width)//2,(160-crop.height)//2))
    emit(id,canvas,'1000098294.png',rect)
rect=(20,16,670,288)
banner=clean(ui.crop(rect)).resize((384,160),Image.Resampling.LANCZOS)
for id in ['button_ice_wide_9s','score_panel_frosted_9s','toast_frosted_9s']:
    emit(id,banner,'1000098294.png',rect,nineSlice=dict(left=80,top=40,right=80,bottom=40))

# Original hollow ice cube: preserve the supplied alpha, with no cleanup,
# interior cutout, retrimming or redraw. Only resize the complete source.
cube=Image.open(SOURCE/'1000098291.png').convert('RGBA')
emit('lock_overlay_ice',cube.resize((128,128),Image.Resampling.LANCZOS),
    '1000098291.png',(0,0,1254,1254),displaySize=64,sourceSha256=sha(SOURCE/'1000098291.png'),
    suppliedAlpha=True,bodyRegistration=dict(scale=1,offsetY=0),
    presentation=dict(saturation=.97,iceCanvas=64,applicationMs=400),
    note='Complete original 1000098291, direct resize only; supplied interior alpha preserved.')

# No replacements supplied for these two supporting layers.
for id in ['board_well_polar','tile_shadow_soft']:
    src=ROOT/'public/assets/polar-v1'/(id+'.png')
    old=next(a for a in json.loads((src.parent/'manifest.json').read_text())['assets'] if a['id']==id)
    emit(id,Image.open(src),'../public/assets/polar-v1/'+src.name,(0,0,old['width'],old['height']),anchor=old['anchor'],retainedPolar=True,runtime=id!='board_well_polar')

sources=[dict(file=p.name,sha256=sha(p),size=list(Image.open(p).size),mode=Image.open(p).mode) for p in sorted(SOURCE.glob('*.png'))]
manifest=dict(version=1,nominalDensity=2,baseScene=[390,680],extraction='scripts/extract-good-art.py',
    sources=sources,duplicate='1000098291(1).png is byte-identical to 1000098291.png',assets=assets,
    characterOverride=dict(set='rounded-shapes-v1',authority='CHZ-018',
        stage='required approved byte-copy; no sheet fallback',
        manifest='docs/art/rounded-shapes-v1/manifest.json',manifestSha256=sha(APPROVED/'manifest.json'),
        archive='docs/art/rounded-shapes-v1/rounded-shapes-v1-approved.zip',
        archiveSha256=sha(APPROVED/'rounded-shapes-v1-approved.zip')))
assert sha(SOURCE/'1000098291.png') == sha(SOURCE/'1000098291(1).png')
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
# Proofs use actual logical 60px canvases/cells.
proof=Image.new('RGBA',(9*60,78),'#16384b')
for i,color in enumerate(rects):
    proof.alpha_composite(Image.open(OUT/('piece_'+color+'.png')).resize((60,60),Image.Resampling.LANCZOS),(i*60,5))
proof.convert('RGB').save(OUT/'pieces-logical-proof.png')
def lock_proof(color,progress):
    body=Image.open(OUT/('piece_'+color+'.png')).convert('RGBA')
    rgba=np.array(body); rgb=rgba[:,:,:3].astype(np.float32)
    rgba[:,:,:3]=np.rint(rgb*(1-.03*progress)+rgb.mean(axis=2,keepdims=True)*(.03*progress)).astype(np.uint8)
    piece=Image.new('RGBA',(160,160));piece.alpha_composite(Image.fromarray(rgba),(16,16))
    if progress:
        size=round(128*64/60*(1+.15*(1-progress)))
        ice=Image.open(OUT/'lock_overlay_ice.png').resize((size,size),Image.Resampling.LANCZOS)
        ice.putalpha(ice.getchannel('A').point(lambda a:round(a*progress)))
        piece.alpha_composite(ice,((160-size)//2,(160-size)//2))
    return piece.resize((75,75),Image.Resampling.LANCZOS)

locked=Image.new('RGBA',(8*75,80))
for i,color in enumerate(list(rects)[:8]):
    locked.alpha_composite(lock_proof(color,1),(i*75,2))
locked.save(OUT/'locked-logical-proof.png')
comparison=Image.new('RGBA',(660,270),'#102c40')
draw=ImageDraw.Draw(comparison)
draw.text((10,10),'Approved rounded sprites: actual 60px gameplay canvases',fill='white')
for i,color in enumerate(colors):
    x=100+i*70
    draw.text((x,36),color,fill='white')
    comparison.alpha_composite(historical[color].resize((60,60),Image.Resampling.LANCZOS),(x,55))
    comparison.alpha_composite(Image.open(OUT/('piece_'+color+'.png')).resize((60,60),Image.Resampling.LANCZOS),(x,125))
    comparison.alpha_composite(lock_proof(color,1),(x-7,187))
for y,label in [(73,'Old sheet'),(143,'Approved'),(213,'Locked 100%')]:
    draw.text((10,y),label,fill='white')
comparison.save(OUT/'characters-comparison.png')
application=Image.new('RGBA',(820,325),'#102c40'); pen=ImageDraw.Draw(application)
pen.text((10,8),'Static illustration:60px body/64px ice; runtime motion proof lives in handoff',fill='white')
for row,(label,progress) in enumerate([('Unlocked',0),('Midpoint illustration',.5),('400ms locked',1)]):
    pen.text((8,68+row*90),label,fill='white')
    for i,color in enumerate(colors):
        x=100+i*90
        if not row: pen.text((x,30),color,fill='white')
        application.alpha_composite(lock_proof(color,progress),(x,47+row*90))
application.save(OUT/'lock-application-proof.png')
# Offline compositing proof of exact scene registration and foreground order.
scene=portrait.convert('RGBA')
scene.alpha_composite(glass,(0,440))
for row in range(6):
    for col in range(6):
        body=Image.open(OUT/('piece_'+colors[(row*6+col)%8]+'.png')).resize((120,120),Image.Resampling.LANCZOS)
        scene.alpha_composite(body,(30+col*120,470+row*120))
scene.alpha_composite(frame_rgba,(0,440))
# Offline shell composition; text/control bounds match the logical layout.
scene.alpha_composite(Image.open(OUT/'score_panel_frosted_9s.png').resize((280,88),Image.Resampling.LANCZOS),(250,108))
scene.alpha_composite(Image.open(OUT/'button_home.png').resize((88,88),Image.Resampling.LANCZOS),(100,108))
scene.alpha_composite(Image.open(OUT/'button_ice_square.png').resize((88,88),Image.Resampling.LANCZOS),(592,108))
scene.alpha_composite(Image.open(OUT/'button_ice_wide_9s.png').resize((640,108),Image.Resampling.LANCZOS),(70,1240))
labels=ImageDraw.Draw(scene)
for text,y,size,fill in [('PROJECT ROWSHIFT',56,28,'#7ad8c5'),('Score 0',128,32,'#082c41'),
    ('Slide to match',224,68,'#f6f1df'),('Drag a row or column. Connect 3+.',328,34,'#b8c7d5'),
    ('Restart same seed',1268,38,'#f6f1df')]:
    labels.text((390,y),text,anchor='mt',font=ImageFont.load_default(size=size),fill=fill)
scene.resize((390,680),Image.Resampling.LANCZOS).save(OUT/'board-glass-proof.png')
print(f'Wrote {len(assets)} PNG assets and manifest to {OUT}')
