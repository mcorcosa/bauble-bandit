"""Reproducible Bauble Bandit sculpt. Tested with Blender 4.0.2, no external packages.

Run from the repo root:
  blender --background --threads 1 --factory-startup --python src/presentation/cat-authoring/build_cat.py

Authoring landmarks use the approved 680 x 554 cat reference, with independently
sculpted closed volumes in depth. Its colors are baked into an opaque albedo atlas
on the sculpt after removing the matching studio irradiance with vertex colors.
Hidden surfaces retain the local material palette. The atlas has RGB only, no
cutout alpha, and is used on the complete weighted volumes, never image planes.
The .blend is an inspection aid; this script and the owned cat.webp
are the reproducible local source. glTF uses Y up, face +Z, 200 px/unit.
"""
import bpy
import bmesh
import math
import struct
import zlib
from collections import deque
from mathutils import Vector, Matrix
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'public/assets/bauble-bandit/cat-rig.glb'
EVIDENCE = ROOT / 'scratch/bauble-3d/cat-rig/authored'
EVIDENCE.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def xyz(p):
    x, y, depth = p
    return Vector(((x - 340) / 200, -depth / 200, (554 - y) / 200))


def linear(v):
    return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4


def material(name, color, roughness=.66):
    c = tuple(linear(int(color[i:i+2], 16) / 255) for i in (0, 2, 4))
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*c, 1)
    mat.use_nodes = True
    mat.use_backface_culling = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*c, 1)
    shader.inputs['Roughness'].default_value = 1.
    shader.inputs['Specular IOR Level'].default_value = 0.
    return mat


FUR = material('coral orange fur', 'fa7c42')
STRIPE = material('burnt orange stripes', 'df5c30')
CREAM = material('peach cream muzzle and paws', 'fff0d9')
PINK = material('warm pink inner ears', 'f68d98')
NOSE = material('rose nose', 'f98c9d', .42)
INK = material('warm espresso face lines', '553020')
WHITE = material('ivory eye whites', 'fff3df', .42)
IRIS = material('amber brown iris', '6f3a18', .32)
PUPIL = material('deep brown pupils', '28170f', .3)
GLINT = material('eye glints', 'fff9ec', .22)
RED = material('coral red bauble', 'db4141', .4)
RING = material('bauble rose marking', 'ff8581', .5)


