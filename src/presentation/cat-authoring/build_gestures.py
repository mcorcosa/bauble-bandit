"""Cut the campaign puppet from its approved plate. Python 3, OpenCV, NumPy, Pillow."""
from pathlib import Path
import json
import cv2
import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parents[3] / "public/assets/bauble-bandit/caught-lights"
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

def bake():
    # Coordinates are local to the reference detail (390,35); crop to the HUD.
    base = np.asarray(Image.open(ASSETS/"stage.webp").convert("RGB").crop((390,35,808,386)))
    mask = np.zeros(base.shape[:2], np.uint8)
    for outline in (SILHOUETTE, RAYS):
        cv2.fillPoly(mask,[np.int32(outline)],255)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9))
    trimap = np.where(cv2.dilate(mask,kernel)>0,cv2.GC_PR_BGD,cv2.GC_BGD).astype("uint8")
    trimap[mask>0] = cv2.GC_PR_FGD
    trimap[cv2.erode(mask,kernel)>0] = cv2.GC_FGD
    cv2.setRNGSeed(7)
    cv2.grabCut(base.copy(),trimap,None,np.zeros((1,65)),np.zeros((1,65)),5,cv2.GC_INIT_WITH_MASK)
    body = np.uint8(trimap%2)*255
    # Carry every whisker and the soft cast contact at the feet. A two-pixel
    # apron preserves the original antialiasing at the silhouette.
    cv2.fillPoly(body,[np.int32([(249,180),(299,156),(298,180),(288,197),(251,195)])],255)
    core = cv2.dilate(body,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7)))
    alpha = cv2.GaussianBlur(cv2.dilate(core,np.ones((3,3),np.uint8)),(0,0),.7)
    # Only the strip exposed by a moving edge ever becomes visible.
    backing = cv2.inpaint(base,np.uint8(alpha>0)*255,4,cv2.INPAINT_TELEA)
    def save(name,rgb,a):
        layer=Image.fromarray(np.dstack((rgb,a))[31:351,26:418])
        layer.save(ASSETS/name,lossless=True,method=6)
    save("gesture-backing.webp",backing,np.where(alpha>245,255,0).astype("uint8"))
    # The brown iris and its highlight travel together behind the original rim.
    # Fit the hidden ivory from neighbouring sclera to preserve its soft light.
    whites = base.copy()
    iris_alpha = np.zeros_like(alpha)
    eye_alpha = np.zeros_like(alpha)
    eyes = [
        ([(144,196),(147,191),(155,185),(165,181),(177,180),(185,181),(190,184),
          (195,190),(195,196),(188,202),(179,206),(168,209),(158,209),(150,206),(145,201)], (184.5,191.5), (9.25,11.45)),
        ([(215,167),(216,156),(220,146),(226,140),(233,137),(239,139),(244,145),
          (249,153),(251,162),(249,169),(244,175),(237,179),(229,181),(221,179),(217,175)], (245.1,157.6), (6.1,12.25)),
    ]
    y,x=np.mgrid[:alpha.shape[0],:alpha.shape[1]]
    for outline, (cx,cy), (rx,ry) in eyes:
        eye=np.zeros_like(alpha)
        cv2.fillPoly(eye,[np.int32(outline)],255,lineType=cv2.LINE_AA)
        # An independent, complete oval keeps the rim and the coral fur behind
        # when the gaze turns inward. Retain the photographed catchlights.
        tilt=np.deg2rad(16 if cx<200 else 18)
        u=(x-cx)*np.cos(tilt)-(y-cy)*np.sin(tilt)
        v=(x-cx)*np.sin(tilt)+(y-cy)*np.cos(tilt)
        radius=np.sqrt((u/rx)**2+(v/ry)**2)
        iris=np.uint8(np.clip((1-radius)*rx+.5,0,1)*255)
        # Reconstruct the sclera obscured by the iris using its own ivory
        # surface. A smooth fit avoids sampling the lash or leaving a catchlight.
        xx,yy=(x-cx)/24,(y-cy)/24
        surface=np.stack([np.ones_like(xx),xx,yy,xx*yy,xx*xx,yy*yy],axis=-1)
        known=(eye>240)&(radius>1.3)&(base[:,:,1]>146)&(base[:,:,2]>106)
        fit=np.linalg.lstsq(surface[known],base[known],rcond=None)[0]
        ivory=np.clip(surface@fit,[207,172,137],[255,242,219])
        cover=np.clip((x-cx+rx+7)/6,0,1)*(eye>0)
        whites=np.uint8(whites*(1-cover[:,:,None])+ivory*cover[:,:,None])
        iris_alpha=np.maximum(iris_alpha,iris)
        eye_alpha=np.maximum(eye_alpha,eye)
    save("gesture-eyes.webp",whites,cv2.dilate(eye_alpha,np.ones((5,5),np.uint8)))
    save("gesture-irises.webp",base,iris_alpha)
    save("gesture-body.webp",base,np.minimum(alpha,255-eye_alpha))

    # The approved blink already contains a sculpted cheek and a curved dark
    # upper lash. Reveal those surfaces over the aperture while the nose,
    # whiskers and eye sockets travel rigidly with the head.
    frames = json.loads((ASSETS.parent/"baked/manifest.json").read_text())["catFrames"]
    closed_frame = frames[2]
    cx,cy,cw,ch = [closed_frame[k] for k in ("x","y","w","h")]
    blink = Image.open(ASSETS/"cat-idle.webp").crop((cx,cy,cx+cw,cy+ch))
    closed = Image.fromarray(base).convert("RGBA")
    closed.alpha_composite(blink, (48,27))
    closed = np.array(closed.convert("RGB"))
    atlas = Image.new("RGBA", (128*4,92*4))
    for i in range(16):
        closure = (i+1)/16
        canvas = Image.new("RGBA", (base.shape[1],base.shape[0]))
        for outline,_,_ in eyes:
            socket = np.zeros_like(alpha)
            cv2.fillPoly(socket,[np.int32(outline)],255)
            socket = cv2.dilate(socket,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(13,13)))
            socket = cv2.GaussianBlur(socket,(0,0),1.25)
            # Native upper and lower aperture contours, and the painted lash at rest.
            if outline[0][0] < 200:
                anchors = [(137,193,194,194),(144,189,193,201),(153,182,194,207),
                    (161,178,195,210),(170,176,193,211),(180,176,190,208),
                    (188,178,187,203),(194,183,184,197),(198,184,184,188)]
            else:
                anchors = [(210,160,161,165),(216,150,163,175),(222,141,164,181),
                    (230,134,163,182),(238,133,162,181),(244,138,158,177),
                    (249,145,155,172),(254,150,152,162),(257,152,152,154)]
            ax,top,line,bottom = np.array(anchors).T
            upper = np.interp(x,ax,top)
            lash = np.interp(x,ax,line)
            lower = np.interp(x,ax,bottom)
            # Move the dark upper lash first. The softer lower cheek follows.
            up = (upper-lash)*(1-closure)
            down = (lower-lash)*(1-closure)
            a = np.clip(lash+up+1.6-y,0,1)
            b = np.clip(y-lash-down-.4,0,1)
            sy = np.where(a>0,y-up,y-down)
            rgb = cv2.remap(closed,x.astype("float32"),sy.astype("float32"),cv2.INTER_LINEAR)
            opacity = socket*np.maximum(a,b)
            # The fully closed approved drawing includes the entire lash.
            if i==15:
                rgb, opacity = closed, socket
            canvas.alpha_composite(Image.fromarray(np.dstack((rgb,opacity.astype("uint8")))))
        atlas.paste(canvas.crop((132,128,260,220)),((i%4)*128,(i//4)*92))
    atlas.save(ASSETS/"gesture-lids.webp",lossless=True,method=6)

    # Keep the stage cat's face and jaw. Register only the mouth of the selected
    # win expression to its original muzzle, with a soft tissue boundary.
    ref = Image.open(Path(__file__).with_name("win-mouth-source.webp")).convert("RGBA")
    mouth = np.array(ref)
    y,x = np.mgrid[:mouth.shape[0],:mouth.shape[1]]
    # The chosen smile originally ended in a horizontal crop below the chin.
    # Feather to neutral long before that boundary and keep its cream muzzle.
    radius=np.sqrt(((x-130)/24)**2+((y-124)/24)**2)
    soft=np.clip((1.12-radius)/.38,0,1)
    mouth[:,:,3]=np.uint8(mouth[:,:,3]*soft)
    Image.fromarray(mouth).save(ASSETS/"win-expression.webp",lossless=True,method=6)

if __name__=="__main__":
    bake()
