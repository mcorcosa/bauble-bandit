"""Offline PNG-only alpha audit. Standard library; never modifies source images."""
import json, struct, zlib, hashlib
from pathlib import Path
from collections import Counter

def decode(path):
    data=path.read_bytes()
    if data[:8]!=b"\x89PNG\r\n\x1a\n": raise ValueError("Not PNG: "+data[:16].hex())
    pos=8; compressed=bytearray()
    while pos<len(data):
        n=struct.unpack_from(">I",data,pos)[0]; kind=data[pos+4:pos+8]; payload=data[pos+8:pos+8+n];pos+=n+12
        if kind==b'IHDR': w,h,depth,color,_,_,interlace=struct.unpack('>IIBBBBB',payload)
        if kind==b'IDAT': compressed.extend(payload)
    if (depth,color,interlace)!=(8,6,0):raise ValueError('Unsupported PNG layout '+str((depth,color,interlace)))
    raw=zlib.decompress(compressed); stride=w*4; prior=bytearray(stride); pixels=bytearray(); offset=0
    for y in range(h):
        f=raw[offset];offset+=1; row=bytearray(raw[offset:offset+stride]);offset+=stride
        for x in range(stride):
            a=row[x-4] if x>=4 else 0; b=prior[x];c=prior[x-4] if x>=4 else 0
            if f==1: value=a
            elif f==2: value=b
            elif f==3: value=(a+b)//2
            elif f==4:
                guess=a+b-c;pa=abs(guess-a);pb=abs(guess-b);pc=abs(guess-c)
                value=a if pa<=pb and pa<=pc else b if pb<=pc else c
            elif f==0:continue
            else:raise ValueError('Bad PNG filter')
            row[x]=(row[x]+value)&255
        pixels.extend(row);prior=row
    return w,h,pixels

def audit(path):
    w,h,p=decode(path);alpha=Counter(p[3::4]);dark=[]; visible_dark=0; visible_dark_edge=0; any_alpha_dark=0; any_alpha_dark_edge=0; max_edge_alpha=0;dark_alpha_hist=Counter();transparent_black=0;edge_visible=0;edge_dark=0
    for i in range(w*h):
        r,g,b,a=p[4*i:4*i+4]; x=i%w;y=i//w;edge=x==0 or x==w-1 or y==0 or y==h-1
        if a==0 and r==g==b==0:transparent_black+=1
        if edge and a:edge_visible+=1;max_edge_alpha=max(max_edge_alpha,a)
        if a>0 and max(r,g,b)<=32:
            any_alpha_dark+=1;dark_alpha_hist[a]+=1
            if edge:any_alpha_dark_edge+=1
        if a>=16 and max(r,g,b)<=32:
            visible_dark+=1
            if edge:visible_dark_edge+=1
        if a>=250 and max(r,g,b)<=32:
            dark.append(i)
            if edge:edge_dark+=1
    # Four-connected near-opaque near-black components locate matte-like regions.
    remaining=set(dark);components=[]
    while remaining:
        first=remaining.pop();stack=[first];points=[first]
        while stack:
            i=stack.pop();x=i%w
            for j in ([i-1] if x else [])+([i+1] if x<w-1 else [])+[i-w,i+w]:
                if j in remaining:remaining.remove(j);stack.append(j);points.append(j)
        xs=[i%w for i in points];ys=[i//w for i in points]
        components.append({'pixels':len(points),'bbox':[min(xs),min(ys),max(xs),max(ys)]})
    return {'path':path.as_posix(),'format':'PNG RGBA8 noninterlaced','size':[w,h],'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),
      'alpha_range':[min(alpha),max(alpha)],'transparent':alpha[0],'partial':sum(n for a,n in alpha.items() if 0<a<255),'opaque':alpha[255],
      'corners_alpha':[p[4*i+3] for i in [0,w-1,(h-1)*w,w*h-1]],'edge_visible':edge_visible,'edge_near_opaque_dark':edge_dark,
      'dark_alpha_histogram':dict(sorted(dark_alpha_hist.items())),'dark_alpha_positive':any_alpha_dark,'dark_alpha_positive_edge':any_alpha_dark_edge,'dark_alpha_at_least_16':visible_dark,'dark_alpha_at_least_16_edge':visible_dark_edge,'max_edge_alpha':max_edge_alpha,'transparent_rgb_zero':transparent_black,'near_opaque_dark':len(dark),'largest_dark_components':sorted(components,key=lambda c:c['pixels'],reverse=True)[:5]}

paths=[Path('public/assets/warm-morning-v1/companion.png'),*sorted(Path('public/assets/soft-penguins-v1').glob('*.png')),*sorted(Path('public/assets/brand-pearl-ice-v1').glob('*.png')),Path('docs/art/warm-morning-v1/companion-source.png'),Path('docs/art/soft-penguins-v1/reserve/piece_grey.png')]
results=[]
for path in paths:
    try:results.append(audit(path))
    except Exception as e:results.append({'path':path.as_posix(),'error':str(e)})
output=Path('docs/handoffs/assets/2026-11-10-level-up-alpha-audit.json');output.parent.mkdir(parents=True,exist_ok=True)
output.write_text(json.dumps(results,indent=2),encoding='utf-8')
for r in results:
 print(r['path'],{k:r.get(k) for k in ['alpha_range','transparent','partial','opaque','corners_alpha','edge_visible','edge_near_opaque_dark','near_opaque_dark','dark_alpha_positive','dark_alpha_positive_edge','dark_alpha_at_least_16','dark_alpha_at_least_16_edge','max_edge_alpha','transparent_rgb_zero','error']})