def control(name, at, parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.empty_display_type = 'SPHERE'
    obj.empty_display_size = .035
    obj['authoring_pivot_px'] = list(at)
    obj['rest_rotation'] = [0., 0., 0.]
    obj['rest_scale'] = [1., 1., 1.]
    obj['control_name'] = name
    obj.parent = parent
    obj.location = xyz(at) - (xyz(parent['authoring_pivot_px']) if parent else Vector((0, 0, 0)))
    return obj


rig = control('bandit-cat', (340, 554, 0))
body = control('body', (408, 389, -32), rig)
neck = control('neck', (305, 351, 12), body)
head = control('head', (282, 274, 42), neck)


def catmull(points, count=128, closed=True):
    result = []
    n = len(points)
    for k in range(count):
        t = k / (count if closed else count - 1) * (n if closed else n - 1)
        i = min(int(t), n - 1)
        t -= i
        get = lambda j: Vector(points[j % n] if closed else points[min(n-1, max(0, j))])
        p0, p1, p2, p3 = (get(i+j) for j in (-1, 0, 1, 2))
        result.append(tuple(.5 * ((2*p1) + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t*t + (-p0+3*p1-3*p2+p3)*t*t*t)))
    return result


def mesh(name, verts, faces, mat, parent, front=False):
    origin = xyz(parent['authoring_pivot_px'])
    data = bpy.data.meshes.new(name)
    data.from_pydata([xyz(p)-origin for p in verts], [], faces)
    weld=bmesh.new(); weld.from_mesh(data)
    bmesh.ops.remove_doubles(weld,verts=list(weld.verts),dist=.000001)
    bmesh.ops.recalc_face_normals(weld,faces=list(weld.faces))
    if front and sum(f.normal.y for f in weld.faces)>0:
        bmesh.ops.reverse_faces(weld,faces=list(weld.faces))
    weld.to_mesh(data); weld.free()
    data.materials.append(mat)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    for polygon in data.polygons:
        polygon.use_smooth = True
    return obj


def surface(outline, center, depth, half_depth):
    """Analytic front of the authored radial volume, for conforming ink and eyes."""
    polygon = catmull(outline)
    cx, cy = center

    def at(x, y):
        dx, dy = x-cx, y-cy
        length = math.hypot(dx, dy)
        if length < 1e-6:
            return depth + half_depth
        ux, uy = dx/length, dy/length
        distance = 1e6
        for i, a in enumerate(polygon):
            b = polygon[(i+1) % len(polygon)]
            ax, ay = a[0]-cx, a[1]-cy
            ex, ey = b[0]-a[0], b[1]-a[1]
            den = ux*ey-uy*ex
            if abs(den) < 1e-8:
                continue
            ray = (ax*ey-ay*ex)/den
            edge = (ax*uy-ay*ux)/den
            if ray > 0 and 0 <= edge <= 1:
                distance = min(distance, ray)
        ratio = min(1., length / distance)
        return depth + half_depth * math.sqrt(max(0., 1-ratio*ratio))
    return at


def sculpt(name, outline, center, depth, half_depth, mat, parent, base=None, rings=12, sides=56):
    """A closed rounded volume; base optionally conforms its front to another volume."""
    boundary = catmull(outline, sides)
    cx, cy = center
    verts = []
    for row in range(rings+1):
        theta = math.pi * row / rings
        s, c = math.sin(theta), math.cos(theta)
        for bx, by in boundary:
            x, y = cx+(bx-cx)*s, cy+(by-cy)*s
            z = depth + half_depth*c
            if base:
                z += base(x, y)
            verts.append((x, y, z))
    faces = []
    for row in range(rings):
        for j in range(sides):
            a, b = row*sides+j, row*sides+(j+1) % sides
            faces.append((a, b, b+sides, a+sides))
    obj = mesh(name, verts, faces, mat, parent)
    return obj


def ellipse(name, center, radii, mat, parent, tilt=0):
    x, y, z = center
    rx, ry, rz = radii
    co, si = math.cos(tilt), math.sin(tilt)
    outline = [(x+rx*math.cos(t)*co-ry*math.sin(t)*si,
                y+rx*math.cos(t)*si+ry*math.sin(t)*co) for t in [i*math.tau/32 for i in range(32)]]
    return sculpt(name, outline, (x, y), z, rz, mat, parent)


def patch(name, outline, center, mat, parent, base, lift=.35):
    boundary=catmull(outline,64)
    cx,cy=center
    verts=[]; faces=[]
    for row in range(9):
        s=row/8
        for bx,by in boundary:
            x,y=cx+(bx-cx)*s,cy+(by-cy)*s
            verts.append((x,y,base(x,y)+lift))
    for row in range(8):
        for j in range(64):
            a,b=row*64+j,row*64+(j+1)%64
            faces.append((a,a+64,b+64,b))
    return mesh(name,verts,faces,mat,parent,front=True)


def intersection(subject, clip):
    """Convex eye clipping in authoring space; no texture masks or image samples."""
    area=sum(clip[i][0]*clip[(i+1)%len(clip)][1]-clip[(i+1)%len(clip)][0]*clip[i][1] for i in range(len(clip)))
    sign=1 if area>0 else -1
    cross=lambda a,b,c: (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    for i,a in enumerate(clip):
        b=clip[(i+1)%len(clip)]
        output=[]
        for j,p in enumerate(subject):
            q=subject[(j+1)%len(subject)]
            cp,cq=cross(a,b,p)*sign,cross(a,b,q)*sign
            if cp>=0: output.append(p)
            if (cp>=0)!=(cq>=0):
                t=cp/(cp-cq)
                output.append((p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t))
        subject=output
        if not subject: break
    return subject


def unify(name, objects, voxel=.009):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects: obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.object.join()
    obj=objects[0]; obj.name=name
    remesh=obj.modifiers.new('sculpt volume union','REMESH')
    remesh.mode='VOXEL'; remesh.voxel_size=voxel; remesh.use_smooth_shade=True
    bpy.ops.object.modifier_apply(modifier=remesh.name)
    smooth=obj.modifiers.new('soft sculpt polish','SMOOTH'); smooth.factor=.7; smooth.iterations=8
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    decimate=obj.modifiers.new('bounded export topology','DECIMATE'); decimate.ratio=.13
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    smooth=obj.modifiers.new('final curvature relax','SMOOTH'); smooth.factor=.45; smooth.iterations=3
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    for p in obj.data.polygons: p.use_smooth=True
    obj.select_set(False)
    return obj


def stroke(name, points, radius, mat, parent, base=None, taper=True, closed=False):
    path = catmull(points, max(16, len(points)*4), closed)
    verts, faces = [], []
    for i, p in enumerate(path):
        before, after = path[max(0, i-1)], path[min(len(path)-1, i+1)]
        tangent = Vector((after[0]-before[0], after[1]-before[1], 0)).normalized()
        normal = Vector((-tangent.y, tangent.x, 0))
        r = radius * (min(1., .2+math.sin(math.pi*i/(len(path)-1))*.95) if taper and not closed else 1.)
        for j in range(10):
            t = math.tau*j/10
            x, y = p[0]+normal.x*r*math.cos(t), p[1]+normal.y*r*math.cos(t)
            z = p[2]+r*math.sin(t)+(base(x, y) if base else 0)
            verts.append((x, y, z))
    for i in range(len(path)-1):
        for j in range(10):
            a, b = i*10+j, i*10+(j+1) % 10
            faces.append((a, b, b+10, a+10))
    faces.extend([tuple(reversed(range(10))), tuple((len(path)-1)*10+j for j in range(10))])
    return mesh(name, verts, faces, mat, parent)


# Crouched torso, far feet, and back leg. The face remains the dominant mass.
torso_outline = [(266,328),(351,283),(424,271),(467,272),(507,290),(546,320),(581,357),(570,434),(530,476),(453,499),(340,500),(266,451),(218,439),(181,402),(173,377)]
sculpt('rounded crouching torso', torso_outline, (389,391), -40, 84, FUR, body)
torso_surface = surface(torso_outline, (389,391), -40, 84)
for i, shape in enumerate([
    [(419,282),(446,288),(475,332),(486,362),(475,366),(454,335)],
    [(477,306),(493,321),(520,373),(522,397),(508,397),(490,352)],
]):
    patch('body stripe '+str(i), shape, tuple(map(lambda v:sum(v)/len(v),zip(*shape))), STRIPE, body, torso_surface)
ellipse('far front paw', (243,489,31), (42,30,31), CREAM, body, -.15)
for x in [218,238,258]:
    ellipse('far front toe', (x,498,52), (13,19,14), CREAM, body)
thigh_outline = [(532,329),(572,331),(609,360),(624,411),(619,453),(602,487),(573,507),(529,512),(491,489),(473,458),(483,393)]
sculpt('round folded back leg', thigh_outline, (551,421), 3, 73, FUR, body)
ellipse('hind paw pad', (505,493,67), (59,28,30), CREAM, body, -.02)
for i,x in enumerate([465,492,521,546]):
    ellipse('hind paw toe '+str(i), (x,503,86), (16,20,16), CREAM, body, -.08)
chest_outline = [(218,359),(284,347),(353,374),(319,414),(282,473),(246,437),(224,401)]
sculpt('peach chest bib', chest_outline, (277,398), 33, 38, CREAM, body)

# Front limbs: true shoulder, elbow and wrist pivots; overlapping volumes stay joined.
arm_l = control('arm.L', (191,341,26), body)
fore_l = control('forearm.L', (148,365,45), arm_l)
paw_l = control('paw.L', (91,352,79), fore_l)
sculpt('raised upper arm', [(190,318),(221,342),(210,382),(179,412),(140,399),(125,369),(145,336)], (170,364), 24, 42, FUR, arm_l)
ellipse('raised forearm', (132,355,61), (48,32,31), FUR, fore_l, .25)
sculpt('paw resting on bauble', [(46,345),(62,328),(97,322),(124,331),(136,351),(128,378),(103,387),(78,384),(51,375),(41,362)], (89,353), 89, 29, CREAM, paw_l)
for i,(x,y) in enumerate([(57,363),(81,370),(107,372)]):
    ellipse('raised paw toe '+str(i), (x,y,107), (14,21,18), CREAM, paw_l, -.1)
arm_r = control('arm.R', (395,365,42), body)
fore_r = control('forearm.R', (365,439,64), arm_r)
paw_r = control('paw.R', (329,500,91), fore_r)
near_arm=sculpt('seamless articulated front limb', [(391,341),(425,351),(424,393),(400,439),(374,481),(340,491),(308,474),(321,432),(348,376)], (367,414), 49, 48, FUR, arm_r, rings=20,sides=88)
near_arm['forearm_blend']='forearm.R'
sculpt('near cream front paw', [(284,485),(307,474),(341,477),(371,491),(380,511),(371,535),(344,543),(307,539),(281,526),(274,507)], (327,508), 100, 34, CREAM, paw_r)
for i,(x,y) in enumerate([(290,514),(315,523),(343,522)]):
    ellipse('near paw toe '+str(i), (x,y,119), (16,21,18), CREAM, paw_r, -.1)

# Ears are cupped closed volumes, with pink inset surfaces and rounded coral rims.
ear_l = control('ear.L', (141,190,20), head)
ear_r = control('ear.R', (353,136,18), head)
left_ear = [(127,269),(88,244),(68,203),(60,157),(67,114),(84,91),(111,89),(156,105),(199,129),(186,161),(163,197),(146,236)]
right_ear = [(267,135),(286,85),(315,31),(340,4),(361,4),(384,33),(409,80),(430,135),(439,179),(407,177),(359,148),(314,139)]
sculpt('left ear outer cup', left_ear, (116,163), -4, 33, FUR, ear_l)
sculpt('right ear outer cup', right_ear, (357,103), -5, 35, FUR, ear_r)
sculpt('left pink ear inset', [(125,241),(104,222),(87,180),(82,146),(87,123),(103,119),(132,132),(170,152),(154,178),(136,211)], (116,169), 23, 8, PINK, ear_l)
sculpt('right pink ear inset', [(308,116),(325,72),(343,35),(354,30),(369,45),(391,89),(408,134),(413,151),(382,141),(345,125)], (357,99), 24, 7, PINK, ear_r)

# The head outline and every facial feature are placed from the approved reference.
head_outline = [(106,241),(112,203),(134,167),(168,138),(211,117),(254,110),(298,111),(344,124),(384,144),(419,170),(448,207),(468,251),(475,285),(463,322),(437,349),(400,374),(350,393),(295,404),(242,405),(195,394),(155,374),(128,343),(112,300)]
sculpt('sculpted broad cat head', head_outline, (282,258), 38, 89, FUR, head, rings=28, sides=128)
head_surface = surface(head_outline, (282,258), 38, 89)

# Orange forehead markings sit directly on the sculpt, with smooth tapered ends.
for i, shape in enumerate([
    [(194,125),(215,116),(220,148),(229,183),(233,202),(227,208),(218,205),(207,183),(199,156)],
    [(248,111),(278,111),(276,138),(271,173),(265,188),(258,186),(253,166)],
    [(302,113),(321,119),(315,146),(308,160),(303,157),(300,136)],
]):
    center=tuple(sum(v)/len(v) for v in zip(*shape))
    patch('forehead marking '+str(i), shape, center, STRIPE, head, head_surface)

# The low left eye and larger swept right eye create the original mischievous expression.
eye_specs = [
    ('L', (198,309,125), [(150,285),(177,287),(211,288),(245,286),(243,308),(233,326),(218,337),(197,341),(178,334),(163,317),(155,301)], (200,311,0), (26,31,9)),
    ('R', (347,263,125), [(294,257),(315,244),(346,226),(375,214),(394,210),(401,231),(401,254),(393,277),(376,295),(351,305),(327,299),(309,282)], (331,276,0), (29,33,10)),
]
for side, pivot, outline, iris_at, iris_size in eye_specs:
    eye = control('eye.'+side, pivot, head)
    blink = control('blink.'+side, pivot, eye)
    c = tuple(sum(v)/len(v) for v in zip(*outline))
    eye_field = surface(outline,c,4,12)
    sculpt('ivory eyeball '+side, outline,c,4,12,WHITE,blink,head_surface,rings=16,sides=72)
    # The iris follows the sculpted eye. Its top/bottom are occluded by the lids.
    ix,iy,_ = iris_at
    eye_base=lambda x,y,field=eye_field: head_surface(x,y)+field(x,y)
    circle=lambda x,y,rx,ry: [(x+rx*math.cos(i*math.tau/64),y+ry*math.sin(i*math.tau/64)) for i in range(64)]
    iris_outline=intersection(circle(ix,iy,iris_size[0],iris_size[1]),catmull(outline,64))
    px=ix-3 if side=='R' else ix+1
    pupil_outline=intersection(circle(px,iy+4,18,25),catmull(outline,64))
    patch('brown iris '+side,iris_outline,(ix,iy),IRIS,blink,eye_base,.5)
    patch('dark pupil '+side,pupil_outline,(px,iy+4),PUPIL,blink,eye_base,.8)
    gx,gy=(ix-17,iy-6) if side=='R' else (ix-8,iy-13)
    patch('large eye sparkle '+side,circle(gx,gy,6.6,7.3),(gx,gy),GLINT,blink,eye_base,1.5)
    patch('small eye sparkle '+side,circle(ix+6,iy+14,2,2.4),(ix+6,iy+14),GLINT,blink,eye_base,1.5)
    upper = [(150,285,8),(183,287,8),(214,288,8),(245,286,8)] if side=='L' else [(294,257,8),(326,238,8),(365,219,8),(397,209,8)]
    stroke('upper espresso lid '+side,upper,3.8,INK,blink,head_surface)
    lower = [(151,287,3),(165,320,3),(195,340,3),(219,337,3),(241,317,3)] if side=='L' else [(397,211,4),(403,246,4),(389,283,4),(355,305,4)]
    stroke('thin lower eye rim '+side,lower,1.5,INK,blink,head_surface)

# Left orange lid hood and the asymmetrical raised brows.
sculpt('left orange upper eyelid', [(139,283),(142,259),(155,247),(181,246),(204,251),(232,253),(244,282),(213,283),(176,282)], (189,267), 5, 9, FUR, head, head_surface, rings=10,sides=64)
brow_l = control('brow.L',(189,264,124),head)
brow_r = control('brow.R',(333,190,113),head)
stroke('low brow',[(143,280,12),(170,284,12),(204,285,12),(239,284,12)],3.3,INK,brow_l,head_surface)
stroke('rounded arched raised brow',[(286,220,10),(308,197,10),(330,177,10),(346,169,10),(360,170,10),(369,174,10)],6.5,INK,brow_r,head_surface,taper=False)
for x,y in [(286,220),(369,174)]: ellipse('brow rounded cap',(x,y,head_surface(x,y)+10),(6.5,6.5,6.5),INK,brow_r)

muzzle_outline = [(179,373),(190,354),(213,340),(242,330),(254,306),(270,290),(291,287),(311,297),(327,316),(350,316),(380,316),(405,327),(418,343),(414,358),(394,374),(359,387),(318,398),(273,405),(231,405),(200,396),(184,386)]
muzzle_parts=[sculpt('broad peach cream muzzle',muzzle_outline,(291,354),5,18,CREAM,head,head_surface,rings=20,sides=96)]
muzzle_dome=surface(muzzle_outline,(291,354),5,18)
muzzle_surface=lambda x,y: head_surface(x,y)+muzzle_dome(x,y)
muzzle_parts.append(ellipse('left soft muzzle lobe',(266,339,125),(34,22,14),CREAM,head,-.12))
muzzle_parts.append(ellipse('right soft muzzle lobe',(303,330,130),(30,22,13),CREAM,head,-.22))
muzzle_object=unify('sculpted seamless cream muzzle',muzzle_parts,.008)
bpy.context.view_layer.update()
def visible_muzzle(x,y):
    origin=xyz((x,y,1000))-xyz(head['authoring_pivot_px'])
    hit,point,normal,index=muzzle_object.ray_cast(origin,Vector((0,1,0)))
    return -(point.y+xyz(head['authoring_pivot_px']).y)*200 if hit else muzzle_surface(x,y)
sculpt('rounded triangular pink nose',[(261,315),(266,309),(278,306),(291,307),(298,312),(297,321),(290,328),(282,332),(274,328),(267,324)],(281,317),142,7,NOSE,head,rings=14,sides=64)
ellipse('nose glint',(275,311,148),(8,3,1),PINK,head,-.2)
stroke('nose stem',[(282,333,1.8),(285,340,1.8),(286,346,1.8)],1.7,INK,head,visible_muzzle)
stroke('left smile',[(241,351,1.1),(249,357,1.1),(262,360,1.1),(276,357,1.1),(286,347,1.1)],1.2,INK,head,visible_muzzle)
stroke('right smile',[(286,346,1.2),(299,349,1.2),(312,344,1.2),(326,333,1.2),(332,321,1.2)],1.4,INK,head,visible_muzzle)
sculpt('little ivory fang',[(316,344),(328,339),(330,349),(327,355),(322,354)],(325,348),2,3,WHITE,head,visible_muzzle,rings=9,sides=40)
for side, rows in [('L', [[(151,319,124),(123,314,122),(90,312,117)],[(164,337,131),(143,342,129),(115,351,121)]]),
                   ('R', [[(400,283,109),(432,260,98),(476,244,77)],[(380,308,122),(422,291,113),(470,285,90)]])]:
    for i, points in enumerate(rows):
        stroke('cream whisker '+side+str(i),points,2.2,CREAM,head)

# Bauble is a proper sphere, with local surface markings, not part of the cat rig.
ellipse('red bauble',(96,465,35),(95,89,79),RED,rig)
circle=[(96+48*math.cos(t),465+48*math.sin(t),103) for t in [i*math.tau/40 for i in range(40)]]
ring_verts=[];ring_faces=[]
for i in range(96):
    for r in [44.5,51.5]:
        t=i*math.tau/96;x,y=96+r*math.cos(t),465+r*math.sin(t)
        ring_verts.append((x,y,35+79*math.sqrt(1-((x-96)/95)**2-((y-465)/89)**2)+.4))
for i in range(96):
    a=i*2;b=((i+1)%96)*2;ring_faces.append((a,b,b+1,a+1))
mesh('bauble ring surface marking',ring_verts,ring_faces,RING,rig,front=True)
ellipse('bauble center dot',(96,465,115),(14,14,2),RING,rig)

# One continuous weighted tail, with six anatomical joints and material rings.
tail_path = [(575,373,-64),(615,321,-66),(632,261,-68),(630,205,-70),(618,165,-73),(589,145,-75),(550,164,-75),(523,178,-75),(516,190,-75)]
path = catmull(tail_path,97,False)
arm_data=bpy.data.armatures.new('tail skeleton')
arm=bpy.data.objects.new('tail armature',arm_data)
bpy.context.collection.objects.link(arm)
arm.parent=body
arm.matrix_world=Matrix.Identity(4)
bpy.context.view_layer.objects.active=arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for i in range(6):
    bone=arm_data.edit_bones.new('tail.0'+str(i+1))
    bone.head=xyz(path[i*16]); bone.tail=xyz(path[min(96,(i+1)*16)])
    if i: bone.parent=arm_data.edit_bones['tail.0'+str(i)]; bone.use_connect=True
bpy.ops.object.mode_set(mode='OBJECT')
arm.select_set(False)
verts=[]; faces=[]
for i,p in enumerate(path):
    a,b=path[max(0,i-1)],path[min(96,i+1)]
    d=Vector((b[0]-a[0],b[1]-a[1])).normalized()
    normal=Vector((-d.y,d.x))
    radius=33+10*(i/96)
    if i<60: radius+=11*math.sin(math.pi*i/60)
    if 60<i<96: radius+=15*math.sin(math.pi*(i-60)/36)**2
    for j in range(20):
        t=j*math.tau/20
        verts.append((p[0]+normal.x*radius*math.cos(t),p[1]+normal.y*radius*math.cos(t),p[2]+radius*math.sin(t)))
tip_tangent=Vector((path[-1][0]-path[-2][0],path[-1][1]-path[-2][1])).normalized()
tip_normal=Vector((-tip_tangent.y,tip_tangent.x))
for i in range(1,9):
    angle=i*math.pi/16
    advance=43*math.sin(angle);radius=43*math.cos(angle)
    for j in range(20):
        t=j*math.tau/20
        verts.append((path[-1][0]+tip_tangent.x*advance+tip_normal.x*radius*math.cos(t),path[-1][1]+tip_tangent.y*advance+tip_normal.y*radius*math.cos(t),path[-1][2]+radius*math.sin(t)))
for i in range(104):
    for j in range(20):
        a,b=i*20+j,i*20+(j+1)%20
        faces.append((a,b,b+20,a+20))
faces.extend([tuple(reversed(range(20))),tuple(104*20+j for j in range(20))])
tail=mesh('continuous skinned ringed tail',verts,faces,FUR,rig)
tail.data.materials.append(STRIPE)
for poly in tail.data.polygons:
    ring=poly.index//20
    poly.material_index=1 if (8<=ring<=16 or 22<=ring<=30 or 46<=ring<=55) else 0
for i in range(6): tail.vertex_groups.new(name='tail.0'+str(i+1))
for i in range(97):
    t=max(0.,min(5.,i/16-.5)); bone=int(t); blend=t-bone
    ids=list(range(i*20,(i+1)*20))
    tail.vertex_groups[bone].add(ids,1-blend,'REPLACE')
    if bone<5 and blend>0: tail.vertex_groups[bone+1].add(ids,blend,'REPLACE')
tail.vertex_groups['tail.06'].add(list(range(97*20,len(tail.data.vertices))),1,'REPLACE')
modifier=tail.modifiers.new('cohesive six joint tail','ARMATURE'); modifier.object=arm
tip=ellipse('sculpted tail bulb',(526,173,-75),(55,65,48),FUR,rig,.2)
tail=unify('seamless weighted curled tail',[tail,tip],.01)
tail_lod=tail.modifiers.new('tail export budget','DECIMATE');tail_lod.ratio=.75
bpy.context.view_layer.objects.active=tail
bpy.ops.object.modifier_apply(modifier=tail_lod.name)
tail.vertex_groups.clear()
for i in range(6): tail.vertex_groups.new(name='tail.0'+str(i+1))
for vertex in tail.data.vertices:
    position=vertex.co+xyz(rig['authoring_pivot_px'])
    closest=min(range(97),key=lambda i:(xyz(path[i])-position).length_squared)
    t=max(0.,min(5.,closest/16-.5));bone=int(t);blend=t-bone
    tail.vertex_groups[bone].add([vertex.index],1-blend,'REPLACE')
    if bone<5 and blend>0: tail.vertex_groups[bone+1].add([vertex.index],blend,'REPLACE')

# Convert authored controls to one skeleton and one material-batched skinned mesh.
# Rigid head/face/paw weights retain their named controls; elbow and tail weights
# span neighboring joints so future poses do not pull separate blobs apart.
bpy.context.view_layer.update()
for name,prefix in [('left front paw sculpt',['paw resting on bauble','raised paw toe']),('near front paw sculpt',['near cream front paw','near paw toe']),('hind paw sculpt',['hind paw pad','hind paw toe']),('far paw sculpt',['far front paw','far front toe'])]:
    parts=[o for o in bpy.context.scene.objects if o.type=='MESH' and any(o.name.startswith(p) for p in prefix)]
    paw=unify(name,parts,.009)
    if name=='near front paw sculpt':
        pivot=xyz(paw.parent['authoring_pivot_px'])
        for vertex in paw.data.vertices:
            world=vertex.co+pivot;x=world.x*200+340;y=554-world.z*200;depth=-world.y*200
            if depth>111 and y>496:
                dent=sum(math.exp(-((x-seam)/2.2)**2) for seam in [303,334])*2.4*min(1.,(y-496)/15)
                vertex.co.y+=dent/200
        paw.data.update()
controls={o.name:o for o in list(bpy.context.scene.objects) if o.type=='EMPTY'}
bone_parents={name:(obj.parent.name if obj.parent and obj.parent.name!='bandit-cat' else None) for name,obj in controls.items() if name!='bandit-cat'}
bone_positions={name:xyz(obj['authoring_pivot_px']) for name,obj in controls.items() if name!='bandit-cat'}
for i in range(6):
    name='tail.0'+str(i+1)
    bone_positions[name]=xyz(path[i*16])
    bone_parents[name]='body' if i==0 else 'tail.0'+str(i)
bone_positions['prop.bauble']=xyz((96,465,35));bone_parents['prop.bauble']=None

skin_data=bpy.data.armatures.new('BanditCatSkeleton')
skin=bpy.data.objects.new('bandit-cat-rig',skin_data)
bpy.context.collection.objects.link(skin)
bpy.context.view_layer.objects.active=skin
skin.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name,position in bone_positions.items():
    bone=skin_data.edit_bones.new(name); bone.head=position; bone.tail=position+Vector((0,0,.12))
for name,parent_name in bone_parents.items():
    if parent_name: skin_data.edit_bones[name].parent=skin_data.edit_bones[parent_name]
bpy.ops.object.mode_set(mode='OBJECT')
skin.select_set(False)

skin_meshes=[o for o in list(bpy.context.scene.objects) if o.type=='MESH']
for obj in skin_meshes:
    parent_name=obj.parent.name
    world=obj.matrix_world.copy()
    obj.parent=None; obj.matrix_world=Matrix.Identity(4)
    obj.data.transform(world)
    for modifier in list(obj.modifiers): obj.modifiers.remove(modifier)
    if not obj.vertex_groups:
        bone_name=parent_name if parent_name in bone_positions else 'body'
        if parent_name=='bandit-cat': bone_name='prop.bauble'
        group=obj.vertex_groups.new(name=bone_name)
        if obj.get('forearm_blend'):
            fore=obj.vertex_groups.new(name=obj['forearm_blend'])
            for v in obj.data.vertices:
                y=554-v.co.z*200
                t=max(0.,min(1.,(y-400)/75)); t=t*t*(3-2*t)
                if t<1: group.add([v.index],1-t,'REPLACE')
                if t>0: fore.add([v.index],t,'REPLACE')
        else: group.add(list(range(len(obj.data.vertices))),1,'REPLACE')

bpy.ops.object.select_all(action='DESELECT')
for obj in skin_meshes: obj.select_set(True)
bpy.context.view_layer.objects.active=skin_meshes[0]
bpy.ops.object.join()
character=skin_meshes[0]; character.name='BanditCatSculpt'
palette=[]; remap={}
for i,mat in enumerate(character.data.materials):
    if mat not in palette: palette.append(mat)
    remap[i]=palette.index(mat)
face_slots=[remap[p.material_index] for p in character.data.polygons]
character.data.materials.clear()
for mat in palette: character.data.materials.append(mat)
for p,index in zip(character.data.polygons,face_slots): p.material_index=index
deform=character.modifiers.new('BanditCatSkin','ARMATURE'); deform.object=skin
character.parent=skin
for obj in list(bpy.context.scene.objects):
    if obj.type=='EMPTY' or obj==arm: bpy.data.objects.remove(obj,do_unlink=True)
skin.name='bandit-cat'

# Bake the owned illustration's color treatment onto visible opaque 3D surfaces.
# De-light against the runtime studio: a neutral PI hemisphere, white key at
# (-3,5,6), intensity 1, and white fill at (4,2,4), intensity .25. The rendered
# material remains PBR and responds to lights, skin deformation and view changes.
from mathutils.bvhtree import BVHTree
positions=[v.co.copy() for v in character.data.vertices]
polygons=[tuple(p.vertices) for p in character.data.polygons]
bvh=BVHTree.FromPolygons(positions,polygons)
normals=[v.normal.copy() for v in character.data.vertices]
ao=[]
source=bpy.data.images.load(str(ROOT/'public/assets/bauble-bandit/cat.webp'),check_existing=True)
source_pixels=list(source.pixels)
key_direction=Vector((-3,5,6)).normalized()
fill_direction=Vector((4,2,4)).normalized()
head_polygon=catmull(head_outline)
def inside_head(x,y):
    inside=False
    for i,a in enumerate(head_polygon):
        b=head_polygon[(i+1)%len(head_polygon)]
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]: inside=not inside
    return inside
face_bones={'head','ear.L','ear.R','eye.L','eye.R','blink.L','blink.R','brow.L','brow.R'}
for index,(p,n) in enumerate(zip(positions,normals)):
    n.normalize()
    tangent=n.cross(Vector((0,0,1)) if abs(n.z)<.9 else Vector((1,0,0))).normalized()
    bitangent=n.cross(tangent)
    blocked=0.
    for sample in range(8):
        a=sample*2.399963229728653
        radius=math.sqrt((sample+.5)/8)*.83
        direction=(tangent*(math.cos(a)*radius)+bitangent*(math.sin(a)*radius)+n*math.sqrt(1-radius*radius)).normalized()
        hit=bvh.ray_cast(p+n*.005,direction,.24)
        if hit[0] is not None: blocked+=1-hit[3]/.24
    ao.append(1-.2*blocked/8)
# Extend edge colors into the transparent source gutter, then discard alpha.
# This is a material-painting atlas; opacity and silhouette come only from mesh geometry.
rgb=[None]*(680*554)
queue=deque()
for y in range(554):
    for x in range(680):
        at=((553-y)*680+x)*4
        if source_pixels[at+3]>.3:
            rgb[y*680+x]=bytes(round(max(0.,min(1.,source_pixels[at+c]))*255) for c in range(3))
            queue.append(y*680+x)
while queue:
    at=queue.popleft();x,y=at%680,at//680
    for nx,ny in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
        if 0<=nx<680 and 0<=ny<554 and rgb[ny*680+nx] is None:
            rgb[ny*680+nx]=rgb[at];queue.append(ny*680+nx)
def encoded(v): return 12.92*v if v<=.0031308 else 1.055*v**(1/2.4)-.055
palette_rgb=[bytes(round(max(0.,min(1.,encoded(mat.diffuse_color[c])))*255) for c in range(3)) for mat in palette]
body_rgb=list(rgb);fill=deque();masked=set()
for y in range(410):
    for x in range(90,485):
        if inside_head(x,y): masked.add(y*680+x)
for at in list(masked):
    x,y=at%680,at//680
    if any(0<=nx<680 and 0<=ny<554 and ny*680+nx not in masked for nx,ny in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]): fill.append(at)
