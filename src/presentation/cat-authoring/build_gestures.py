"""Bake registered animation from reference-guided repainted keys.

Requires Pillow, numpy, and OpenCV. Run with --proof-dir to export the contact
sheets and timed 320px stage reel. Each take uses two sheets: anticipation,
action and settle keys plus three individually painted breakdowns.
"""
import argparse
import filecmp
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
ASSETS = ROOT / "public/assets/bauble-bandit/caught-lights"
KEYS = Path(__file__).with_name("gesture-keys")
CROP = (416, 66, 808, 386)
FRAME = (294, 240)
TAKES = ("pocket", "bulb", "doze", "pounce-left", "pounce", "pounce-right", "clamp", "innocent")
# Milliseconds per cel. Keys 2, 4 and 6 are the three painted poses.
DURATIONS = {
    "pocket": [65, 75, 150, 70, 180, 95, 520, 90, 90, 105, 85, 65],
    "bulb": [55, 75, 150, 70, 170, 80, 460, 95, 90, 95, 80, 60],
    "doze": [80, 110, 150, 130, 180, 175, 940, 145, 130, 130, 100, 75],
    "pounce": [18, 30, 42, 34, 260, 45, 80, 45, 45, 45, 42, 25],
    "clamp": [20, 42, 60, 45, 170, 65, 340, 70, 70, 65, 55, 40],
    "innocent": [25, 50, 160, 60, 150, 65, 180, 65, 70, 70, 70, 90],
}
# Neck landmarks under the jaw in stage pixels, relative to the neutral tie.
# Each tuple gives horizontal offset, vertical offset, scale, and rotation.
NECK = {
    "pocket": [(0, 0, 1, 0), (0, 11, .87, .1), (6, 1, .94, .08)],
    "bulb": [(0, 0, 1, 0), (-5, -4, .94, -.05), (-8, 1, .92, .08)],
    "doze": [(0, 0, 1, 0), (0, 12, .91, .08), (-10, 29, .80, .16)],
    "pounce": [(12, -6, .9, .06), (6, -8, .87, .15), (3, 21, .87, .12)],
    "pounce-left": [(-17, 7, .89, .14), (-19, 3, .86, .21), (-22, 24, .81, .20)],
    "pounce-right": [(9, 8, .9, .1), (10, 3, .88, .14), (9, 25, .85, .17)],
    "clamp": [(3, -6, .93, .05), (-22, 3, .85, .10), (-18, 9, .82, .15)],
    "innocent": [(-9, 7, .94, .07), (-16, 19, .87, .15), (0, -10, 1, -.02)],
}
# Source-stage cat silhouette in the reference detail (origin 390,35).
SILHOUETTE = [(40,301),(45,274),(56,258),(66,250),(62,236),(68,220),(84,214),
    (97,216),(93,193),(72,178),(60,151),(58,123),(64,108),(81,105),
    (128,118),(157,104),(169,73),(182,54),(193,50),(212,61),(234,91),
    (245,123),(261,142),(277,160),(299,156),(301,179),(292,195),(273,201),
    (295,209),(322,231),(339,189),(343,161),(334,153),(314,161),(297,154),
    (290,136),(291,114),(303,96),(306,78),(314,70),(327,75),(332,87),
    (350,88),(373,97),(391,114),(401,141),(403,165),(399,191),(389,222),
    (378,250),(359,271),(344,291),(341,312),(329,327),(305,334),
    (269,337),(252,333),(244,327),(213,329),(201,341),(161,343),
    (147,337),(129,340),(98,343),(65,341),(51,337),(42,324)]
RAYS = [(273,71),(280,63),(286,67),(288,44),(295,43),(303,57),(307,66),
        (308,45),(316,42),(320,48),(319,69),(312,74),(298,77),(296,87),(281,81)]

