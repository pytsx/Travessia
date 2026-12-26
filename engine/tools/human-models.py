"""Offline MakeHuman CC0 mesh compiler. Requires NumPy and SciPy.
Input: pinned MakeHuman checkout in .cache/human/mh; existing Travessia
peregrino/peregrina rig archives (no mesh data from them is copied).
Output: two complete, fitted human meshes with normalized four-joint skinning.
"""
import gzip
import json
from collections import defaultdict
from pathlib import Path
import numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.spatial.transform import Rotation

root = Path('.cache/human/mh/makehuman/data')
assets = Path('engine/assets')
points, faces = [], []
group = ''
for line in (root/'3dobjs/base.obj').read_text().splitlines():
    a = line.split()
    if not a:
        continue
    if a[0] == 'v':
        points.append(list(map(float, a[1:4])))
    elif a[0] == 'g':
        group = a[1]
    elif a[0] == 'f' and group == 'body':
        v = [int(x.split('/')[0])-1 for x in a[1:]]
        faces.extend([v[0],v[i],v[i+1]] for i in range(1,len(v)-1))
base = np.asarray(points)
faces = np.asarray(faces)
skel = json.loads((root/'rigs/default.mhskel').read_text())
weights = json.loads((root/'rigs/default_weights.mhw').read_text())['weights']
used = sorted(set(faces.ravel()))
for gender, old, new, cut in [
    ('male','peregrino','humano-m','1.56'),
    ('female','peregrina','humano-f','1.52'),
]:
    p = base.copy()
    # Adult macro shapes published by the project; keep body mass neutral.
    for line in (root/f'targets/macrodetails/caucasian-{gender}-young.target').read_text().splitlines():
        a=line.split()
        if len(a)==4:
            try: p[int(a[0])] += np.array(list(map(float,a[1:])))
            except ValueError: pass
    p *= .1
    p[:,1] -= p[used,1].min()
    rig = json.load(gzip.open(assets/(old+'.gz')))['rig']
    world = {}
    rotations = {}
    for n,k,pos,q in rig:
        q=Rotation.from_quat(q);pos=np.array(pos)
        if k>=0:
            parent=rig[k][0]
            pos=world[parent]+rotations[parent].apply(pos)
            q=rotations[parent]*q
        world[n]=pos
        rotations[n]=q
    def joint(name, end='head'):
        return p[skel['joints'][skel['bones'][name][end]]].mean(0)
    # Sparse anatomical landmarks in rest space. Smooth radial-basis warp
    # avoids seams between independently retargeted body segments.
    src, dst = [], []
    def anchor(a,b):
        src.append(a);dst.append(b)
    for a,b in [('spine05','pelvis'),('spine03','spine_01'),('spine02','spine_02'),
                ('spine01','spine_03'),('neck01','neck_01'),('head','Head')]:
        point=joint(a)
        anchor(point,world[b])
        # Preserve transverse volumes across the torso, neck and skull.
        radius=.075 if a in ('head','neck01') else .135
        for direction in [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]]:
            offset=np.array(direction)*radius
            anchor(point+offset,world[b]+offset)
    anchor(joint('head','tail'),world['Head']+np.array([0,.20,0]))
    for side in ['L','R']:
        s=side.lower()
        for a,b in [('upperleg01','thigh'),('lowerleg01','calf'),('foot','foot'),
                    ('clavicle','clavicle'),('upperarm01','upperarm'),('lowerarm01','lowerarm'),('wrist','hand')]:
            anchor(joint(a+'.'+side),world[b+'_'+s])
        anchor(joint('toe1-1.'+side),world['ball_'+s]+np.array([(.023 if side=='R' else -.023),0,0]))
        # All five finger chains, including their terminal joint.
        for f,n in [(1,'thumb'),(2,'index'),(3,'middle'),(4,'ring'),(5,'pinky')]:
            for i in [1,2,3]:
                a=f'finger{f}-{i}.{side}'
                anchor(joint(a),world[f'{n}_0{i}_{s}'])
            anchor(joint(a,'tail'),world[f'{n}_04_leaf_{s}'])
    warp=RBFInterpolator(np.asarray(src),np.asarray(dst),kernel='thin_plate_spline',smoothing=0.000001)
    fitted=warp(p)
    # Preserve a sole on the common ground plane rather than warping the floor.
    for side in [-1,1]:
        foot=(p[:,0]*side>0)&(p[:,1]<.18)
        side_name='L' if side>0 else 'R'
        ankle=joint('foot.'+side_name)[1]
        height=world['foot_'+side_name.lower()][1]
        gain=np.clip((.18-p[foot,1])/(.18-ankle),0,1)
        fitted[foot,1]=fitted[foot,1]*(1-gain)+p[foot,1]*height/ankle*gain
    def mapbone(n):
        a,_,side=n.partition('.')
        s=side.lower()
        m={'pelvis':'pelvis','root':'pelvis','spine05':'pelvis','spine04':'pelvis','spine03':'spine_01','spine02':'spine_02','spine01':'spine_03','neck01':'neck_01','neck02':'neck_01','neck03':'Head','head':'Head','breast':'spine_03'}
        if a in m:return m[a]
        if a.startswith('finger'):
            f,i=map(int,a[6:].split('-'))
            return f'{["thumb","index","middle","ring","pinky"][f-1]}_0{i}_{s}'
        if a.startswith('metacarpal'):return 'hand_'+s
        for prefix,b in [('clavicle','clavicle'),('shoulder','clavicle'),('upperarm','upperarm'),('lowerarm','lowerarm'),('wrist','hand'),('upperleg','thigh'),('lowerleg','calf'),('foot','foot'),('toe','ball')]:
            if a.startswith(prefix):return b+'_'+s
        return 'Head'
    lookup={v[0]:i for i,v in enumerate(rig)}
    byvertex=defaultdict(lambda:defaultdict(float))
    for bone,ws in weights.items():
        target=lookup[mapbone(bone)]
        for i,w in ws:byvertex[i][target]+=w
    js=[]; ws=[]
    for i in used:
        influence=sorted(byvertex[i].items(),key=lambda x:-x[1])[:4]
        if not influence:raise ValueError(f'Unweighted vertex: {i}')
        total=sum(w for _,w in influence)
        js.extend([j for j,_ in influence]+[0]*(4-len(influence)))
        ws.extend([w/total for _,w in influence]+[0]*(4-len(influence)))
    remap={v:i for i,v in enumerate(used)}
    def rounded(x):return np.round(x,5).ravel().tolist()
    eyes=[rounded(warp(joint('eye.'+s).reshape(1,3))) for s in ['L','R']]
    out=dict(rig=rig,points=rounded(fitted[used]),joints=js,weights=rounded(ws),
             indices=[remap[x] for x in faces.ravel()],headCut=float(cut),eyes=eyes)
    raw=json.dumps(out,separators=(',',':')).encode()
    (assets/(new+'.gz')).write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
    print(new,len(used),len(faces),fitted[used].min(0),fitted[used].max(0),eyes)
