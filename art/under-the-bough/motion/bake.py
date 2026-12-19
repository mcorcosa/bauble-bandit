"""Bake registered painted relief patches from the two approved Under the Bough plates."""
from pathlib import Path
import json
import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "public/assets/bauble-bandit/under-bough"
# Eye samples run from the outer corner to the inner on the left eye, and vice versa
# on the right. Every triple is native plate x, top lash and lower lid.
TRACES = {
    "landscape": [
        [(207,291,291),(217,292,304),(232,293,319),(253,293,329),(278,294,334),(298,294,331),(312,293,326),(318,292,311),(319,293,293)],
        [(370,273,273),(377,257,287),(390,239,299),(404,224,301),(421,211,293),(431,205,279),(437,209,261),(439,232,232)]],
    "portrait": [
        [(116,194,194),(125,194,205),(137,194,214),(153,194,220),(169,194,221),(181,193,217),(189,192,211),(191,192,192)],
        [(225,177,177),(229,166,187),(238,151,195),(250,139,196),(261,131,186),(268,135,174),(270,152,152)]],
}
# x/y/width/height in the plate. Only the changing pixels of each tile are stored.
BOXES = {
 "landscape": dict(face=(188,158,266,205), breath=(239,367,110,94),ear=(329,20,126,150),tail=(528,82,125,132),pine=(163,475,109,108),light=(7,5,170,92),bauble=(423,422,169,174)),
 "portrait": dict(face=(96,95,190,154),breath=(143,248,81,62),ear=(175,5,85,101),tail=(323,46,87,100),pine=(126,325,73,71),light=(1,1,86,59),bauble=(280,280,121,127)),
}

def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)

