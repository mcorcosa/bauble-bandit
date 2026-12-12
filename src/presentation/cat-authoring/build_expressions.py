"""Registered expressions for the owner-selected crouching Bandit. Python, OpenCV, Pillow, NumPy and SciPy."""
from pathlib import Path
import cv2
from scipy.interpolate import CubicSpline, PchipInterpolator, RBFInterpolator
from scipy.spatial import cKDTree
import numpy as np
from PIL import Image

ASSETS=Path(__file__).resolve().parents[3]/'public/assets/bauble-bandit'
OUT=ASSETS/'caught-lights/expressions'
OUT.mkdir(exist_ok=True)
CAT=Image.open(ASSETS/'cat.webp').convert('RGBA')
# Half-size at integer coordinates keeps the stage and every expression in register.
ORIGIN=(438,92)
BOX=(116,140,420,384)
W,H=152,122
N=25
source=np.asarray(CAT).copy()
face=source[140:384,116:420,:3].copy()
Y,X=np.mgrid[140:384,116:420].astype(np.float32)
def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)
def sample(img,x,y):
    return cv2.remap(img,np.float32(x-116),np.float32(y-140),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
# Closure is positive. Negative values lift the eyelid. Gaze is expressed in
# master pixels, with brow and mouth changes applied locally on the original fur.
#                    left   right   gaze x/y   brow L/R   smile   brow tilt
POSES={
 'blink':           (1,1,0,0,0,0,0,0),
 'pocket':          (.34,.12,30,-4,4,-10,.85,-.35),
 'bulb':            (-.81,-.44,42,-20,-9,-18,.16,.28),
 'doze':            (.86,1,-10,18,9,10,-.18,.12),
 'pounce-left':     (-.37,-.13,-26,13,-5,2,.15,-.22),
 'pounce':          (-.56,-.44,-1,22,-9,-4,.04,.14),
 'pounce-right':    (-.29,-.18,38,12,1,-9,.22,.46),
 'clamp':           (.30,.29,3,7,10,12,.54,1.0),
 'innocent':        (.36,.29,5,-12,-8,-11,1.20,-.35),
 'milestone':       (.12,.12,0,0,-4,-5,1.55,-.16),
 'win':             (.12,.12,0,0,-12,-17,1.65,-.38),
 'tee-hee-nod':     (.13,.13,0,0,-5,-7,1,-.20),
 'tee-hee-tilt':    (.10,.13,0,0,-4,-10,1,-.27),
 'loss':            (.32,.39,-2,10,5,-4,-1.0,-1.55)}
def prepare_eye(highlight):
    # Trace the outside of the original dark top edge. The endpoints sit
    # above the whites, so that a fully shut eye has a tapered stroke.
    left=highlight[0]<230
    if left:
        xp=np.array([141,150,157,166,178,193,207,220,233,242,245,248])
        up=np.array([284,283,283,283,283,284,284,284,283,283,284,295])
        lo=np.array([285,289,309,319,329,336,339,336,329,320,313,295])
        closed=np.array([284,288,295,301,307,312,314,313,309,304,300,295])
    else:
        xp=np.array([294,302,312,325,339,352,365,377,388,396,401,404])
        up=np.array([263,256,249,239,229,220,212,207,203,202,213,238])
        lo=np.array([265,282,296,302,305,304,298,289,279,267,255,238])
        closed=np.array([264,267,269,270,268,264,258,250,242,234,228,223])
    xs=np.clip(X,xp[0],xp[-1])
    top=PchipInterpolator(xp,up)(xs);bottom=PchipInterpolator(xp,lo)(xs)
    closed=PchipInterpolator(xp,closed)(xs)
    inside=(X>=xp[0])&(X<=xp[-1])&(Y>top+7)&(Y<bottom-1.6)
    cx,cy,rx,ry,angle=(204.7,312.57,23.48,30.65,140.67) if left else (326.52,276,30.78,36.86,139.89)
    angle=np.deg2rad(angle)
    u=((X-cx)*np.cos(angle)+(Y-cy)*np.sin(angle))/rx
    v=(-(X-cx)*np.sin(angle)+(Y-cy)*np.cos(angle))/ry
    radial=np.sqrt(u*u+v*v)
    # Use one complete iris and one highlight even when looking far sideways.
    iris_a=np.clip((1-radial)*rx+.65,0,1)
    iris_light=np.clip(.55+.38*(Y-cy)/ry+.24*(X-cx)/rx,0,1)
    pigment=np.array([66,32,14])+iris_light[:,:,None]*[52,34,13]
    dark=np.sqrt(((X-(cx-7))/(rx*.70))**2+((Y-(cy-2))/(ry*.71))**2)
    pigment*= (.50+.50*smooth((dark-.90)/.12))[:,:,None]
    # The source supplies all exposed reflectance, including its catchlight.
    known=inside&(radial<1.01)&((face[:,:,1]<122)|(np.hypot(X-highlight[0],Y-highlight[1])<8.5))
    weight=cv2.GaussianBlur(cv2.erode(np.float32(known),np.ones((3,3),np.uint8)),(0,0),1.2)
    color=np.uint8(np.clip(pigment*(1-weight[:,:,None])+face*weight[:,:,None],0,255))
    # Fill the vacated socket once in the surrounding fur. No source eyeball
    # survives outside the posed aperture, even at the ends of a full blink.
    socket=np.uint8((X>=xp[0]-1)&(X<=xp[-1]+1)&(Y>=top-2)&(Y<=bottom+2))*255
    if not left: cv2.ellipse(socket,(397-116,210-140),(11,12),0,0,360,255,-1)
    socket=cv2.dilate(socket,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(17,17)))
    return xp,top,bottom,closed,iris_a,color,socket