while fill:
    at=fill.popleft()
    if at not in masked: continue
    x,y=at%680,at//680
    neighbors=[ny*680+nx for nx,ny in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)] if 0<=nx<680 and 0<=ny<554]
    donor=next((i for i in neighbors if i not in masked),None)
    if donor is None: continue
    body_rgb[at]=body_rgb[donor];masked.remove(at)
    fill.extend(i for i in neighbors if i in masked)
# Eyes and brows own their paint. Clear their projections from the base head so
# the rest illustration cannot remain underneath a blink or an articulated brow.
head_rgb=list(rgb)
feature_polygons=[catmull(spec[2],64) for spec in eye_specs]
feature_polygons.append(catmull([(279,215),(300,189),(326,165),(348,157),(371,166),(379,180),(358,183),(340,187),(317,208),(293,231),(278,226)],64))
def inside_polygon(x,y,polygon):
    value=False
    for i,a in enumerate(polygon):
        b=polygon[(i+1)%len(polygon)]
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]: value=not value
    return value
features=set()
for y in range(150,348):
    for x in range(140,408):
        if any(inside_polygon(x,y,polygon) for polygon in feature_polygons): features.add(y*680+x)
for i in range(4):
    features |= {ny*680+nx for at in features for nx,ny in [(at%680-1,at//680),(at%680+1,at//680),(at%680,at//680-1),(at%680,at//680+1)]}
fill=deque(at for at in features if any(i not in features for i in [at-1,at+1,at-680,at+680]))
while fill:
    at=fill.popleft()
    if at not in features: continue
    neighbors=[at-1,at+1,at-680,at+680]
    donor=next((i for i in neighbors if i not in features),None)
    if donor is None: continue
    head_rgb[at]=head_rgb[donor];features.remove(at)
    fill.extend(i for i in neighbors if i in features)
atlas_height=1726
rows=[]
for y in range(atlas_height):
    if y<554: row=b''.join(rgb[y*680:(y+1)*680])
    elif y<1108: row=b''.join(body_rgb[(y-554)*680:(y-553)*680])
    elif y<1662: row=b''.join(head_rgb[(y-1108)*680:(y-1107)*680])
    else: row=b''.join(palette_rgb[min(len(palette)-1,x*len(palette)//680)] for x in range(680))
    rows.append(b'\0'+row)
def chunk(name,data): return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data)&0xffffffff)
atlas_path=EVIDENCE/'cat-albedo-rgb.png'
atlas_path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',680,atlas_height,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows),9))+chunk(b'IEND',b''))
atlas=bpy.data.images.load(str(atlas_path),check_existing=False);atlas.colorspace_settings.name='sRGB';atlas.pack()
uv=character.data.uv_layers.new(name='SculptUV')
colors=character.data.color_attributes.new(name='SculptColor',type='BYTE_COLOR',domain='CORNER')
uv=character.data.uv_layers['SculptUV']
for poly in character.data.polygons:
    center=poly.center;x,y=center.x*200+340,554-center.z*200
    belongs_to_face=any(character.vertex_groups[g.group].name in face_bones for vertex in poly.vertices for g in character.data.vertices[vertex].groups)
    belongs_to_head=any(character.vertex_groups[g.group].name=='head' for vertex in poly.vertices for g in character.data.vertices[vertex].groups)
    front=poly.normal.y<.1
    for loop_index in poly.loop_indices:
        vertex=character.data.loops[loop_index].vertex_index
        p=positions[vertex];n=normals[vertex].normalized()
        normal=Vector((n.x,n.z,-n.y)).normalized()
        irradiance=1+max(0.,normal.dot(key_direction))/math.pi+.25*max(0.,normal.dot(fill_direction))/math.pi
        correction=1/irradiance if front else ao[vertex]/1.25
        colors.data[loop_index].color=(correction,correction,correction,1.)
        offset=1108 if belongs_to_head else 0 if belongs_to_face else 554
        uv.data[loop_index].uv=((p.x*200+340+.5)/680,(atlas_height-offset-(554-p.z*200)-.5)/atlas_height) if front else ((poly.material_index+.5)/len(palette),32/atlas_height)
character.data.color_attributes.active_color=colors
for mat in palette:
    node=mat.node_tree.nodes.new('ShaderNodeTexImage');node.image=atlas;node.interpolation='Linear';node.extension='EXTEND'
    mat.node_tree.links.new(node.outputs['Color'],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])

# Save a local editable .blend with a matching inspection camera, never shipped.
scene=bpy.context.scene
scene.render.engine='BLENDER_EEVEE'
scene.eevee.use_gtao=True
scene.eevee.gtao_distance=.15
scene.eevee.gtao_factor=1.15
scene.eevee.use_soft_shadows=True
scene.render.resolution_x=680
scene.render.resolution_y=554
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.view_settings.view_transform='Standard'
scene.view_settings.look='Medium High Contrast'
scene.world.color=(.22,.19,.16)
camera_data=bpy.data.cameras.new('reference camera')
camera=bpy.data.objects.new('reference camera',camera_data)
bpy.context.collection.objects.link(camera)
camera.location=(0,-10,1.385)
camera.rotation_euler=(Vector((0,0,1.385))-camera.location).to_track_quat('-Z','Y').to_euler()
camera_data.type='ORTHO'; camera_data.ortho_scale=3.4
scene.camera=camera
for name,at,power,size in [('large warm key',(-3,-5,7),500,5),('soft frontal fill',(3,-4,2),120,5),('warm rim',(2,2,5),350,3)]:
    light_data=bpy.data.lights.new(name,'AREA'); light_data.energy=power; light_data.shape='DISK'; light_data.size=size
    light=bpy.data.objects.new(name,light_data); bpy.context.collection.objects.link(light); light.location=at
    light.rotation_euler=(Vector((0,0,1.2))-light.location).to_track_quat('-Z','Y').to_euler()

bpy.ops.wm.save_as_mainfile(filepath=str(EVIDENCE/'bandit-cat.blend'))
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.context.scene.objects:
    if obj.type in {'MESH','EMPTY','ARMATURE'}: obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',use_selection=True,export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_extras=True)
scene.render.filepath=str(EVIDENCE/'sculpt-front.png')
bpy.ops.render.render(write_still=True)
print('BANDIT_CAT_EXPORTED',str(OUT),OUT.stat().st_size)