def clean_stage(stage):
    paper = Image.open(KEYS / "clean.png").convert("RGB").resize((410,365),Image.Resampling.LANCZOS)
    paper = np.asarray(paper)[31:351,26:418]
    # Extend the inpainted plate two pixels past the original reference at right.
    paper = cv2.copyMakeBorder(paper,0,0,0,392-paper.shape[1],cv2.BORDER_REPLICATE)
    mask = np.zeros(stage.shape[:2], np.uint8)
    for outline in (SILHOUETTE, RAYS):
        cv2.fillPoly(mask,[np.int32(outline) - [26,31]],255)
    # Reconstruct the cast shadow too. Extend one continuous piece of paper
    # through the negative space between the tail, arm and face.
    cv2.ellipse(mask,(178,299),(147,12),0,0,360,255,-1)
    mask = cv2.morphologyEx(mask,cv2.MORPH_CLOSE,np.ones((31,31),np.uint8))
    mask = cv2.dilate(mask,np.ones((9,9),np.uint8))
    mask[:2]=mask[-2:]=0
    mask[:,:2]=mask[:,-2:]=0
    x,y,w,h = cv2.boundingRect(mask)
    return cv2.seamlessClone(paper,stage.copy(),mask,(x+w//2,y+h//2),cv2.NORMAL_CLONE)

def placed_keys(name, clean):
    source = Image.open(KEYS / (name+".png")).convert("RGBA")
    sheet = np.asarray(source.resize((2172,724), Image.Resampling.LANCZOS))
    keys = []
    # Scale is constant for all three cels; only the floor contact is registered.
    for cell in np.split(sheet,3,axis=1):
        alpha = cell[:,:,3].astype(float)
        # Some generated transparency includes a pale studio matte. Isolate the
        # solid subject and antialias its boundary before integrating the lamp.
        if name in ("bulb","innocent","pounce-left") or name.endswith("-breakdowns"):
            solid = np.uint8(alpha >= 246)*255
            solid = cv2.morphologyEx(solid,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
            count, labels, stats, _ = cv2.connectedComponentsWithStats(solid)
            keep = np.zeros(count,np.uint8)
            keep[1:] = np.uint8(stats[1:,cv2.CC_STAT_AREA]>1000)
            solid = keep[labels]*255
            # Recover tiny holes in a nominally opaque eye, fur or brass fitting.
            count, labels, stats, _ = cv2.connectedComponentsWithStats(255-solid)
            holes = np.zeros(count,np.uint8)
            holes[1:] = np.uint8(stats[1:,cv2.CC_STAT_AREA]<260)
            alpha = cv2.GaussianBlur(np.maximum(solid,holes[labels]*255),(0,0),.8)
        else:
            alpha = np.clip((alpha-32)*255/(249-32),0,255)
        ground = np.where(np.sum(alpha>215,axis=1)>18)[0][-1]
        height, width = clean.shape[:2]
        sx, sy = .508, .489
        # Reference bauble center (98,294) and original floor at y=340.
        transform = np.float32([[sx,0,34-26],[0,sy,339-31-sy*ground]])
        def project(array):
            return cv2.warpAffine(array,transform,(width,height),flags=cv2.INTER_AREA)
        coverage = project(alpha.astype(np.float32)/255)[:,:,None]
        colored = project(cell[:,:,:3].astype(np.float32)*alpha[:,:,None]/255)
        # A soft contact shadow follows the actual points touching the floor.
        feet = np.max(coverage[296:310,:,0],axis=0)
        floor = np.arange(height)[:,None]
        contact = np.exp(-((floor-307)/3.2)**2)*feet[None,:]
        contact = cv2.GaussianBlur(contact,(0,0),3.7)
        shadow = clean * (1-contact[:,:,None]*np.array([.15,.25,.35]))
        keys.append(np.uint8(np.clip(shadow*(1-coverage)+colored,0,255).round()))
    return keys

def between(a,b,fractions):
    # Animate on single exposures: a newly uncovered paw or eye belongs to
    # precisely one painted cel. Mixing two renders here produces double toes.
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    dis.setFinestScale(1)
    gray = lambda im: cv2.cvtColor(im,cv2.COLOR_RGB2GRAY)
    def broad_motion(start,end):
        flow = dis.calc(gray(start),gray(end),None)
        # Broad motion follows the head, toy and shoulders. The original drawing
        # retains the shape of the whiskers, pupils, wrist and tail-light cord.
        flow = cv2.GaussianBlur(flow,(0,0),12)
        speed = np.linalg.norm(flow,axis=2,keepdims=True)
        flow *= np.minimum(1,28/np.maximum(speed,.001))
        return flow
    ab = broad_motion(a,b)
    ba = broad_motion(b,a)
    grid = np.dstack(np.meshgrid(np.arange(a.shape[1]),np.arange(a.shape[0]))).astype(np.float32)
    def exposure(t):
        source,flow,travel = (a,ab,t) if t<=.5 else (b,ba,1-t)
        return cv2.remap(source,grid-flow*travel,None,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    return [exposure(t) for t in fractions]

def encode(frame,stage):
    # Store only modified pixels and give every atlas cell a transparent margin.
    image = Image.fromarray(frame)
    alpha = np.max(np.abs(frame.astype(int)-stage),axis=2)
    alpha = cv2.dilate(np.uint8(alpha>1)*255,np.ones((13,13),np.uint8))
    alpha = cv2.morphologyEx(alpha,cv2.MORPH_CLOSE,np.ones((15,15),np.uint8))
    alpha = cv2.GaussianBlur(alpha,(0,0),1.2)
    alpha[:2]=alpha[-2:]=0
    alpha[:,:2]=alpha[:,-2:]=0
    image.putalpha(Image.fromarray(alpha))
    return image.resize(FRAME,Image.Resampling.BOX)

def metadata():
    lines = ["/** Stage registration and texture-space dimensions for the row-major sheets. */",
        "export const CAT_GESTURE_ART = {", "  x: 416, y: 66, width: 392, height: 320,",
        "  frameWidth: 294, frameHeight: 240, columns: 4, frames: 12,", "} as const;", "",
        "export const CAT_GESTURE_CLIPS = {"]
    neutral = np.array([0,0,1,0])
    for name in TAKES:
        timing = DURATIONS["pounce" if name.startswith("pounce") else name]
        a,b,c = np.array(NECK[name])
        end = neutral
        bow = [neutral,(neutral+a)/2,a,(a+b)/2,b,(b+c)/2,c,c*.76+end*.24,
               c*.54+end*.46,c*.31+end*.69,c*.13+end*.87,end]
        lines.extend([f"  '{name}': {{",f"    durations: {timing},",
                      f"    reducedFrame: {4 if name.startswith('pounce') else 6},","    bow: ["])
        for x,y,s,r in bow:
            lines.append(f"      {{ x: {x:.2f}, y: {y:.2f}, scale: {s:.3f}, rotation: {r:.3f} }},")
        lines.extend(["    ],","  },"])
    lines.append("} as const;")
    (ROOT/"src/presentation/catGestureFrames.ts").write_text("\n".join(lines)+"\n",encoding="utf-8")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--proof-dir",type=Path)
    args = parser.parse_args()
    stage_image = Image.open(ASSETS/"stage.webp").convert("RGB")
    neutral = np.asarray(stage_image.crop(CROP))
    clean = clean_stage(neutral)
    win = stage_image.convert("RGBA")
    win.alpha_composite(Image.open(ASSETS/"win-expression.webp").convert("RGBA"),(481,135))
    smile = np.asarray(win.crop(CROP).convert("RGB"))
    proofs, durations, peaks = [], [], []
    for name in TAKES:
        a,b,c = placed_keys(name,clean)
        gather,follow,release = placed_keys(name+"-breakdowns",clean)
        end = smile if name=="innocent" else neutral
        frames = [neutral,*between(neutral,a,[.5]),a,gather,b,follow,c,
                  *between(c,release,[.39]),release,*between(release,end,[.44,.78]),end]
        atlas = Image.new("RGBA",(FRAME[0]*4,FRAME[1]*3))
        timing = DURATIONS["pounce" if name.startswith("pounce") else name]
        for i,frame in enumerate(frames):
            patch = encode(frame,neutral)
            atlas.paste(patch,(i%4*FRAME[0],i//4*FRAME[1]))
            if args.proof_dir:
                scene = stage_image.convert("RGBA")
                scene.alpha_composite(patch.resize((392,320),Image.Resampling.LANCZOS),CROP[:2])
                mobile = scene.convert("RGB").resize((320,569),Image.Resampling.LANCZOS).crop((0,0,320,155))
                label = Image.new("RGB",(320,180),"#f9eddf")
                label.paste(mobile)
                ImageDraw.Draw(label).text((12,159),name,fill="#453023")
                proofs.append(label)
                durations.append(timing[i])
                if i==(4 if name.startswith("pounce") else 6):
                    peaks.append(label)
        destination = ASSETS/"gestures"/(name+".webp")
        temporary = destination.with_suffix(".building")
        atlas.save(temporary,format="WEBP",quality=91,method=6,alpha_quality=100)
        if destination.exists() and filecmp.cmp(temporary,destination,shallow=False):
            temporary.unlink()
        else:
            temporary.replace(destination)
    metadata()
    if args.proof_dir:
        args.proof_dir.mkdir(exist_ok=True,parents=True)
        proofs[0].save(args.proof_dir/"repainted-gesture-reel.webp",save_all=True,append_images=proofs[1:],
                       duration=durations,loop=0,quality=95,method=4)
        sheet=Image.new("RGB",(320*4,180*2))
        for i,tile in enumerate(peaks):
            sheet.paste(tile,(i%4*320,i//4*180))
        sheet.save(args.proof_dir/"repainted-peaks.png")

if __name__=="__main__":
    main()
