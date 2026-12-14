"""Bake Bandit's fitted wardrobe, including the chin and tail holdout mattes. Requires Pillow, OpenCV, NumPy and fontTools."""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageColor
from fontTools.pens.basePen import BasePen
from fontTools.svgLib.path import parse_path

HERE = Path(__file__).resolve().parent
DEST = HERE.parents[2] / "public/assets/bauble-bandit/wardrobe/accessories"
S = 3
W, H = 160, 112
Y, X = np.mgrid[:H*S, :W*S] / S
LIGHT = np.array([-.44, -.62, .65])
GRAIN = np.random.default_rng(5761).normal(0, 1, X.shape)


class Outline(BasePen):
    """Sample the original cubic shapes at baking resolution."""
    def __init__(self):
        super().__init__(None)
        self.contours = []

    def _moveTo(self, p):
        self.contours.append([p])

    def _lineTo(self, p):
        self.contours[-1].append(p)

    def _curveToOne(self, a, b, c):
        start = self.contours[-1][-1]
        t = np.linspace(0, 1, 25)[1:, None]
        self.contours[-1].extend((1-t)**3*start + 3*(1-t)**2*t*a + 3*(1-t)*t*t*b + t**3*c)

    def _qCurveToOne(self, a, b):
        start = self.contours[-1][-1]
        t = np.linspace(0, 1, 19)[1:, None]
        self.contours[-1].extend((1-t)**2*start + 2*(1-t)*t*a + t*t*b)

    def _closePath(self):
        self.contours[-1].append(self.contours[-1][0])