def generate(name):
    src=np.array(Image.open(OUT/(name+".webp")).convert("RGB"))
    big=name=="landscape"
    scale=1 if big else .69
    tiles=[]
    metadata={}
    for take in ["blink","watch","proud","sorry","innocent","breath","ear","tail","pine","bauble","light"]:
        facial=take in ["blink","watch","proud","sorry","innocent"]
        x,y,w,h=BOXES[name]["face" if facial else take]
        Y,X=np.mgrid[y:y+h,x:x+w].astype(np.float32)
        neutral=src[y:y+h,x:x+w]
        def sample(sx,sy):
            return cv2.remap(src,np.float32(sx),np.float32(sy),cv2.INTER_LINEAR)
        def bell(cx,cy,rx,ry):
            return np.maximum(0,1-((X-cx)/rx)**2-((Y-cy)/ry)**2)**2
        sockets=[]
        if facial:
            for trace in TRACES[name]:
                xx,tt,bb=np.array(trace).T
                xc=np.clip(X,xx[0],xx[-1])
                top=PchipInterpolator(xx,tt)(xc)
                bottom=PchipInterpolator(xx,bb)(xc)
                inside=(X>=xx[0])&(X<=xx[-1])&(Y>=top)&(Y<=bottom)
                radius=int(9*scale)
                mask=cv2.dilate(np.uint8(inside)*255,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*radius+1,2*radius+1)))
                cover=cv2.GaussianBlur(mask.astype(float)/255,(0,0),1.2*scale)
                fill=cv2.inpaint(neutral,mask,5,cv2.INPAINT_TELEA).astype(float)
                fill=cv2.GaussianBlur(fill,(0,0),2*scale)
                # Reuse the grain of the forehead over the reconstructed socket.
                detail=sample(X,Y-40*scale).astype(float)
                fill+=(detail-cv2.GaussianBlur(detail,(0,0),1.3*scale))*.37
                sockets.append((xx,top,bottom,cover,fill))
        foreground=None
        if take in ("ear","tail","breath","pine"):
            rgb=neutral.astype(float)
            if take=="pine":
                # The olive/gold needles carry red and green above the blue ground.
                selected=(rgb[:,:,0]-rgb[:,:,2]>11)&(rgb[:,:,1]-rgb[:,:,2]>15)
            else:
                selected=(rgb[:,:,0]>rgb[:,:,1]*1.12)&(rgb[:,:,0]>24)
            foreground=cv2.morphologyEx(np.uint8(selected)*255,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
            ground=cv2.inpaint(neutral,foreground,4,cv2.INPAINT_TELEA)
        n=12 if facial else 9
        metadata[take]=dict(x=x,y=y,w=w,h=h,n=n,tiles=[])
        exposures=[]
        for j in range(1,n+1):
            t=j/n
            dx=np.zeros_like(X);dy=np.zeros_like(Y)
            if facial:
                for i,trace in enumerate(TRACES[name]):
                    xx,tt,bb=np.array(trace).T
                    xc=np.clip(X,xx[0],xx[-1])
                    top=PchipInterpolator(xx,tt)(xc);bottom=PchipInterpolator(xx,bb)(xc)

                    lateral=smooth((X-xx[0]+2)/5)*smooth((xx[-1]+2-X)/5)
                    # Warp only interior pigment when following a board move.


                    if take!="blink":
                        interior=smooth((Y-top-2)/6)*smooth((bottom-Y)/6)*lateral
                        dx-=interior*(8 if take=="watch" else -9 if take=="innocent" else -4)*scale*t
                        dy-=interior*(4 if take in ("watch","sorry") else -2)*scale*t
                if take in ("proud","sorry","innocent"):
                    direction=-1 if take=="sorry" else 1
                    mx,my=(397,331) if big else (242,225)
                    dy+=direction*6*scale*t*bell(mx,my,17*scale,16*scale)
                    bx,by=(365,206) if big else (218,134)
                    dy+=(5 if take=="sorry" else 3)*scale*t*bell(bx,by,24*scale,28*scale)
            elif take=="light":
                # Lift the warm painted facets of the needles under a passing light.
                # Shadowed paper stays the original color.
                warmth=np.clip((neutral[:,:,0].astype(float)-neutral[:,:,2]-8)/60,0,1)
                glow=bell(x+w*.48,y+h*.45,w*.52,h*.63)*warmth*t
                frame=np.uint8(np.clip(neutral+glow[:,:,None]*[31,20,6],0,255))
            elif take=="bauble":
                # Rotate the ornament about its clasp. The fixed evergreen ground
                # outside its silhouette is never resampled.
                cx,cy=(478,419) if big else (312,278)
                angle=.078*t
                sx=cx+np.cos(angle)*(X-cx)+np.sin(angle)*(Y-cy)
                sy=cy-np.sin(angle)*(X-cx)+np.cos(angle)*(Y-cy)
                # Warm glass and brass against the green paper define the matte.
                roi=src[y:y+h,x:x+w].astype(float)
                m=np.uint8((roi[:,:,0]>roi[:,:,1]*1.17)&(roi[:,:,0]>26))*255
                count,lab,stats,_=cv2.connectedComponentsWithStats(m)
                mask=np.uint8(lab==1+np.argmax(stats[1:,cv2.CC_STAT_AREA]))*255
                contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
                cv2.drawContours(mask,contours,-1,255,-1)
                mask=cv2.dilate(mask,np.ones((3,3),np.uint8))
                clean=cv2.inpaint(neutral,mask,4,cv2.INPAINT_TELEA)
                a=cv2.remap(mask,np.float32(sx-x),np.float32(sy-y),cv2.INTER_LINEAR)/255.
                frame=np.uint8(sample(sx,sy)*a[:,:,None]+clean*(1-a[:,:,None]))
            else:
                gain=bell(x+w*.5,y+h*.49,w*.49,h*.49)
                vx,vy={"breath":(-1.6,4.0),"ear":(-6,2),"tail":(4.5,-4),"pine":(-1,4.2)}[take]
                dx+=gain*vx*t*scale;dy+=gain*vy*t*scale
            if take not in ("bauble","light"): frame=sample(X+dx,Y+dy)
            if foreground is not None:
                coverage=cv2.remap(foreground,np.float32(X-x+dx),np.float32(Y-y+dy),cv2.INTER_LINEAR)/255.
                combined=frame*coverage[:,:,None]+ground*(1-coverage[:,:,None])
                frame=np.where(((np.abs(dx)+np.abs(dy))>.025)[:,:,None],np.uint8(combined),neutral)
            if facial and take not in ("watch","innocent"):
                frame=frame.astype(float)
                for xx,top,bottom,cover,fill in sockets:
                    fraction=t*{"blink":1,"proud":.24,"sorry":.46}[take]
                    high=top+(bottom-top)*.59*fraction
                    low=bottom-(bottom-top)*.41*fraction
                    up=smooth((high-Y+scale)/(2*scale))
                    down=smooth((Y-low+scale)/(2*scale))
                    strength=smooth(fraction/.16)
                    mix=(np.maximum(up,down)*cover*strength)[:,:,None]
                    if fraction==1: mix=(cover*strength)[:,:,None]
                    arc=np.maximum(0,np.sin(np.pi*np.clip((X-xx[0])/(xx[-1]-xx[0]),0,1)))
                    relief=1+.075*arc*np.exp(-((Y-high+8*scale)/(6*scale))**2)
                    frame=frame*(1-mix)+fill*relief[:,:,None]*mix
                    lash=np.exp(-((Y-high)/((.45+1.5*arc)*scale))**2)*arc**.5*strength
                    frame*=1-.82*lash[:,:,None]
                frame=np.uint8(np.clip(frame,0,255))
            changed=np.any(frame!=neutral,axis=2)
            tile=Image.fromarray(np.dstack((frame,changed.astype(np.uint8)*255)))
            exposures.append(tile)
        boxes=[im.getchannel("A").getbbox() for im in exposures]
        x0=min(b[0] for b in boxes if b); y0=min(b[1] for b in boxes if b)
        x1=max(b[2] for b in boxes if b); y1=max(b[3] for b in boxes if b)
        metadata[take].update(x=x+x0,y=y+y0,w=x1-x0,h=y1-y0)
        tiles.extend((im.crop((x0,y0,x1,y1)),metadata[take]["tiles"]) for im in exposures)
    width=2048; xx=yy=row=0
    packed=[]
    for tile,positions in tiles:
        w,h=tile.size
        if xx+w+2>width:xx=0;yy+=row;row=0
        packed.append((tile,xx+1,yy+1));positions.append([xx+1,yy+1])
        xx+=w+2;row=max(row,h+2)
    sheet=Image.new("RGBA",(width,yy+row))
    for tile,px,py in packed:sheet.paste(tile,(px,py))
    sheet.save(OUT/(name+"-motion.webp"),lossless=True,method=4)
    return metadata

if __name__=="__main__":
    data={name:generate(name) for name in TRACES}
    target=ROOT/"src/presentation/underBoughMotionArt.ts"
    target.write_text("// Generated by art/under-the-bough/motion/bake.py\nexport const BOUGH_MOTION_ART = "+json.dumps(data,separators=(',',':'))+" as const;\n")
