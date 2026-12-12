"""Registered soft mattes and occluded surfaces for the Caught in the Lights puppet."""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from fontTools.svgLib.path import parse_path
from build_wardrobe_accessories import Outline


def bake_parts(assets, base, trimap, eye_alpha, save):
    h,w=base.shape[:2]
    yy,xx=np.mgrid[:h,:w].astype(np.float32)

    def path(d):
        pen=Outline()
        parse_path(d,pen)
        m=np.zeros((h*4,w*4),np.uint8)
        for contour in pen.contours:
            cv2.fillPoly(m,[np.rint(np.asarray(contour)*4).astype(np.int32)],255,cv2.LINE_AA)
        return cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA).astype(float)/255

    # Register the previously painted empty stage. It supplies actual tree
    # branches behind the curl; the live header supplies all visible scenery.
    plate=cv2.cvtColor(cv2.imread(str(Path(__file__).with_name("gesture-keys")/"clean.png")),cv2.COLOR_BGR2RGB)
    registration=np.float32([[3.2657,.0054,-1.33],[-.0054,3.2657,-.08]])
    paper=cv2.warpAffine(plate,registration,(w,h),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,
                         borderMode=cv2.BORDER_REPLICATE).astype(float)
    src=base.astype(float)
    # The illuminated paper is stationary, including the soft shadow cast by
    # the seated cat. Reconstruct the contact light only beneath opaque pixels.
    # Extend the live paper light into the occlusion. Small neighborhoods
    # preserve the actual boundary color; larger ones fill the deep interior.
    r,g,b=src.transpose(2,0,1)
    swatch=np.float32((r>228)&(g>195)&(b>152)&(r-g<42)&(g-b<55)&(trimap%2==0))
    swatch=cv2.erode(swatch,np.ones((7,7),np.uint8))
    def local_paper(sigma):
        weight=cv2.GaussianBlur(swatch,(0,0),sigma)
        color=cv2.GaussianBlur(src*swatch[:,:,None],(0,0),sigma)/np.maximum(.00001,weight[:,:,None])
        return weight,color
    _,cream=local_paper(62)
    for radius in (36,18,8,3):
        weight,near=local_paper(radius)
        mix=np.clip((weight-.06)/.22,0,1)[:,:,None]
        cream=cream*(1-mix)+near*mix
    # Transfer only the painted tree behind the moving curl. Recover the
    # natural boundary against cream, without dragging the empty plate along.
    tree_coverage=np.clip((220-paper[:,:,1])/48,0,1)*np.clip((xx-331)/10,0,1)*np.clip((288-yy)/10,0,1)
    paper=cream*(1-tree_coverage[:,:,None])+paper*tree_coverage[:,:,None]
    shade=np.exp(-((yy-337)/5.5)**2-((xx-132)/79)**2)*.15
    shade+=np.exp(-((yy-332)/8.5)**2-((xx-254)/79)**2)*.17
    paper*=1-shade[:,:,None]
    coarse=np.uint8(trimap%2)
    # Dark/warm fur separates cleanly from cream paper. Retain the actual cord
    # around the tail; dark evergreen outside the traced tail remains on stage.
    r,g,b=src.transpose(2,0,1)
    neighborhood=cv2.dilate(coarse,np.ones((9,9),np.uint8))>0
    edge=cv2.morphologyEx(coarse,cv2.MORPH_GRADIENT,np.ones((7,7),np.uint8))>0
    tail=(xx>289)&(yy<266)
    tree=(g>r*.97)&(b<g*.85)&(xx>359)&(yy>84)
    coarse[edge & tree]=0
    paper_edge=(r-g<44)&(g-b<47)&(g>155)
    coarse[edge & paper_edge & (yy<211) & ~tail]=0
    # Fine detached painted rays, excluding the cream space between them.
    rays=(xx>271)&(xx<324)&(yy<84)
    coarse[rays]=((r-g>27)&(g-b>50)&neighborhood)[rays]
    # The original transmitted glow is diffuse. Keep it on the plate and
    # extract only the solid glass lamp itself.
    glass=path("M 308 104 C 305 96 308 82 314 75 C 317 71 320 73 323 79 Q 329 92 325 104 Q 320 109 308 104 Z")
    coarse[(yy<96)&(yy>67)&(xx>304)&(xx<334)]=(glass>.46)[(yy<96)&(yy>67)&(xx>304)&(xx<334)]
    # Subpixel color matting. The nearest interior color estimates reflectance;
    # recover foreground color at the boundary instead of carrying paper pixels.
    core=cv2.erode(coarse,np.ones((5,5),np.uint8))
    _,labels=cv2.distanceTransformWithLabels(1-core,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    lut=np.zeros((labels.max()+1,3));lut[labels[core>0]]=src[core>0]
    fg=lut[labels]
    outside=cv2.dilate(coarse,np.ones((7,7),np.uint8))
    # Use the surrounding live pixels for lighting and near-edge background.
    bg=cv2.inpaint(base,np.uint8(outside*255),5,cv2.INPAINT_TELEA).astype(float)
    distance=cv2.distanceTransform(outside,cv2.DIST_L2,5)
    blend=np.clip((distance-3)/12,0,1)[:,:,None]
    bg=bg*(1-blend)+paper*blend
    diff=fg-bg
    a=np.clip(((src-bg)*diff).sum(2)/np.maximum(25,(diff*diff).sum(2)),0,1)*outside
    a[core>0]=1
    a[tree & edge]=0
    # The whiskers extend beyond the cheek over paper. Recover their light and
    # shadow against local paper without including the space between the lines.
    whiskers=path("M 249 182 Q 271 165 294 155 L 300 180 L 292 198 L 249 201 Z")
    def whisker_stroke(d):
        pen=Outline();parse_path(d,pen)
        m=np.zeros((h*4,w*4),np.uint8)
        cv2.polylines(m,[np.int32(np.asarray(pen.contours[0])*4)],False,255,18,cv2.LINE_AA)
        return cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA).astype(float)/255
    strands=np.maximum.reduce([
        whisker_stroke("M 244 190 Q 268 170 285.5 160"),
        whisker_stroke("M 246 196 Q 277 180 295.5 176"),
        whisker_stroke("M 248 193 Q 265 186.5 290.5 192.4")])
    region=(xx>=257)&(xx<=301)&(yy>=155)&(yy<=198)
    paper_samples=region&(xx>=278)&(strands==0)&(r-g<44)&(g>170)
    coords=np.stack([np.ones_like(xx),(xx-282)/20,(yy-177)/20],axis=2)
    paper_fit=coords@np.linalg.lstsq(coords[paper_samples],src[paper_samples],rcond=None)[0]
    contrast=(src-paper_fit).mean(2)
    strand_alpha=np.clip((np.abs(contrast)-1.5)/21,0,1)*strands
    for row in range(155,199):
        fur=np.where((xx[row]>=251)&(xx[row]<279)&(r[row]-g[row]>65))[0]
        boundary=fur[-1] if len(fur) else 255
        outer=region[row]&(xx[row]>boundary-1)
        fur_a=np.clip((r[row]-g[row]-(paper_fit[row,:,0]-paper_fit[row,:,1]))/72,0,1)
        fur_a[xx[row]>boundary+1]=0
        a[row,outer]=np.maximum(fur_a,strand_alpha[row])[outer]
        bg[row,outer]=paper_fit[row,outer]
    a[a<.025]=0
    rgb=np.clip((src-bg*(1-a[:,:,None]))/np.maximum(a[:,:,None],.035),0,255)

    # A layer only replaces the original plate where foreground was removed.
    # The surrounding paper, lettering, floor and all visible branches remain
    # their original pixels. Feather inside the independently registered plate.
    backing_alpha=np.maximum(outside,np.uint8(whiskers>.01)).astype(float)
    # Use genuine paper behind the entire moving foreground, including the
    # footprint of both legs. Feather the replacement outside that footprint.
    # This avoids inpaint propagation lines under a lifted elbow.
    edge_mask=cv2.GaussianBlur(cv2.dilate(np.uint8(backing_alpha*255),np.ones((7,7),np.uint8)),(0,0),1.25)
    floor_mask=(((xx-185)/153)**2+((yy-333)/15)**2<1)
    edge_mask=np.maximum(edge_mask,cv2.GaussianBlur(np.uint8(floor_mask)*255,(0,0),4))
    heel=np.sqrt(((xx-305)/84)**2+((yy-321)/17)**2)
    edge_mask=np.maximum(edge_mask,np.uint8(255*np.clip((1.36-heel)/.55,0,1)))
    save("gesture-backing.webp",np.uint8(np.clip(paper,0,255)),edge_mask)

    head_cut=path("M 42 39 L 262 39 L 281 146 L 302 151 L 302 197 L 271 197 C 265 208 259 218 245 229 C 225 244 207 249 184 249 C 160 252 144 247 126 237 Q 116 218 96 219 L 47 214 Z")
    head=a*head_cut
    ball=path("M 42.6 296 C 41.5 267 65 241 96 241 C 128 240 153.7 264 152.8 298 Q 152.4 321 137.5 334 Q 129 340 99 340 Q 69 340 57 334 Q 42 321 42.6 296 Z")
    toes=path("M 65 240 C 63 231 73 220 86 219 C 99 214 111 219 120 225 C 129 231 132 241 128 247 Q 124 252 116 249 Q 110 259 99 255 Q 96 254 94 252 Q 84 258 78 252 Q 67 255 65 247 Z")
    arm=path("M 205 240 C 211 221 221 204 237 202 C 253 200 267 212 264 235 C 260 264 242 294 215 323 Q 212 337 200 339 Q 190 342 181 340 Q 170 343 162 339 Q 151 339 148 331 Q 145 322 153 311 Q 159 302 172 300 C 182 285 198 263 205 240 Z")
    # Hide the forearm under the cheek. The upper segment has a complete
    # rounded shoulder even when the paw travels up and across the chest.
    arm_exposed=arm*(1-head_cut)
    # Underpaint the small section behind the jaw with sampled upper-arm fur.
    side=(xx-212)*.82+(yy-271)*.57
    u=np.clip((side+24)/52,0,1)
    luminance=np.clip(.75+.23*np.cos((u-.35)*np.pi)-.38*u*u,0,1)
    shoulder=np.array([126,46,22])+luminance[:,:,None]*[114,77,51]
    shoulder+=np.sin(.97*xx+.6*yy)[:,:,None]*1.3
    cover=np.clip((280-yy)/28,0,1)
    arm_rgb=rgb*(1-cover[:,:,None])+shoulder*cover[:,:,None]
    arm_alpha=arm*(head_cut+(1-head_cut)*a)

    # Rebuild the top of the little sphere where the holding toes occlude it.
    # Its outer shape and concentric stamped mark then roll as a single piece.
    interior=np.uint8((ball>.98)&(a>.96))
    interior=cv2.erode(interior,np.ones((4,4),np.uint8))
    _,nearest=cv2.distanceTransformWithLabels(1-interior,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    samples=np.zeros((nearest.max()+1,3));samples[nearest[interior>0]]=src[interior>0]
    ball_rgb=samples[nearest]
    ball_rgb=np.where(((r-g>51)&(r>77)&(ball>.97)&(a>.94))[:,:,None],src,ball_rgb)
    hidden=np.clip((270-yy)/10,0,1)
    fruit_light=np.exp(-((xx-72)/45)**2-((yy-252)/26)**2)
    fill=np.array([131,36,39])+fruit_light[:,:,None]*[87,38,38]
    ball_rgb=ball_rgb*(1-hidden[:,:,None])+fill*hidden[:,:,None]
    ball_alpha=ball*np.clip((342-yy)/2,0,1)
    # Only the actual round ornament moves. Match any dark floor edge to
    # stationary contact shadow, avoiding a strip of floor on the underside.
    ball_alpha[(yy>332)&(r-g<45)] = 0

    # A complete rear foreleg connects the cream holding paw to the chest.
    rear=path("M 88 223 C 104 213 129 216 152 228 Q 174 237 180 260 Q 164 280 146 282 C 134 268 120 248 93 245 Z")
    radial=np.clip(1-((yy-226-(xx-90)*.41)/25)**2,0,1)**.55
    rear_rgb=np.array([131,51,27])+radial[:,:,None]*[80,46,26]

    # The soft shaded breast and belly underneath the reaching arm. These
    # surfaces are exposed on a reach, always with a continuous silhouette.
    belly=path("M 149 245 Q 154 218 190 210 C 228 193 259 191 284 207 C 318 225 330 253 321 287 C 315 312 289 325 255 322 C 224 323 207 323 188 308 C 166 293 149 269 149 245 Z")
    # Sample actual coral fur from the haunch, varying the light with the
    # convex shape of the newly exposed belly.
    fur=cv2.remap(base,np.float32(287+25*np.sin((xx-207)/41)),
                  np.float32(266+20*np.sin((yy-249)/34)),cv2.INTER_LINEAR).astype(float)
    belly_light=np.sqrt(np.clip(1-((xx-207)/83)**2-((yy-245)/87)**2,0,1))
    belly_rgb=fur*(.51+.40*belly_light[:,:,None])
    actual=a*(1-head_cut)*(1-np.maximum.reduce([ball,arm_exposed,rear,toes]))
    actual*=np.clip((xx-218)/28,0,1)
    # The curled rear foot ends on this rounded contour. Anything beneath
    # it belongs to the stage shadow.
    bottom=path("M 202 142 L 418 128 L 418 257 Q 362 289 339 315 Q 328 328 308 329 Q 284 333 262 328 Q 253 327 252 321 Q 232 327 214 318 Z")
    actual*=np.where((yy>285)&(xx<353),bottom,1)
    # Ease the adjoining fur into the reconstructed chest instead of leaving
    # a hard cut round the arm in a raised-paw pose.
    actual*=np.clip(cv2.distanceTransform(np.uint8(actual>.25),cv2.DIST_L2,5)/4,0,1)
    bib=path("M 145 224 C 162 210 199 206 223 222 C 220 236 210 253 201 267 Q 186 294 173 293 C 163 292 147 269 145 249 Z")
    bib=cv2.GaussianBlur(bib,(0,0),1.7)
    breast_value=np.clip(.70+.27*(xx-153)/52-.55*(yy-240)/65,.28,.96)
    breast=np.array([86,47,24])+breast_value[:,:,None]*[132,102,79]
    belly_rgb=belly_rgb*(1-bib[:,:,None])+breast*bib[:,:,None]
    torso_alpha=np.maximum(actual,belly)
    torso_rgb=(rgb*actual[:,:,None]+belly_rgb*(torso_alpha-actual)[:,:,None])/np.maximum(torso_alpha[:,:,None],.001)
    # Preserve the hind paw in front of the belly underpainting.
    foot=path("M 255 306 Q 258 294 273 294 C 293 293 315 299 317 314 Q 319 330 301 332 Q 281 337 260 332 Q 249 330 255 306 Z")
    foot=np.clip(cv2.GaussianBlur(foot,(0,0),1.3),0,1)*a*bottom
    torso_rgb=torso_rgb*(1-foot[:,:,None])+rgb*foot[:,:,None]
    torso_alpha=np.maximum(torso_alpha,foot)

    def rgba(colors,alpha):
        return Image.fromarray(np.uint8(np.dstack((np.clip(colors,0,255),255*np.clip(alpha,0,1))))[31:351,26:418])
    # When the wrist turns out, the near palm exposes its soft metacarpal pad
    # and three toe beans. They use the forelimb geometry and its source UVs.
    pad_a=np.zeros_like(a);pad_rgb=np.zeros_like(rgb)
    for cx,cy,rx,ry in [(181,317,10,6),(158,324,4,5),(176,329,5,5),(196,327,5,5)]:
        u,v=(xx-cx)/rx,(yy-cy)/ry
        radius=np.sqrt(u*u+v*v)
        coverage=np.clip((1-radius)*min(rx,ry)+.5,0,1)*arm_alpha
        light=np.sqrt(np.clip(1-radius**2,0,1))*.67+np.clip(-v,0,1)*.23
        tint=np.array([158,78,66])+light[:,:,None]*[75,68,64]
        pad_rgb=np.where((coverage>pad_a)[:,:,None],tint,pad_rgb)
        pad_a=np.maximum(pad_a,coverage)
    # Each part has the same registration. Downstream meshes can share UVs.
    atlas=Image.new("RGBA",(392*3,320*2))
    for i,layer in enumerate([rgba(torso_rgb,torso_alpha),rgba(ball_rgb,ball_alpha),
                               rgba(rear_rgb,rear),rgba(arm_rgb,arm_alpha),rgba(rgb,toes*a),rgba(pad_rgb,pad_a)]):
        atlas.paste(layer,(392*(i%3),320*(i//3)))
    atlas.save(assets/"gesture-parts.webp",lossless=True,method=6)
    save("gesture-body.webp",np.uint8(rgb),np.uint8(255*head*(1-eye_alpha/255)))