fields=[prepare_eye((191,299)),prepare_eye((311,269))]
mask=np.maximum(fields[0][-1],fields[1][-1])
inpaint=cv2.inpaint(face,mask,7,cv2.INPAINT_TELEA)
# Remove propagation streaks in the deep interior of the cap.
depth=cv2.distanceTransform(mask,cv2.DIST_L2,5)
blur=cv2.GaussianBlur(inpaint,(0,0),7)
mix=smooth(depth/10)[:,:,None]
fur=np.uint8(inpaint*(1-mix)+blur*mix)

# Surface reflectance on either side of the photographed lip crease. A
# disappointed mouth closes over the fang. Advect its native crease shading
# along the new lip curve, leaving the philtrum attached to the original nose.
lip=np.array([(243,350),(248,354),(256,358),(265,359),(276,357),(286,349),
              (296,349),(307,347),(317,343),(326,336),(331,329),(333,321)],float)
frown=np.array([(242,361),(249,357),(258,354),(266,352),(276,349),(286,346),
                (295,345),(303,344),(314,346),(322,349),(328,353),(333,358)],float)
curve_index=np.r_[0,np.cumsum(np.linalg.norm(np.diff(lip,axis=0),axis=1))]
samples=np.linspace(0,curve_index[-1],270)
rest_curve=CubicSpline(curve_index,lip)(samples)
mouth_mask=np.zeros(face.shape[:2],np.uint8)
cv2.polylines(mouth_mask,[np.int32(rest_curve-[116,140])],False,255,14,cv2.LINE_AA)
cv2.fillPoly(mouth_mask,[np.int32([[309,343],[331,328],[334,348],[324,358],[314,353]])-[116,140]],255)
clean_lip=cv2.inpaint(face,mouth_mask,6,cv2.INPAINT_TELEA)
def sad_muzzle(canvas,amount):
    line=CubicSpline(curve_index,lip+(frown-lip)*amount)(samples)
    region=(X>=230)&(X<=350)&(Y>=309)&(Y<=374)
    pixels=np.column_stack((X[region],Y[region]));dist,idx=cKDTree(line).query(pixels)
    def normals(curve):
        tangent=np.gradient(curve,axis=0)
        tangent/=np.maximum(.001,np.linalg.norm(tangent,axis=1))[:,None]
        return np.column_stack((-tangent[:,1],tangent[:,0]))
    normal=normals(line)[idx]
    signed=((pixels-line[idx])*normal).sum(1)
    # Carry the warm, sculpted cavity and lower-lip highlight. Taper along
    # the arc endpoints, so shortening the original curl never leaves a dot.
    # Measure the perpendicular shading profile of the clean native crease.
    # Align its darkest point before taking the median, so there is no seam
    # at the fang or dark fleck at a curve endpoint.
    canonical=rest_curve[20:153]
    n=normals(rest_curve)[20:153]
    offsets=np.linspace(-8,8,65)
    coords=canonical[:,None,:]+n[:,None,:]*offsets[None,:,None]
    def gather(image):
        return cv2.remap(image,np.float32(coords[:,:,0]-116),np.float32(coords[:,:,1]-140),cv2.INTER_LINEAR).astype(float)
    native=gather(face);flat=gather(clean_lip)
    ratio=np.clip(native/np.maximum(flat,1),.05,1.03)
    center=ratio.mean(2).argmin(1)
    aligned=np.stack([ratio[j,np.clip(np.arange(65)+c-32,0,64)] for j,c in enumerate(center)])
    profile=np.median(aligned,axis=0)
    width=.75+.25*np.sin(np.pi*idx/(len(line)-1))
    trough=np.stack([np.interp(signed/width,offsets,channel,left=1,right=1) for channel in profile.T],axis=1)
    cover=np.exp(-(dist/6.5)**4)*smooth((idx+1)/15)*smooth((len(line)-idx)/16)
    ground=clean_lip[region].astype(float)
    surface=ground*(1+(trough-1)*cover[:,None])
    # Feather the transition into the existing jaw surface.
    keep=np.maximum(mouth_mask[region]/255,cover)
    canvas[region]=canvas[region]*(1-keep[:,None])+surface*keep[:,None]
    return canvas

