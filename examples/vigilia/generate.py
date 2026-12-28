#!/usr/bin/env python3
"""Original authored scene data. No browser/runtime code or external assets."""
import base64, json, math, random, struct
from pathlib import Path

# Original low-cost architectural lantern, authored in metres. The GLB
# is only decoration; the actual checkpoint target remains the native
# solid and authoritative interaction. Warm emissive glass is appearance,
# not a new light source or a fake mission event.
def lantern_glb():
    streams={}
    materials={
      'stone':{'pbrMetallicRoughness':{'baseColorFactor':[.22,.24,.20,1],'roughnessFactor':.91,'metallicFactor':0}},
      'bronze':{'pbrMetallicRoughness':{'baseColorFactor':[.19,.125,.075,1],'roughnessFactor':.46,'metallicFactor':.72}},
      'glass':{'pbrMetallicRoughness':{'baseColorFactor':[1,.54,.11,1],'roughnessFactor':.28,'metallicFactor':.08},'emissiveFactor':[.9,.34,.055]},
    }
    def tri(mat,a,b,c):
        ab=[b[i]-a[i] for i in range(3)];ac=[c[i]-a[i] for i in range(3)]
        n=(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])
        length=math.sqrt(sum(v*v for v in n))
        if length<1e-9:return
        pos,nor=streams.setdefault(mat,([],[]))
        pos.extend((*a,*b,*c));nor.extend(tuple(v/length for v in n)*3)
    def frustum(mat,y0,y1,r0,r1,n=8,x=0,z=0):
        def pt(y,r,i):
            t=2*math.pi*i/n
            return (x+r*math.cos(t),y,z+r*math.sin(t))
        for i in range(n):
            a,b,c,d=pt(y0,r0,i),pt(y0,r0,i+1),pt(y1,r1,i+1),pt(y1,r1,i)
            tri(mat,a,c,b);tri(mat,a,d,c)
            tri(mat,(x,y0,z),a,b);tri(mat,(x,y1,z),c,d)
    frustum('stone',0,.14,.27,.27)
    frustum('stone',.14,.3,.27,.2)
    frustum('bronze',.3,.44,.2,.095)
    frustum('bronze',.44,1.39,.06,.06)
    frustum('bronze',1.39,1.52,.075,.19)
    frustum('bronze',1.52,1.59,.21,.21)
    frustum('glass',1.59,1.98,.155,.12)
    for i in range(8):
        t=2*math.pi*i/8
        frustum('bronze',1.59,2.0,.014,.014,4,x=.157*math.cos(t),z=.157*math.sin(t))
    frustum('bronze',1.97,2.06,.22,.20)
    frustum('bronze',2.06,2.22,.20,.035)
    frustum('bronze',2.22,2.27,.043,.043)
    payload=bytearray();views=[];accessors=[];primitives=[];mats=[]
    def accessor(values,is_position=False):
        offset=len(payload)
        payload.extend(struct.pack('<'+'f'*len(values),*values))
        v=len(views);views.append({'buffer':0,'byteOffset':offset,'byteLength':len(values)*4,'target':34962})
        a={'bufferView':v,'componentType':5126,'count':len(values)//3,'type':'VEC3'}
        if is_position:
            a['min']=[min(values[i::3]) for i in range(3)]
            a['max']=[max(values[i::3]) for i in range(3)]
        idx=len(accessors);accessors.append(a);return idx
    for name,(pos,nor) in streams.items():
        mi=len(mats);mats.append({'name':name,**materials[name]})
        primitives.append({'attributes':{'POSITION':accessor(pos,True),'NORMAL':accessor(nor)},'material':mi})
    d={'asset':{'version':'2.0','generator':'Travessia Vigilia original landmark'},'scene':0,
       'scenes':[{'nodes':[0]}],'nodes':[{'name':'Lanterna de bronze do posto de vigia','mesh':0}],
       'meshes':[{'name':'lanterna-vigilia','primitives':primitives}],'materials':mats,
       'buffers':[{'byteLength':len(payload)}],'bufferViews':views,'accessors':accessors}
    raw=json.dumps(d,separators=(',',':')).encode();raw+=b' '*((-len(raw))%4)
    payload+=bytes((-len(payload))%4)
    return base64.b64encode(struct.pack('<III',0x46546c67,2,12+8+len(raw)+8+len(payload))+
      struct.pack('<II',len(raw),0x4E4F534A)+raw+struct.pack('<II',len(payload),0x004E4942)+payload).decode()

entities=[]
def add(kind,x,z,scale=1,yaw=0,solid=True,y=0,**extra):
    eid=len(entities)+1
    entities.append(dict(id=eid,kind=kind,x=x,z=z,y=y,scale=scale,yaw=yaw,solid=solid,**extra))
    return eid

# Open route along x=0; checkpoint to its right, observation point and
# a true architectural passage on the northbound path.
switch=add('target',1.15,14.5,.72)
guard=add('actor',-3,5.8,1,145,model='man',outfit='utility',action='idle')
# Side posts are real solids, never invisible progression gates.
posts=[add('block',x,z,.55,yaw) for x,z,yaw in [(-2.5,14.5,0),(2.65,8,20),(-2.65,8,-12),(-2.4,-12,0),(2.4,-12,0)]]
# Repeated warm bronze lantern silhouettes frame the three stations.
for x,z,yaw in [(2.25,14.6,0),(-2.35,4.6,0),(-2.8,-8.1,0),(2.8,-8.1,0)]:
    add('glb',x,z,1.85,yaw,False,asset='glb-1')
# Low landmark rocks and fern/wood clusters outside the playable route.
rng=random.Random(151)
for side in (-1,1):
    for z in (18,14,10,5,0,-5,-10,-15,-20):
        x=side*rng.uniform(5.5,13.5)
        if side==1 and abs(x-10)<4.2 and abs(z+3)<4.5: continue
        if side==-1 and abs(x+6)<3 and abs(z-4)<3: continue
        add('vegetation',round(x,2),z,round(rng.uniform(1.2,2.3),2),rng.randrange(360),False,asset='tree_small_02')
for i in range(28):
    side=(-1 if i%2 else 1)
    x=side*rng.uniform(4.0,26);z=rng.uniform(-25,25)
    if abs(x-10)<4.2 and abs(z+3)<4.5 or abs(x+6)<3 and abs(z-4)<3:continue
    add('vegetation',round(x,2),round(z,2),round(rng.uniform(.5,1.2),2),rng.randrange(360),False,asset='rock_07' if i%3==0 else 'shrub_02')
for i in range(15):
    x=(-1 if i%2 else 1)*rng.uniform(2.3,22);z=rng.uniform(-23,23)
    if abs(x-10)<4.2 and abs(z+3)<4.5 or abs(x+6)<3 and abs(z-4)<3:continue
    add('vegetation',round(x,2),round(z,2),round(rng.uniform(.5,.95),2),rng.randrange(360),False,asset='grass_bermuda_01')

# All construction parts are registered by the existing architecture engine.
# Oblique shelter at the side, distinct from the checkpoint and clear path.
def element(id,kind,size,at,**extra):
    return dict(id=id,kind=kind,size=size,at=at,**extra)
building={
  'version':1,'seed':151,
  'palette':{'stone':'#6f7468','wall':'#6b7064','wood':'#49382a','tile':'#655145','frame':'#675442','metal':'#777e76'},
  'elements':[
    element('arch','arch',[4.3,3.8,.5],[0,-.4,-8],count=14),
    element('shelter-base','floor',[4.2,.25,3.2],[-6,-.25,4]),
    element('shelter-back','wall',[4.0,2.5,.24],[-6,0,2.65]),
    element('shelter-left','column',[.32,2.5,.32],[-7.9,0,5.4],trim=True),
    element('shelter-right','column',[.32,2.5,.32],[-4.1,0,5.4],trim=True),
    element('shelter-roof','roof',[4.6,.7,3.6],[-6,2.5,4],count=5),
  ]
}
beh={
  'version':1,'id':'vigia','initial':'rest',
  'senses':{'range':7.5,'halfAngle':3.14,'memory':1.8,'capacity':4},'inputs':[],
  'states':[
    {'id':'rest','action':{'kind':'rest','capabilities':['idle']}},
    {'id':'observe','hold':18,'action':{'kind':'observe','capabilities':['interact']}}
  ],
  'transitions':[
    {'id':'seen','from':'rest','to':'observe','priority':5,'when':[{'fact':'mode','op':'eq','value':'track'}]},
    {'id':'gone','from':'observe','to':'rest','priority':1,'when':[{'fact':'mode','op':'eq','value':'idle'}]}
  ]
}
doc={
  'version':1,'world':'travessia-studio','relief':'hills','seed':151,'amplitude':.48,
  'movementProfile':'explore','model':'woman',
  'playerSpawn':{'version':1,'x':0,'z':18,'yaw':0},
  'playProfile':{'version':1,'camera':{'distance':4.65,'response':8,'fov':66,'shoulder':.64,'startPOV':'first'},'feedback':{'motion':True,'contact':True},'input':{'lookSensitivity':.0024,'doubleTapMs':250}},
  'environment':{'mode':'outdoor','weather':'fog','hour':5.75,'ground':0x899080,'hdr':True,'surface':'forest','surfaceFinish':'mapped','surfaceScale':5,'surfaceBump':.19},
  'terrainProfile':{'version':1,'size':[64,64],'margin':8,'resolution':160,'seed':151,'biome':'fog-watch','weather':'fog','hour':5.75,
    'relief':[{'amplitude':.36,'frequency':.075},{'amplitude':.12,'frequency':.19}],
    'paths':[{'from':[0,22],'to':[0,-18],'width':3.6}]},
  'water':{'x':10,'z':-3,'size':6,'depth':.24,'currentX':.08,'currentZ':0},
  'entities':entities,'models':{'glb-1':lantern_glb()},
  'building':{'recipe':building,'materials':{'stone':'wet-stone','wall':'wet-stone','wood':'old-wood','tile':'old-wood'}},
  'studioRecipes':{'version':1,'items':[
    {'kind':'surface','key':'wet-stone','data':{'version':1,'preset':'stone','color':'#58615a','accent':'#9faaa0','roughness':.74,'detail':{'version':1,'micro':1.35}}},
    {'kind':'surface','key':'old-wood','data':{'version':1,'preset':'wood','color':'#4d3328','accent':'#a48363','roughness':.88}},
    {'kind':'surface','key':'old-metal','data':{'version':1,'preset':'aged','color':'#596354','accent':'#b38a52','roughness':.72}},
    {'kind':'behavior','key':'watch','data':beh}
  ],'links':[
    {'key':'old-metal','target':switch,'anchor':'root','loop':False},
    {'key':'watch','target':guard,'anchor':'root','loop':False},
    *[{'key':'wet-stone','target':p,'anchor':'root','loop':False} for p in posts]
  ]},
  'hud':{'version':1,'widgets':[
    {'id':'title','kind':'title','source':'static','label':'Vigília · O Marco da Madrugada','anchor':'top-left'},
    {'id':'objective','kind':'title','source':'objective-title','label':'Objetivo atual','anchor':'top-left'},
    {'id':'progress','kind':'progress','source':'objective-progress','label':'Progresso','anchor':'top-right'},
    {'id':'controls','kind':'label','source':'static','label':'WASD mover · Shift correr · E interagir · Espaço saltar','anchor':'bottom-left'}
  ]},
  'operations':{'version':2,'id':'vigilia-madrugada','initial':'reactivate',
    'targets':[{'id':'signal','entityId':switch,'actionId':'checkpoint-switch','label':'Reative o marco de vigília (E)'}],
    'markers':[
      {'id':'watch-zone','x':0,'z':4,'radius':1.3,'label':'Permaneça no marco de observação por 2 s'},
      {'id':'exit-zone','x':0,'z':-13,'radius':1.8,'label':'Atravesse o arco e alcance a saída'}
    ],
    'objectives':[
      {'id':'reactivate','kind':'interaction','targetId':'signal','next':'observe'},
      {'id':'observe','kind':'hold','markerId':'watch-zone','durationTicks':120,'next':'extract'},
      {'id':'extract','kind':'reach','markerId':'exit-zone','next':None}
    ]},
  'audio':{'version':1,'cues':[
    {'id':'forest-wind','asset':'noise','category':'ambience','priority':1,'gain':.05,'rate':.58,'reference':8,'cutoff':550,'loop':True,'anchor':'world'}
  ],'emitters':[
    {'id':'forest-zone','cue':'forest-wind','trigger':'zone','position':{'x':0,'y':1.2,'z':2},'radius':28}
  ]}
}
path=Path(__file__).with_name('vigilia-marco-da-madrugada.json')
path.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'{len(entities)} entities, {len(building["elements"])} architecture elements, 3 objectives')
