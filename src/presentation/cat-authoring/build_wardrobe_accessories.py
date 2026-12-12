"""Bake Bandit's original accessory miniatures. Requires Pillow, OpenCV, NumPy and fontTools."""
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


def paper_crown():
    a=Miniature()
    a.piece("M 16 28 Q 17 21 24 28 L 54 46 L 77 17 Q 82 10 87 18 L 103 43 L 135 26 Q 144 21 142 30 L 130 82 Q 79 100 30 80 Z","#87487f",4)
    a.piece("M 22 29 L 56 50 L 49 75 L 32 77 Z","#a7599a",2,shadow=0)
    a.piece("M 78 19 Q 81 14 84 19 L 105 53 L 84 73 L 61 66 Z","#bd73ae",3,shadow=0)
    a.piece("M 129 30 Q 139 23 142 26 L 131 47 L 120 38 Z","#dd9fc0",2.3)
    a.piece("M 28 66 Q 74 82 132 66 L 129 83 Q 79 100 31 82 Z","#86436f",3.3)
    a.line("M 33 70 Q 77 84 128 70","#e4a5c5",2.1,.8)
    a.line("M 50 61 L 55 49 M 99 53 L 86 31","#7a3a6e",1.3,.52)
    return a


def stocking():
    a=Miniature()
    a.piece("M 21 74 Q 23 48 48 29 C 64 15 89 9 109 18 Q 130 29 136 48 L 124 59 C 119 48 111 42 100 43 Q 101 55 108 72 Q 69 87 21 74 Z","#a92c46",8)
    a.line("M 39 61 Q 50 34 74 27 M 77 62 Q 79 43 90 34","#e88287",2.3,.47)
    a.piece("M 19 66 Q 59 72 102 61 Q 109 61 111 73 Q 114 83 105 86 Q 60 99 20 89 Q 12 86 14 78 Q 13 70 19 66 Z","#f6e2bb",6)
    for i in range(10):
        xx=23+i*8.6; yy=76+4*np.sin(i*.39)
        a.line(f"M {xx} {yy-5} q -2 6 0 11","#cfb596",1.45,.65)
    return a


def pom():
    a=Miniature()
    r=np.hypot(X-131,Y-56)
    theta=np.arctan2(Y-56,X-131)
    m=np.clip((11.3+.6*np.sin(theta*11)+.4*np.sin(theta*17)-r)*S,0,1)
    a.relief(m,"#f7e9cb",height=10*np.sqrt(np.clip(1-(r/12)**2,0,1)),grain=1.6)
    return a


def bauble_crown():
    a=Miniature()
    for x,y,r,hue in [(33,51,13,"#b94b50"),(128,49,13,"#36897d"),(80,35,18,"#cf953b")]:
        a.piece(f"M {x-4} {y+r-1} L {x+4} {y+r-1} L {x+3} 76 L {x-3} 76 Z","#ae752d",2,material="metal")
        a.sphere(x,y,r,r,hue,True)
        a.layer(oval(x-r*.35,y-r*.38,r*.20,r*.12),color("#fff0c8"),.82)
    a.piece("M 18 64 Q 76 82 143 62 L 139 81 Q 79 101 23 83 Z","#d7a550",4,material="metal")
    a.line("M 25 68 Q 77 83 136 67","#ffe5a7",2.1)
    a.line("M 28 80 Q 79 94 134 78","#97662f",1.6,.72)
    return a


def bandana():
    a=Miniature()
    a.piece("M 127 43 Q 145 38 151 43 Q 148 54 133 60 Q 145 64 147 74 Q 132 78 123 67 L 116 53 Z","#455c77",4)
    a.piece("M 15 42 Q 65 54 130 37 Q 129 51 115 64 L 78 95 Q 72 100 67 95 L 28 63 Q 18 53 15 42 Z","#334966",7)
    a.piece("M 14 37 Q 68 48 129 32 Q 138 33 136 44 Q 84 66 21 54 Q 10 50 14 37 Z","#50637b",5)
    a.line("M 28 55 Q 58 76 73 89 Q 86 79 103 63","#95a1a5",1.45,.7)
    a.star(77,69,8.5,9,"#f3d9a8",1.5)
    return a


def scarf():
    a=Miniature()
    a.piece("M 105 44 Q 118 46 122 59 Q 130 79 145 79 L 136 95 Q 123 99 108 82 Q 95 64 96 53 Z","#387d75",5)
    for k in range(3):
        a.line(f"M {122+4*k} {86+1.6*k} l 5 -9","#8aac91",2.4,.85)
    a.piece("M 15 39 Q 54 53 108 37 Q 120 31 130 39 Q 137 47 125 55 Q 81 80 28 65 Q 15 62 12 52 Q 9 44 15 39 Z","#387f77",8)
    a.piece("M 14 34 Q 47 46 85 39 Q 108 36 122 30 Q 132 28 136 36 Q 140 44 129 49 Q 70 70 19 51 Q 10 45 14 34 Z","#518e82",7)
    a.line("M 24 39 Q 61 51 98 41","#94b7a4",2,.56)
    a.piece("M 103 44 Q 111 35 123 37 Q 132 40 127 51 Q 126 63 114 62 Q 105 61 103 54 Z","#43867a",5)
    return a


def collar():
    a=Miniature()
    a.piece("M 11 38 Q 76 53 145 32 Q 150 44 141 49 Q 80 72 23 58 Q 12 55 11 38 Z","#315e4d",4.4)
    a.line("M 18 42 Q 78 56 139 39","#9bb287",1.8,.87)
    a.relief(oval(81,58,4.7,7)-oval(81,58,2,4),"#c59b50",1.5,material="metal")
    return a


