"""Refit the existing Caught in the Lights cord to the canonical crouching cat."""
import cv2
import numpy as np
from PIL import Image
from build_expressions import ASSETS, CAT, ORIGIN, OUT, smooth

def bake_stage():
    header=Image.open(ASSETS/'caught-lights/viewport/header.webp').convert('RGBA')
    height,width=header.height,header.width
    raw=np.array(header);y,x=np.mgrid[:height,:width].astype(np.float32)
    rgb=raw[:,:,:3].astype(float);r,g,b=rgb.transpose(2,0,1)
    def polygon(points):
        m=np.zeros((height,width),np.uint8)
        cv2.fillPoly(m,[np.int32(points)],255,cv2.LINE_AA)
        return m/255
    # The donor is the registered final stage. Trace the twisted cable, sockets,
    # glass and painted rays; exclude all original tail fur from the transfer.
    upper=polygon([(698,140),(712,134),(716,150),(729,163),(748,175),(769,182),(790,194),
                   (798,201),(794,221),(790,233),(780,246),(779,232),(783,217),(779,205),
                   (757,196),(731,186),(710,173),(700,159)])
    lower=polygon([(712,247),(717,241),(726,240),(745,247),(758,258),(772,275),(774,288),
                   (770,298),(755,305),(748,304),(752,295),(760,284),(752,270),(738,259),(722,252),(719,262)])
    dark=np.clip((.65*g+59-r)/19,0,1)
    wire=np.maximum(upper,lower)*dark
    socket1=polygon([(700,132),(714,132),(716,137),(714,150),(704,154),(699,150)])
    socket2=polygon([(735,183),(747,185),(749,190),(744,202),(733,201),(731,198)])
    glass1=polygon([(699,137),(699,126),(702,115),(706,109),(710,108),(714,115),(718,128),(716,137),(711,141),(703,141)])
    glass2=polygon([(733,198),(743,198),(747,202),(746,211),(739,222),(732,228),(728,228),(726,224),(727,214),(730,203)])
    rays=polygon([(665,103),(679,101),(675,80),(687,75),(698,94),(697,78),(712,76),(713,102),(696,110),(689,120),(669,116)])
    rays*=np.clip((r-g-19)/43,0,1)*np.clip((g-b-42)/69,0,1)
    mask=np.maximum.reduce([wire,glass1,glass2,socket1,socket2,rays])
    # Work in premultiplied color when resampling the edge against new fur.
    prem=np.dstack((rgb*mask[:,:,None],255*mask))
    yy,xx=np.mgrid[:CAT.height,:CAT.width].astype(np.float32)
    stage_x=ORIGIN[0]+xx*.5;stage_y=ORIGIN[1]+yy*.5
    donor_y=(stage_y-38)/.85
    bottom=smooth((donor_y-209)/46)
    factor=.99*(1-bottom)+.74*bottom
    offset=(-2.5)*(1-bottom)+(728-.74*716)*bottom
    donor_x=(stage_x-offset)/factor
    layer=cv2.remap(np.float32(prem),donor_x,donor_y,cv2.INTER_LINEAR)
    alpha=layer[:,:,3]/255
    # The two strands disappear behind the curl. Bulbs and rays rise above it.
    solid=np.asarray(CAT)[:,:,3]/255
    alpha*=np.where(donor_y>231,solid,1)
    clr=np.clip(layer[:,:,:3]/np.maximum(.001,layer[:,:,3:4]/255),0,255)
    companion=CAT.copy();companion.alpha_composite(Image.fromarray(np.uint8(np.dstack((clr,255*alpha)))))
    companion.save(OUT/'companion.webp',lossless=True,method=5)

    # Reuse the registered clean paper/tree underpainting. Remove the remaining
    # stage-floor contact shadow by extending adjacent unshadowed paper locally.
    clean=header.copy()
    clean.alpha_composite(Image.open(ASSETS/'caught-lights/gesture-backing.webp').convert('RGBA'),(416,66))
    c=np.array(clean);r,g,b=c[:,:,:3].astype(float).transpose(2,0,1)
    paper=(r>234)&(g>204)&(b>163)&(r-g<41)&(g-b<52)
    known=np.float32(paper & ((y<332)|(y>392)|(x<402)|(x>824)))
    weight=cv2.GaussianBlur(known,(0,0),24)
    fill=cv2.GaussianBlur(c[:,:,:3].astype(float)*known[:,:,None],(0,0),24)/np.maximum(.0001,weight[:,:,None])
    zone=smooth((y-322)/24)*smooth((403-y)/14)*smooth((x-398)/37)*smooth((850-x)/45)
    c[:,:,:3]=np.uint8(c[:,:,:3]*(1-zone[:,:,None])+fill*zone[:,:,None])
    stage=Image.fromarray(c);stage.alpha_composite(companion.resize((340,277),Image.Resampling.LANCZOS),ORIGIN)
    stage.save(OUT/'header.webp',lossless=True,method=5)
if __name__=='__main__':bake_stage()