brow_path=CubicSpline(np.arange(7),np.array([(286,220),(297,213),(310,195),(327,180),(344,170),(357,169),(370,174)]))(np.linspace(0,6,150))
brow_dist=cKDTree(brow_path).query(np.column_stack((X.ravel(),Y.ravel())))[0].reshape(X.shape)
brow_matte=smooth((22-brow_dist)/11)
brow_clean=cv2.inpaint(fur,np.uint8(brow_dist<17)*255,6,cv2.INPAINT_TELEA)
brow_clean=np.uint8(brow_clean*(1-brow_matte[:,:,None])+cv2.GaussianBlur(brow_clean,(0,0),3)*brow_matte[:,:,None])
def expression(take,amount):
    if amount<=0:return face.copy()
    left,right,gx,gy,bl,br,smile,tilt=POSES[take]
    gaze=smooth(min(1,amount*1.52));act=smooth(amount)
    brow=smooth(min(1,amount*1.10));mouth=smooth((amount-.12)/.88)
    sx=X.copy();sy=Y.copy()
    for i,(bx,by,rx,ry) in enumerate([(192,250,60,21),(330,190,57,32)]):
        center=by-(X-bx)*(.79 if i else -.10)
        weight=np.exp(-1.3*((X-bx)/rx)**2-1.1*((Y-center)/ry)**2)
        displacement=(bl if i==0 else br)+(X-bx)*tilt*(.22 if i==0 else -.28)
        if take!='loss' or i==0: sy-=np.float32(weight*displacement*brow)
    # Register the photographed muzzle as a continuous surface. Pins on
    # the nose, cheeks and chin isolate the lip and fang from the whiskers.
    pin=np.array([(x,y) for x in (210,240,270,300,330,365) for y in (286,385)]+
                 [(x,y) for x in (210,365) for y in (315,341,362)]+
                 [(256,321),(265,309),(278,306),(291,307),(298,315),(290,329),(278,331)],float)
    lips=np.array([(243,349),(251,356),(263,360),(276,357),(286,349),(297,349),(310,346),
                   (322,340),(329,332),(333,321),(324,350)],float)
    if take=='tee-hee-nod':
        # A broad chuckle: lift both corners and let the middle of the lip drop.
        motion=[(-6,-9),(-5,0),(-2,6),(0,6),(0,2),(1,5),(4,5),(6,0),(7,-5),(6,-9),(4,4)]
    elif take=='tee-hee-tilt':
        # Catch a laugh in the fang-side cheek, keeping the opposite corner soft.
        motion=[(1,1),(1,1),(0,1),(0,0),(0,0),(1,0),(1,-1),(3,-3),(5,-7),(6,-13),(4,-4)]
    else:
        motion=[(-3,-8),(-2,-4),(-1,1),(0,2),(0,1),(1,2),(2,2),(3,0),(3,-2),(3,-4),(2,2)]
    aim=lips+np.array(motion)
    target=lips+(aim-lips)*(0 if smile<0 else abs(smile)*mouth)
    controls=np.vstack((pin,target))
    offsets=np.vstack((np.zeros_like(pin),lips-target))
    region=(X>=210)&(X<=365)&(Y>=286)&(Y<=384)
    deform=RBFInterpolator(controls/50,offsets,kernel='thin_plate_spline',smoothing=.004)
    delta=deform(np.column_stack((X[region],Y[region]))/50)
    weight=smooth((X[region]-210)/17)*smooth((365-X[region])/18)*smooth((Y[region]-286)/15)*smooth((384-Y[region])/15)
    sx[region]+=np.float32(delta[:,0]*weight);sy[region]+=np.float32(delta[:,1]*weight)
    painted_gaze=take in ('milestone','win','tee-hee-nod','tee-hee-tilt')
    if painted_gaze:
        # Keep the painted gaze and upper rims registered. Only the lowest
        # part of each eye rises with the cheek beneath it.
        for closure,(xp,top,bottom,*_) in zip((left,right),fields):
            position=np.clip((X-xp[0])/(xp[-1]-xp[0]),0,1)
            arc=4*position*(1-position)
            eye_height=bottom-top
            lower_lid=smooth((Y-top-.58*eye_height)/10)
            lift=closure*act*eye_height*arc*np.exp(-((Y-bottom)/14)**2)*lower_lid
            socket=smooth((X-xp[0]+5)/5)*smooth((xp[-1]+5-X)/5)
            socket*=smooth((Y-top+13)/11)*smooth((bottom+17-Y)/11)
            sx+=np.float32((X-sx)*socket)
            sy+=np.float32((Y-sy)*socket+lift)
        final=sample(face,sx,sy).astype(float)
    else:
        final=sample(brow_clean if take=='loss' else fur,sx,sy).astype(float)
    if take=='loss':
        # The original eyebrow and its relief rotate on a stationary coat.
        # Stripes, ear edges and the nose never follow the brow.
        rot=.67*brow;dx=X-329;dy=Y-191+3*brow
        ix=329+np.cos(rot)*dx+np.sin(rot)*dy
        iy=191-np.sin(rot)*dx+np.cos(rot)*dy
        coverage=smooth((brow_clean[:,:,0].astype(float)-fur[:,:,0]-3)/56)*brow_matte
        alpha=sample(np.float32(coverage),ix,iy)[:,:,None]
        pigment=sample(fur,ix,iy).astype(float)
        final=final*(1-alpha)+pigment*alpha
    moving_eyes=() if painted_gaze else fields
    for i,(xp,top,bottom,closed,iris_a,color,socket) in enumerate(moving_eyes):
        dx=(X-xp[0])/(xp[-1]-xp[0])
        arc=np.maximum(0,np.sin(np.pi*np.clip(dx,0,1)))**.75
        close=(left if i==0 else right)*act
        if close>=0:
            nt=top+(closed-top)*close;nb=bottom+(closed-bottom)*close
        else:
            nt=top+close*(36 if i==0 else 31)*arc
            nb=bottom-close*4*arc
        if take=='loss':
            nt+=(12-25*dx if i==0 else -12+32*dx)*arc*act
        # The lash meets a closed curve at its original tapered corners. When
        # the upper rim lifts, a new auburn lid replaces the old upper contour.
        side=smooth((X-xp[0]+1)/3)*smooth((xp[-1]+1-X)/3)
        upper_width=(1.1+4.4*arc)*(1-.24*max(0,close))
        opened=np.maximum(nb-nt,0)
        # Gently rounded coral lid over the formerly exposed white.
        lidzone=(Y<nt+3)&(socket>0)
        lid_weight=smooth((Y-(top-8))/11)*side*lidzone
        cap=sample(fur,X,top-9-3*arc).astype(float)
        cap*= (1+.045*np.exp(-((Y-nt+9)/12)**2)-.075*np.exp(-((Y-nt)/4)**2))[:,:,None]
        final=final*(1-lid_weight[:,:,None])+cap*lid_weight[:,:,None]
        # Sclera and iris share a continuous corneal shadow at the upper rim.
        light=.84+.16*np.exp(-((dx-.53)/.58)**2)
        shadow=.10*np.exp(-np.maximum(0,Y-nt)/9)+.06*np.exp(-np.maximum(0,nb-Y)/6)
        white=np.array([250,229,210])[None,None,:]*(light-shadow)[:,:,None]
        # Rounded corneal falloff and a warm, occluded edge at the corners.
        socket_depth=cv2.distanceTransform(np.uint8((Y>nt)&(Y<nb)&(side>.4)),cv2.DIST_L2,5)
        white*=1-.15*np.exp(-socket_depth[:,:,None]/2.8)
        a=sample(np.float32(iris_a),X-gx*gaze,Y-gy*gaze)
        ir=sample(color,X-gx*gaze,Y-gy*gaze)
        eye=white*(1-a[:,:,None])+ir*a[:,:,None]
        aperture=np.clip(Y-nt+.35,0,1)*np.clip(nb-Y+.45,0,1)*side
        final=final*(1-aperture[:,:,None])+eye*aperture[:,:,None]
        # A soft lower rim terminates at the corner; the upper lash remains
        # the only dark line on the closed lid.
        lower=np.exp(-((Y-nb)/1.10)**2)*.34*side*arc*smooth(opened/8)
        final*=1-lower[:,:,None]
        lash=np.clip(upper_width*.5+.7-np.abs(Y-nt-upper_width*.44),0,1)*side
        ridge=np.exp(-((Y-nt-upper_width*.18)/1.45)**2)
        pigment=np.stack([45+20*arc+14*ridge,24+8*arc+8*ridge,15+4*ridge],axis=2)
        final=final*(1-lash[:,:,None])+pigment*lash[:,:,None]
    whiskers=np.zeros(face.shape[:2],np.uint8)
    for line in [[(95,313),(114,313),(132,315),(151,320),(168,326)],
                 [(115,349),(135,342),(155,340),(178,341),(195,345)],
                 [(398,282),(417,268),(443,255),(479,244)],
                 [(376,312),(402,299),(436,289),(472,286)]]:
        cv2.polylines(whiskers,[np.int32(line)-[116,140]],False,255,8,cv2.LINE_AA)
    preserve=cv2.GaussianBlur(whiskers,(0,0),.8)[:,:,None]/255
    final=final*(1-preserve)+face*preserve
    if take=='loss':
        sad=sad_muzzle(final.copy(),mouth)
        transition=smooth(mouth/.23)
        final=final*(1-transition)+sad*transition
    # The pink nose, including its soft specular highlight, is stationary.
    nose=smooth((1-((X-280)/26)**2-((Y-317)/16)**2)*7)[:,:,None]
    final=final*(1-nose)+face*nose
    # Preserve the resting photographic texture at the very first exposure.
    # The handoff completes before the gaze has moved two master pixels.
    initial=smooth(amount/.09)
    border=smooth((X-116)/8)*smooth((419-X)/8)*smooth((Y-140)/10)*smooth((383-Y)/9)
    influence=border[:,:,None]*initial
    return np.uint8(np.rint(np.clip(face*(1-influence)+final*influence,0,255)))