def shape(path, stroke=0):
    pen = Outline()
    parse_path(path, pen)
    m = np.zeros(X.shape, np.uint8)
    for contour in pen.contours:
        points = np.rint(np.array(contour)*S).astype(np.int32)
        if stroke:
            width = max(1, round(stroke*S))
            cv2.polylines(m,[points],False,255,width,cv2.LINE_AA)
            for point in (points[0], points[-1]):
                cv2.circle(m,point,width//2,255,-1,cv2.LINE_AA)
        else:
            cv2.fillPoly(m,[points],255,cv2.LINE_AA)
    return m / 255.


def oval(cx, cy, rx, ry):
    return np.clip((1-np.hypot((X-cx)/rx,(Y-cy)/ry))*min(rx,ry)*S+.5,0,1)


def color(hexcode):
    return np.array(ImageColor.getrgb(hexcode), dtype=float)


class Miniature:
    def __init__(self):
        self.image = Image.new("RGBA",(W*S,H*S))

    def layer(self, m, rgb, alpha=1):
        pixels = np.empty((*X.shape,4),np.uint8)
        pixels[:,:,:3] = np.clip(rgb,0,255)
        pixels[:,:,3] = np.clip(m*alpha*255,0,255)
        self.image.alpha_composite(Image.fromarray(pixels))

    def relief(self, m, hue, depth=4, *, material="felt", shadow=1, grain=1, height=None):
        if shadow:
            drop = cv2.GaussianBlur(m,(0,0),1.25*S*shadow)
            drop = cv2.warpAffine(drop,np.float32([[1,0,1*S*shadow],[0,1,2.1*S*shadow]]),(W*S,H*S))
            self.layer(drop,color("#512e27"),.30)
        if height is None:
            dist = cv2.distanceTransform(np.uint8(m>.45),cv2.DIST_L2,5)/S
            u = np.clip(dist/max(depth,.3),0,1)
            height = depth*np.sqrt(1-(1-u)**2)
        dy,dx = np.gradient(cv2.GaussianBlur(height,(0,0),S*.52),1/S)
        norm = np.sqrt(dx*dx+dy*dy+1)
        lit = (-dx*LIGHT[0]-dy*LIGHT[1]+LIGHT[2])/norm
        shine = np.clip((-dx*-.24-dy*-.35+.90)/norm,0,1)
        base = color(hue)
        broad = .09 - .12*(X/W) - .13*(Y/H)
        k = (.67 + .49*lit + broad)
        fib = GRAIN * (.6 if material=="metal" else 1.8)*grain
        spec = (shine**(19 if material=="metal" else 8))*(59 if material=="metal" else 10)
        rgb = base*k[:,:,None] + np.array([1,.83,.62])*spec[:,:,None] + fib[:,:,None]
        self.layer(m,rgb)

    def piece(self,path,hue,depth=4,**options):
        m=shape(path)
        self.relief(m,hue,depth,**options)
        return m

    def line(self,path,hue,width=2,alpha=1):
        self.layer(shape(path,width),color(hue),alpha)

    def sphere(self,cx,cy,rx,ry,hue,metal=False):
        r=((X-cx)/rx)**2+((Y-cy)/ry)**2
        self.relief(oval(cx,cy,rx,ry),hue,height=min(rx,ry)*np.sqrt(np.clip(1-r,0,1)),
                    material="metal" if metal else "felt")

    def star(self,cx,cy,rx,ry,hue,depth=2):
        # Rounded points and eased valleys, stitched like a padded tree ornament.
        path="M 0 -1 C .10 -1.02 .17 -.48 .33 -.35 C .52 -.27 1 -.32 .98 -.14 C .95 .01 .59 .24 .53 .40 C .50 .57 .64 .97 .46 .95 C .30 .91 .10 .65 0 .64 C -.13 .65 -.40 .99 -.53 .91 C -.64 .83 -.47 .46 -.51 .32 C -.56 .14 -.99 -.07 -.95 -.23 C -.89 -.37 -.46 -.26 -.31 -.39 C -.18 -.53 -.13 -.97 0 -1 Z"
        pen=Outline();parse_path(path,pen)
        pts=np.array(pen.contours[0])*[rx,ry]+[cx,cy]
        mask=np.zeros(X.shape,np.uint8)
        cv2.fillPoly(mask,[np.int32(pts*S)],255,cv2.LINE_AA)
        self.relief(mask/255,hue,depth)



def ribbing(a, m, pitch, bend, strength, light="#f4d7b4"):
    """Warp each rib over the knitted surface, keeping the outer seam continuous."""
    phase=2*np.pi*(X+bend)/pitch
    a.layer(m,color("#241b24"),strength*(.5+.5*np.cos(phase))**3)
    a.layer(m,color(light),strength*.64*(.5+.5*np.cos(phase-.95))**5)


def paper_crown():
    a=Miniature()
    a.piece("M 6 35 L 37 45 L 75 29 L 105 45 L 150 31 L 139 71 Q 75 91 18 70 Z","#63315c",2)
    a.piece("M 4 25 L 51 51 L 74 9 Q 76 5 80 10 L 102 49 L 153 18 L 139 82 C 102 100 48 98 18 78 Z","#a74f85",2.5)
    a.piece("M 5 26 L 49 51 L 39 85 L 18 78 Z","#c178a6",1.3,shadow=0)
    a.piece("M 74 10 L 79 11 L 102 49 L 89 90 L 63 89 Z","#c47fa8",1.8,shadow=0)
    a.piece("M 152 18 L 146 48 L 125 35 Z","#efb2c2",1.9)
    a.piece("M 15 65 C 45 84 106 86 143 65 L 139 83 C 102 101 47 99 18 79 Z","#873d70",2.6)
    a.line("M 17 67 C 55 88 111 86 141 68","#f0b5cd",1.8)
    for x,y in [(42,83),(78,89),(115,83)]:
        a.sphere(x,y,2.4,2,"#eab585",True)
    return a


def stocking():
    a=Miniature()
    m=a.piece("M 7 79 C 10 54 28 31 51 22 C 72 12 95 8 111 15 C 131 22 140 40 136 62 L 123 67 C 118 48 109 40 98 38 C 103 51 112 57 112 71 Q 69 96 7 79 Z","#ad2943",8)
    ribbing(a,m,6,.16*(Y-45)+2*np.sin(Y/17),.16)
    a.line("M 23 64 Q 40 29 76 22 M 101 29 Q 122 34 125 49","#ea7581",2,.54)
    band=a.piece("M 9 66 C 36 78 79 76 104 61 C 110 58 116 69 116 77 C 116 83 112 87 107 89 Q 55 108 7 88 C 2 84 3 71 9 66 Z","#edddbd",6)
    ribbing(a,band,7,.13*(Y-68)+2*np.sin(X/20),.29,"#fff4d8")
    a.line("M 9 68 Q 56 85 105 64","#fff1d2",1.8)
    return a


def pom():
    a=Miniature()
    r=np.hypot(X-133,Y-65); ang=np.arctan2(Y-65,X-133)
    m=np.clip((12.8+.8*np.sin(ang*13)+.45*np.cos(ang*21)-r)*S,0,1)
    a.relief(m,"#f1dfbf",height=12*np.sqrt(np.clip(1-(r/14)**2,0,1)),grain=2)
    for x,y in [(126,61),(131,57),(135,60),(128,67),(139,67)]:
        a.line(f"M {x} {y} q 1.4 -2.5 3 -2","#fff0d6",1.4,.7)
    return a


def bauble_crown():
    a=Miniature()
    a.piece("M 6 55 Q 69 32 150 46 L 146 60 Q 78 50 11 67 Z","#91622e",4,material="metal")
    for x,y,r,hue in [(26,57,15,"#b53244"),(130,53,16,"#237f79"),(79,45,24,"#ce9236")]:
        a.sphere(x,y,r,r,hue,True)
        a.layer(oval(x-r*.32,y-r*.38,r*.22,r*.13),color("#fff7d9"),.93)
        a.line(f"M {x-r*.76} {y+r*.22} q {r*.8} {r*.5} {r*1.52} {-r*.1}","#f3c586",1.7,.73)
    a.piece("M 5 59 C 19 67 32 72 49 70 Q 64 67 79 66 Q 96 66 109 68 Q 135 67 153 54 L 146 82 C 114 99 46 103 14 82 Z","#c79743",6,material="metal")
    a.line("M 10 63 Q 34 77 51 73 Q 77 65 102 71 Q 132 75 150 59","#ffe8a4",2.5)
    a.line("M 17 81 Q 79 104 143 80","#805222",2.4)
    for x,y in [(35,79),(78,83),(124,77)]:
        a.sphere(x,y,3.8,3.5,"#f6c777",True)
    return a


def beanie(fitted=False):
    a=Miniature()
    fit=FITS["black-beanie"]
    px,py,k,t,ax,ay=fit
    mx=px+k*((X-ax)*np.cos(t)-(Y-ay)*np.sin(t))
    my=py+k*((X-ax)*np.sin(t)+(Y-ay)*np.cos(t))
    def trace(path): return plate_shape(path,fit)
    crown=trace("M 101 205 C 107 170 137 148 155 124 C 169 103 179 82 201 64 C 230 39 273 27 306 44 C 337 56 359 77 381 99 C 404 119 422 136 427 156 Q 401 157 369 151 C 304 152 233 173 173 199 Q 130 219 101 212 Z")
    cuff=trace("M 101 184 C 135 183 164 170 200 151 C 247 128 299 111 345 112 Q 388 112 420 133 C 427 139 430 148 429 157 Q 428 164 423 169 C 389 148 350 145 315 151 C 264 158 225 177 183 198 Q 135 222 103 220 C 98 215 96 197 101 184 Z")
    if fitted:
        # The fur in front of the dome is the actual painted ear. Each
        # opening follows the curved junction of the ear and forehead.
        left=trace("M 61 158 C 59 100 74 79 105 85 Q 135 83 172 101 C 166 126 146 153 134 172 C 125 188 118 203 116 216 Q 109 230 107 240 L 65 215 Z")
        right=trace("M 286 74 Q 318 3 348 0 C 374 -4 402 37 420 98 Q 425 116 413 120 C 386 131 345 107 319 82 Q 303 68 291 78 Z")
        far_rim=trace("M 423 109 Q 434 132 443 148 L 446 183 L 416 169 Q 432 151 423 125 Z")
        ears=np.maximum.reduce([left,right,far_rim])
        cat_alpha=np.asarray(Image.open(DEST.parents[1]/"cat.webp").getchannel("A"))
        ear_alpha=cv2.remap(cat_alpha,np.float32(mx),np.float32(my),cv2.INTER_LINEAR)
        ears*=ear_alpha/255.
        crown*=1-ears
        cuff*=1-ears
    # Meridians converge on the gathered crown. Their spacing narrows at
    # either temple as the knit turns away from the viewer.
    yc=my+.19*(mx-254)
    radius=168*np.sqrt(np.maximum(.06,1-((np.minimum(yc,182)-183)/159)**2))
    angle=np.arcsin(np.clip((mx-252)/radius,-.996,.996))
    phase=angle*62+.85*np.sin(yc/43)
    light=np.exp(-((mx-224)/92)**2-((yc-103)/57)**2)
    a.relief(crown,"#44414a",4.3,shadow=.55,grain=1.5)
    a.layer(crown,color("#a19aa1"),.32*light)
    a.layer(crown,color("#221e29"),.36*(1-light))
    a.layer(crown,color("#211d28"),.32*(.5+.5*np.cos(phase))**3)
    a.layer(crown,color("#a098a0"),.22*(.5+.5*np.cos(phase-.98))**4)
    if fitted:
        edge=cv2.distanceTransform(np.uint8(ears<.45),cv2.DIST_L2,5)/S
        a.layer(crown,color("#24212b"),.42*np.exp(-((edge-1.6)/1.2)**2))
        a.layer(crown,color("#8d858f"),.28*np.exp(-((edge-3.1)/.7)**2))
    a.relief(cuff,"#36333c",4.1,shadow=.7,grain=1.3)
    cuff_light=np.exp(-((mx-234)/117)**2)
    a.layer(cuff,color("#8d878c"),.21*cuff_light)
    angle=np.arcsin(np.clip((mx-263)/180,-.98,.98))
    phase=angle*105+.035*(my-148)
    a.layer(cuff,color("#191821"),.36*(.5+.5*np.cos(phase))**2.5)
    a.layer(cuff,color("#a09aa0"),.24*(.5+.5*np.cos(phase-.96))**4)
    roll=trace("M 101 184 C 135 183 164 170 200 151 C 247 128 299 111 345 112 Q 388 112 420 133 L 421 136 Q 388 117 345 116 C 298 115 251 131 201 155 C 167 172 134 190 101 189 Z")
    a.layer(cuff*roll,color("#a19aa0"),.58)
    tab=trace("M 355 122 Q 365 123 374 127 L 371 139 Q 362 135 352 134 Z")*cuff
    a.relief(tab,"#887663",1,shadow=0)
    a.layer(tab*trace("M 358 127 L 369 130 L 369 132 L 357 130 Z"),color("#dbc4a2"))
    if fitted:
        # The soft recess at each ear opening also catches the cast edge
        # of the embroidery and the small contact shadow from the cuff.
        rgba=np.array(a.image);rgba[:,:,3]=np.uint8(rgba[:,:,3]*(1-ears))
        a.image=Image.fromarray(rgba)
    return a

def band(path_y=0):
    return "M 3 29 C 33 42 65 45 90 40 C 121 34 137 25 153 17 L 151 39 C 125 61 94 72 69 73 C 36 71 14 56 5 45 Z"


def bow():
    a=Miniature()
    a.piece(band(),"#892539",3)
    for path in ["M 78 54 Q 39 17 20 24 C 10 28 11 65 24 75 Q 39 85 72 62 Z",
                 "M 83 53 Q 114 24 133 17 C 148 12 149 55 139 63 Q 124 76 87 62 Z"]:
        a.piece(path,"#bd344c",6)
    a.piece("M 18 35 Q 27 25 58 47 Q 39 41 21 51 Z","#81273b",2,shadow=0)
    a.piece("M 98 49 Q 122 30 140 25 Q 143 30 140 36 Q 118 40 98 49 Z","#7b2239",2,shadow=0)
    a.line("M 20 27 Q 34 23 52 37 M 109 59 Q 126 62 137 53","#ed7582",2.6,.8)
    a.piece("M 64 45 Q 71 40 84 41 Q 94 42 95 51 L 92 64 Q 90 69 78 70 Q 65 70 64 63 Z","#cd4056",6)
    a.line("M 69 46 Q 75 44 83 45","#f29191",2.1,.8)
    return a


def bandana():
    a=Miniature()
    a.piece("M 117 49 Q 134 34 151 33 L 143 52 L 154 61 Q 135 64 121 59 Z","#405977",4)
    a.piece("M 3 26 C 44 47 100 45 150 20 C 136 42 122 63 99 80 L 77 100 Q 71 106 65 101 C 41 86 16 58 3 39 Z","#334d70",6.5)
    a.piece("M 5 28 Q 64 62 146 25 L 136 43 Q 103 64 72 68 Q 35 60 10 44 Z","#425f80",4)
    a.line("M 14 49 Q 42 82 70 97 Q 83 87 95 77","#91a3ae",1.7,.9)
    a.line("M 22 46 Q 48 63 72 64 M 87 61 Q 107 54 121 46","#223954",2.7,.8)
    a.star(77,81,8,7.8,"#f1dfb8",1.7)
    return a


def scarf():
    a=Miniature()
    end=a.piece("M 108 41 Q 126 44 128 63 Q 128 78 150 78 L 143 98 Q 121 104 108 78 L 96 56 Z","#357d75",6)
    ribbing(a,end,6,-.26*Y,.22)
    a.line("M 125 90 l 2 -6 M 132 94 l 3 -9 M 139 94 l 3 -8","#a0bd9e",2.9)
    m=a.piece("M 5 28 C 38 47 89 54 142 27 Q 154 27 153 42 Q 150 62 100 78 C 73 89 33 77 12 59 Q 4 52 5 44 Z","#438f80",9)
    ribbing(a,m,7.8,2*np.sin(X/29)+Y*.25,.20)
    a.piece("M 5 27 Q 66 58 142 21 Q 154 16 152 31 Q 137 48 102 57 Q 45 75 9 46 Z","#52998b",7)
    a.line("M 17 36 Q 40 49 60 50 M 100 45 Q 124 38 138 28","#99beaa",2.1,.7)
    a.piece("M 108 47 Q 118 35 130 40 Q 144 47 132 59 Q 129 68 116 66 Q 102 60 108 47 Z","#337b72",5)
    return a


def collar():
    a=Miniature()
    a.piece(band(),"#35624e",4)
    a.line("M 10 37 C 58 64 90 64 147 30","#89a27a",2.3)
    a.line("M 16 49 Q 67 86 139 45","#233e36",1.8)
    a.piece("M 72 53 Q 77 50 83 51 L 87 70 Q 82 75 74 72 Z","#ab8041",2,material="metal")
    a.relief(np.maximum(0,oval(81,70,6,7)-oval(81,70,3,4)),"#d1a459",1.3,material="metal")
    for x,y in [(29,53),(116,48)]: a.sphere(x,y,2.3,2.3,"#d2ac70",True)
    return a


def bell():
    a=Miniature()
    a.sphere(81,86,14,14,"#d2a04b",True)
    a.line("M 68 83 Q 81 89 94 81","#ffde92",2.8)
    a.line("M 74 92 Q 82 96 90 89 M 82 94 l 0 5","#714c30",2.4)
    a.layer(oval(76,80,3.1,2),color("#fff1ba"),.82)
    return a

# Fits use the original 680 x 554 crouching cat. Each tuple contains the
# attachment center on the cat, scale and angle, then the pivot in the cell.
FITS={
    "paper-party-crown": (234,146,1.58,-.26,78,83),
    "stocking-cap": (225,146,2.00,-.26,58,87),
    "bauble-crown": (235,151,1.59,-.26,79,85),
    "red-bow-tie": (285,417,1.24,-.18,80,54),
    "midnight-bandana": (287,393,1.49,-.23,80,53),
    "evergreen-scarf": (293,396,1.52,-.23,80,51),
    "jingle-collar": (285,388,1.55,-.24,80,52),
    "crooked-monocle": (201,308,1.64,-.21,75,52),
    "lookout-specs": (269,289,2.31,-.23,80,58),
    "frost-frames": (269,289,2.31,-.23,80,58),
    "peppermint-tail-cuff": (626,224,1.40,1.29,81,54),
    "gift-ribbon-tail-bow": (587,166,1.17,.03,80,58),
    "stolen-star": (510,221,1.45,0,78,56),
    "bandit-eye-mask": (270,277,2.64,-.22,80,58),
    "black-beanie": (260,140,2.50,-.11,80,61),
}


def plate_shape(path, fit):
    """Trace in source-cat pixels so opposite eye openings retain their perspective."""
    px,py,k,t,ax,ay=fit
    pen=Outline();parse_path(path,pen)
    cs,sn=np.cos(t),np.sin(t)
    mask=np.zeros(X.shape,np.uint8)
    for points in pen.contours:
        p=(np.array(points)-[px,py]) @ np.array([[cs,-sn],[sn,cs]])/k+[ax,ay]
        cv2.fillPoly(mask,[np.int32(np.rint(p*S))],255,cv2.LINE_AA)
    return mask/255.


def eye_mask():
    a=Miniature();fit=FITS["bandit-eye-mask"]
    outer=plate_shape("M 91 250 Q 116 252 139 237 C 163 221 190 210 216 212 C 240 213 259 224 279 209 C 315 179 355 135 394 132 C 414 130 428 135 439 143 L 456 153 C 450 177 446 207 440 232 Q 428 286 389 312 C 359 330 331 330 301 312 Q 282 295 267 304 C 251 330 236 352 199 356 Q 147 356 120 316 Q 99 311 90 291 Q 85 270 91 250 Z",fit)
    l=plate_shape("M 135 277 C 151 259 182 248 203 248 Q 232 248 247 268 C 259 284 255 317 237 333 Q 208 357 171 335 C 147 320 140 300 135 277 Z",fit)
    r=plate_shape("M 289 255 C 308 226 352 184 385 179 Q 403 175 408 186 C 419 221 404 270 382 290 C 353 316 311 315 295 291 Q 286 279 289 255 Z",fit)
    holes=np.maximum(l,r);cloth=outer*(1-holes)
    # Shade one velvet panel over the bridge. Only the cut edge turns away
    # from light, keeping the apertures soft under an enlarged portrait.
    ends=plate_shape("M 103 264 Q 88 261 78 252 Q 75 266 90 280 Q 78 282 68 293 Q 83 301 111 289 Z",fit)
    a.relief(ends,"#504753",2.4)
    a.relief(cloth,"#403b45",.75,grain=1.5)
    nap=.12*np.exp(-((Y-(31-.12*(X-65)))/8)**2)
    a.layer(cloth,color("#9b8b98"),nap)
    fold=plate_shape("M 92 254 Q 126 263 158 243 Q 140 260 111 269 Z",fit)
    a.layer(fold*cloth,color("#716570"),.54)
    knot=plate_shape("M 91 266 Q 96 261 106 265 L 113 280 Q 112 287 103 291 Q 94 286 91 277 Z",fit)
    a.relief(knot,"#544a56",2.2)
    bridge=np.exp(-((X-83)/9)**2-((Y-51)/16)**2)
    a.layer(cloth,color("#93818c"),.21*bridge)
    fall=np.clip((X-121)/35,0,1)+np.clip((35-X)/28,0,1)
    a.layer(cloth,color("#211d26"),.36*fall)
    p=np.asarray(a.image).copy();p[:,:,3]=np.uint8(p[:,:,3]*(1-holes));a.image=Image.fromarray(p)
    return a


def eyeglasses(which):
    a=Miniature()
    if which=="crooked-monocle":
        a.line("M 99 68 C 114 66 102 83 117 86","#7e562c",2.8)
        m=np.maximum(0,oval(75,52,32,28)-oval(75,52,27.5,23.5))
        a.relief(m,"#d4ab69",2.6,material="metal")
        a.line("M 46 50 Q 49 30 69 27","#fff0bc",2.1)
        a.line("M 48 59 Q 52 73 64 76","#965a30",2.2)
        a.sphere(101,69,3.8,3.2,"#ce9e5e",True)
        a.layer(oval(75,52,27.5,23.5),color("#f8e6bf"),.047)
        return a
    fit=FITS[which];square=which=="frost-frames"
    hue="#78b8cf" if square else "#ab7037"
    outlines=([
        "M 134 268 Q 137 260 153 261 L 238 260 Q 249 260 252 277 L 255 302 Q 259 328 235 341 L 193 350 Q 166 351 154 338 L 138 307 Q 128 280 134 268 Z",
        "M 290 248 Q 290 239 308 227 L 378 190 Q 393 184 402 193 Q 410 210 408 243 L 399 268 Q 388 291 371 301 L 330 316 Q 307 319 300 299 Z"
    ] if square else [
        "M 133 278 C 141 249 195 249 226 260 C 254 271 266 305 244 330 C 221 354 181 353 158 333 Q 131 310 133 278 Z",
        "M 292 252 C 308 222 349 194 383 196 C 412 198 418 232 401 263 C 384 299 354 317 323 315 C 291 312 278 283 292 252 Z"
    ])
    for arm in ["M 113 280 Q 123 274 143 280 L 145 290 Q 125 285 112 292 Z",
                "M 400 205 Q 421 194 438 188 L 442 193 Q 424 204 404 216 Z",
                "M 245 290 Q 265 269 294 257 L 298 268 Q 272 279 253 302 Z"]:
        a.relief(plate_shape(arm,fit),hue,2.4,material="metal")
    for path in outlines:
        outer=plate_shape(path,fit)
        dist=cv2.distanceTransform(np.uint8(outer>.48),cv2.DIST_L2,5)/S
        ring=outer*np.clip((3.45-dist)*S+.55,0,1)
        a.layer(outer,color("#d8f6ff" if square else "#f7c275"),.055 if square else .11)
        a.relief(ring,hue,2.1,material="metal")
        a.layer(ring,color("#f4f4d6"),.37*np.clip((63-Y)/25,0,1))
    return a


def cuff():
    a=Miniature()
    m=a.piece("M 60 14 Q 79 9 96 17 C 109 40 112 72 102 94 Q 83 101 65 93 C 76 70 73 40 59 20 Z","#f2deba",4)
    for offset in (-42,-12,18,48):
        stripe=shape(f"M 46 {71+offset} C 67 {69+offset} 100 {43+offset} 123 {35+offset}",9.4)
        a.layer(m*stripe,color("#578f77"),.95)
        a.layer(m*shape(f"M 46 {66+offset} Q 83 {53+offset} 115 {28+offset}",1.8),color("#a5c9ab"),.72)
    a.layer(m,color("#796247"),.40*np.clip(np.abs((Y-54)/40),0,1)**2)
    a.line("M 61 19 Q 72 13 90 16","#fae7bc",2.1)
    return a


def ribbon():
    a=Miniature()
    a.piece("M 48 34 Q 68 33 97 43 L 112 62 Q 73 58 51 49 Z","#8e314e",3)
    a.piece("M 77 57 C 71 77 61 90 45 97 L 44 87 L 32 87 Q 55 74 66 55 Z","#ae3b61",4)
    a.piece("M 86 55 Q 104 70 129 71 L 118 79 L 121 91 Q 96 85 81 62 Z","#b63f67",4)
    a.piece("M 76 54 C 58 37 40 15 24 22 C 12 27 16 53 24 66 Q 39 80 75 62 Z","#c94777",6)
    a.piece("M 87 53 C 104 26 132 10 142 21 Q 154 38 134 57 C 118 68 103 68 87 62 Z","#d05580",6)
    a.piece("M 22 32 Q 28 24 41 30 Q 53 36 62 47 Q 39 41 25 48 Z","#892e51",2,shadow=0)
    a.piece("M 105 48 Q 119 28 137 24 Q 141 32 135 36 Q 120 38 105 48 Z","#923553",2,shadow=0)
    a.line("M 24 24 Q 33 19 47 29 M 105 60 Q 125 61 137 48","#f093a6",2.1,.8)
    a.piece("M 67 46 Q 78 39 91 45 Q 96 51 92 64 Q 88 71 75 69 Q 65 66 67 46 Z","#aa375c",5)
    return a


def star_strap(fitted=False):
    a=Miniature()
    if fitted:
        m=plate_shape("M 474 148 Q 479 173 484 188 C 491 209 505 221 538 235 L 532 245 C 504 232 481 216 474 198 Q 465 176 465 155 Z",FITS["stolen-star"])
    else:
        m=np.maximum(0,oval(77,40,12,18)-oval(77,39,7,13))
    a.relief(m,"#937244",2)
    return a


def tail_star():
    a=Miniature()
    a.sphere(78,56,3.8,3.4,"#d2a35a",True)
    a.relief(np.maximum(0,oval(78,60,3.4,4.7)-oval(78,60,1.5,2.4)),"#a37636",1,material="metal")
    a.star(78,83,27.5,24,"#c18a3d",4.8)
    a.star(77.8,82.6,24,20.8,"#edbd69",4.5)
    a.line("M 57 81 l 5 -1 M 68 76 l 2 -4 M 74 68 l 2 -4 M 85 74 l 3 2 M 94 80 l 4 1 M 88 93 l 1 3 M 76 94 l -3 2","#9e743e",1.2,.83)
    a.line("M 65 79 l 6 -3 l 4 -8","#ffdfa0",1.8,.82)
    return a


def bake():
    from build_expressions import head_mask,source
    import json
    DEST.mkdir(parents=True,exist_ok=True)
    ids=list(FITS)
    pieces=[paper_crown(),stocking(),bauble_crown(),bow(),bandana(),scarf(),collar(),
            eyeglasses(ids[7]),eyeglasses(ids[8]),eyeglasses(ids[9]),cuff(),ribbon(),star_strap(),eye_mask(),beanie()]
    cells=[p.image for p in pieces]+[pom().image,bell().image,tail_star().image]
    accents={"stocking-cap":(15,(132,56)),"jingle-collar":(16,(81,71)),"stolen-star":(17,(78,56))}
    slots=["head"]*3+["neck"]*4+["glasses"]*3+["tail"]*3+["glasses","head"]
    chin=head_mask().astype(float)/255
    body=source[:,:,3].astype(float)/255
    fields={}
    for i,(name,slot) in enumerate(zip(ids,slots)):
        px,py,k,t,ax,ay=FITS[name]
        data={"cell":i,"slot":slot,"pivot":[ax,ay],"fit":[px,py,k,t]}
        shown=cells[i].copy()
        if name in accents:
            cell,pivot=accents[name]
            data["accent"]={"cell":cell,"pivot":pivot}
            shown.alpha_composite(cells[cell])
        bx,by,ex,ey=shown.getchannel("A").point(lambda a:255 if a>6 else 0).getbbox()
        data["bounds"]=[round(bx/S,2),round(by/S,2),round((ex-bx)/S,2),round((ey-by)/S,2)]
        if slot=="neck" or name in ("peppermint-tail-cuff","stolen-star"):
            mx=np.float32(px+k*((X-ax)*np.cos(t)-(Y-ay)*np.sin(t)))
            my=np.float32(py+k*((X-ax)*np.sin(t)+(Y-ay)*np.cos(t)))
            matte=body*(1-chin) if slot=="neck" else body
            cover=cv2.remap(matte,mx,my,cv2.INTER_LINEAR)
            visible=star_strap(fitted=True).image if name=="stolen-star" else cells[i]
            rgba=np.array(visible);rgba[:,:,3]=np.uint8(rgba[:,:,3]*cover)
            data["wornCell"]=len(cells);cells.append(Image.fromarray(rgba))
        if name=="black-beanie":
            data["wornCell"]=len(cells);cells.append(beanie(fitted=True).image)
        fields[name]=data
    sheet=Image.new("RGBA",(4*W*2,((len(cells)+3)//4)*H*2))
    for i,cell in enumerate(cells):
        sheet.paste(cell.resize((W*2,H*2),Image.Resampling.LANCZOS),(i%4*W*2,i//4*H*2))
    sheet.save(DEST/"bandit-accessories.webp",lossless=True,method=5)
    manifest="// Generated by cat-authoring/build_wardrobe_accessories.py. Fits are in canonical cat pixels.\n"
    manifest+=f"export const WARDROBE_ATLAS = {{ columns: 4, cellWidth: {2*W}, cellHeight: {2*H}, cells: {len(cells)} }} as const;\n\n"
    manifest+="export const WARDROBE_ART = {\n"
    for name,data in fields.items():
        manifest+=f"  {json.dumps(name)}: {json.dumps(data)},\n"
    manifest+="} as const;\n"
    (HERE.parent/"BaubleWardrobeAccessoryArt.ts").write_text(manifest,encoding="utf-8")


if __name__=="__main__": bake()