def bell():
    a=Miniature()
    a.sphere(81,74,12,12,"#d7a249",True)
    a.line("M 70 72 Q 79 76 92 70","#ffe2a2",2.1)
    a.line("M 75 78 Q 80 81 87 76 M 81 80 L 82 85","#6c4a31",1.9)
    return a


def glasses(which):
    a=Miniature()
    if which=="mono":
        a.line("M 101 65 C 109 67 103 80 113 83","#886438",2.3)
        ring=oval(76,51,28,26)-oval(76,51,23.4,21.5)
        a.relief(ring,"#bd934f",2.4,material="metal")
        a.layer(oval(76,51,23.5,21.6),color("#f6d190"),.065)
        a.line("M 54 45 Q 58 31 71 29","#fff1bf",1.9,.85)
        a.line("M 60 43 l 6 -6","#fff1cf",1.45,.48)
        return a
    squared=which=="frost"
    hue="#78b8cf" if squared else "#ae7537"
    a.line("M 8 50 Q 4 46 4 43 M 149 46 Q 155 43 157 39",hue,4.5)
    a.relief(shape("M 67 49 Q 77 36 88 47",4.6),hue,2,material="metal")
    for cx,cy,rx,ry in [(39,54,30,23),(116,50,27,22)]:
        a1=np.abs((X-cx)/rx);a2=np.abs((Y-cy)/ry)
        power=3.55 if squared else 2
        outer=np.clip((1-(a1**power+a2**power)**(1/power))*ry*S+.5,0,1)
        inner=np.clip((1-((np.abs(X-cx)/(rx-4))**power+(np.abs(Y-cy)/(ry-4))**power)**(1/power))*(ry-4)*S+.5,0,1)
        a.layer(inner,color("#c5edf1" if squared else "#ffce7e"),.075 if squared else .13)
        a.relief(outer-inner,hue,2.2,material="metal")
        a.line(f"M {cx-rx+5} {cy-7} Q {cx-rx+9} {cy-ry+3} {cx-4} {cy-ry+2}","#ebf6e8" if squared else "#ffe5a4",1.55,.88)
    return a


def cuff():
    a=Miniature()
    cuff=shape("M 54 20 Q 74 14 98 18 C 113 38 114 64 101 85 Q 80 91 59 85 C 73 65 73 39 54 24 Q 52 21 54 20 Z")
    a.relief(cuff,"#eee2bf",3)
    # Shade the wrap across the full cylinder, including both disappearing ends.
    edge=np.clip(np.abs((Y-47)/40),0,1)**2
    a.layer(cuff,color("#897759"),edge*.34)
    for off in [-34,0,34]:
        stripe=shape(f"M 48 {68+off} Q 76 {61+off} 116 {31+off}",10.5)
        a.layer(stripe*cuff,color("#65a88a"),.92-edge*.20)
        a.layer(shape(f"M 48 {65+off} Q 76 {58+off} 116 {28+off}",1.8)*cuff,color("#a3c9b0"),.76)
    a.line("M 58 22 Q 70 17 89 19","#ffeed6",1.7,.76)
    return a


def ribbon():
    a=Miniature()
    for path in ["M 76 56 Q 65 78 44 83 L 52 89 L 52 97 Q 77 86 84 63 Z",
                 "M 84 57 Q 90 79 112 86 L 110 75 L 119 75 Q 102 66 93 51 Z"]:
        a.piece(path,"#b03e67",3)
    for path in ["M 76 56 C 60 47 42 25 30 26 C 18 28 24 57 32 66 Q 45 74 76 61 Z",
                 "M 84 56 Q 115 16 129 23 C 140 30 130 56 118 63 Q 105 69 84 62 Z"]:
        a.piece(path,"#c84d79",5)
    a.piece("M 30 32 Q 48 31 64 52 Q 44 49 32 41 Z","#913557",2,shadow=0)
    a.piece("M 95 52 Q 110 30 127 28 Q 126 37 120 42 Z","#973956",2,shadow=0)
    a.piece("M 70 49 Q 76 44 88 47 Q 95 50 91 63 Q 88 69 77 67 Q 69 65 70 49 Z","#d56684",4)
    return a


def tail_star():
    a=Miniature()
    a.piece("M 60 28 Q 71 15 84 24 L 90 35 L 77 42 Z","#aa793f",3)
    a.star(81,60,37,35,"#d9aa52",7)
    a.line("M 69 51 L 77 48 L 81 38 M 88 74 L 94 78","#ffe1a0",2,.9)
    return a


def bake():
    DEST.mkdir(parents=True,exist_ok=True)
    bow=Miniature()
    old=Image.open(HERE/"wardrobe-original-bow.png").convert("RGBA")
    bow.image.alpha_composite(old.resize((150*S,82*S),Image.Resampling.LANCZOS),(5*S,15*S))
    items=[paper_crown(),stocking(),bauble_crown(),bow,bandana(),scarf(),collar(),
           glasses("mono"),glasses("lookout"),glasses("frost"),cuff(),ribbon(),tail_star(),pom(),bell()]
    sheet=Image.new("RGBA",(4*W*2,4*H*2))
    for i,item in enumerate(items):
        face=item.image.resize((W*2,H*2),Image.Resampling.LANCZOS)
        sheet.paste(face,(i%4*W*2,i//4*H*2))
    sheet.save(DEST/"bandit-accessories.webp",lossless=True,method=6)


if __name__=="__main__":
    bake()