def head_mask():
    # Keep both ear silhouettes, the soft jawline, cheek and whisker ends.
    # A high-resolution outline separates the cheek from the far shoulder.
    cheek=np.array([(469,264),(468,277),(463,294),(454,310),(439,326),(422,341),(406,355),
                    (386,368),(354,383),(321,394),(285,400),(252,401),(219,397),(192,389),
                    (168,379),(149,368),(133,355),(120,339),(110,325),(102,304)])
    contour=CubicSpline(np.arange(len(cheek)),cheek)(np.linspace(0,len(cheek)-1,220))
    coords=np.vstack(([(40,-5),(449,-5),(449,190),(469,242)],contour,[(95,264),(52,197)]))
    m=np.zeros((554*3,680*3),np.uint8);cv2.fillPoly(m,[np.int32(coords*3)],255,cv2.LINE_AA)
    for line in [[(96,312),(113,312),(140,317),(165,325)],[(116,349),(141,342),(165,341),(189,344)],
                 [(399,282),(419,268),(443,256),(476,245)],[(377,311),(404,298),(432,290),(470,286)]]:
        points=CubicSpline(np.arange(4),np.array(line))(np.linspace(0,3,80))
        cv2.polylines(m,[np.int32(points*3)],False,255,9,cv2.LINE_AA)
    return np.minimum(source[:,:,3],cv2.resize(m,(680,554),interpolation=cv2.INTER_AREA))

def bake():
    rows=5
    for take in POSES:
        result=take in ('win','loss','tee-hee-nod','tee-hee-tilt')
        atlas=Image.new('RGBA',(5*(256 if result else W),rows*(256 if result else H)))
        for i in range(N):
            painted=expression(take,i/(N-1))
            if result:
                art=source.copy();art[140:384,116:420,:3]=painted;art[:,:,3]=head_mask()
                tile=Image.fromarray(art).crop((45,-14,493,434)).resize((256,256),Image.Resampling.LANCZOS)
                if i==0:
                    neutral=np.asarray(tile).copy()
                else:
                    # Keep the actual head outline on one fixed texture frame.
                    # Changing atlas UVs can otherwise round nib edges by one
                    # channel level on a scaled result card.
                    pixels=np.asarray(tile).copy()
                    change=np.max(abs(pixels[:,:,:3].astype(int)-neutral[:,:,:3]),axis=2)
                    pixels[:,:,3]=np.uint8((change>1)&(neutral[:,:,3]>200))*255
                    tile=Image.fromarray(pixels)
            else:
                # The overlaid rectangle is transparent everywhere the source
                # is unchanged. No stage, tail, body or ornament travels with it.
                base=Image.fromarray(face).resize((W,H),Image.Resampling.LANCZOS)
                tile=Image.fromarray(painted).resize((W,H),Image.Resampling.LANCZOS).convert('RGBA')
                diff=np.max(abs(np.asarray(tile)[:,:,:3].astype(int)-np.asarray(base)),axis=2)
                tile.putalpha(Image.fromarray(np.uint8(diff>0)*255))
            atlas.paste(tile,((i%5)*tile.width,(i//5)*tile.height))
        dest=ASSETS/'caught-lights/results'/f'{take}.webp' if result else OUT/f'{take}.webp'
        atlas.save(dest,lossless=True,method=4)

if __name__=='__main__':bake()
