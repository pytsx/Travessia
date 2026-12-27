#!/usr/bin/env python3
"""Original modular model content + a Studio v1 document. No runtime code.
All meshes generated from simple authored dimensions, no external assets."""
import base64, json, math, random, struct
from pathlib import Path

OUT=Path(__file__).parent
MATERIALS={
 'shell':([.64,.68,.69,1],.22,.57,None),
 'dark':([.065,.085,.10,1],.22,.63,None),
 'orange':([.94,.36,.055,1],.16,.46,None),
 'panel':([.055,.16,.25,1],.45,.34,None),
 'window':([.045,.13,.19,1],.34,.27,None),
 'trim':([.21,.28,.31,1],.65,.42,None),
 'lamp':([.96,.58,.14,1],.05,.38,[.7,.28,.035]),
 'cyan':([.18,.72,.87,1],.05,.38,[.035,.24,.32]),
}
# Signed face lists point outwards. Each box is original authored geometry.
FACES=[
 ((1,0,0),[(1,-1,-1),(1,1,-1),(1,1,1),(1,-1,1)]),
 ((-1,0,0),[(-1,-1,1),(-1,1,1),(-1,1,-1),(-1,-1,-1)]),
 ((0,1,0),[(-1,1,-1),(-1,1,1),(1,1,1),(1,1,-1)]),
 ((0,-1,0),[(-1,-1,1),(-1,-1,-1),(1,-1,-1),(1,-1,1)]),
 ((0,0,1),[(1,-1,1),(1,1,1),(-1,1,1),(-1,-1,1)]),
 ((0,0,-1),[(-1,-1,-1),(-1,1,-1),(1,1,-1),(1,-1,-1)]),
]
class Model:
 def __init__(self,name): self.name=name; self.parts={}
 def box(self,mat,c,s,rx=0,ry=0,rz=0):
  out=self.parts.setdefault(mat,[[],[]])
  def rotate(p):
   x,y,z=p
   y,z=y*math.cos(rx)-z*math.sin(rx),y*math.sin(rx)+z*math.cos(rx)
   x,z=x*math.cos(ry)+z*math.sin(ry),-x*math.sin(ry)+z*math.cos(ry)
   x,y=x*math.cos(rz)-y*math.sin(rz),x*math.sin(rz)+y*math.cos(rz)
   return x,y,z
  for normal,verts in FACES:
   n=rotate(normal)
   for i in (0,1,2,0,2,3):
    p=rotate(tuple(verts[i][j]*s[j]/2 for j in range(3)))
    out[0].extend(p[j]+c[j] for j in range(3));out[1].extend(n)
  return self
 def glb(self,collider=None):
  mats=[];views=[];acc=[];primitives=[];payload=bytearray()
  def accessor(values,position=False):
   start=len(payload);payload.extend(struct.pack('<'+'f'*len(values),*values))
   vi=len(views);views.append({'buffer':0,'byteOffset':start,'byteLength':len(values)*4,'target':34962})
   a={'bufferView':vi,'componentType':5126,'count':len(values)//3,'type':'VEC3'}
   if position:
    a['min']=[min(values[i::3]) for i in range(3)];a['max']=[max(values[i::3]) for i in range(3)]
   ai=len(acc);acc.append(a);return ai
  for mat,(pos,nor) in self.parts.items():
   color,metal,rough,emit=MATERIALS[mat]
   m={'name':mat,'pbrMetallicRoughness':{'baseColorFactor':color,'metallicFactor':metal,'roughnessFactor':rough}}
   if emit:m['emissiveFactor']=emit
   mi=len(mats);mats.append(m)
   primitives.append({'attributes':{'POSITION':accessor(pos,True),'NORMAL':accessor(nor)},'material':mi})
  asset={'version':'2.0','generator':'Travessia Estacao 07 original modular assets'}
  if collider:asset['extras']={'travessia':{'collider':collider}}
  doc={'asset':asset,'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':self.name,'mesh':0}],
       'meshes':[{'name':self.name,'primitives':primitives}],'materials':mats,'buffers':[{'byteLength':len(payload)}],
       'bufferViews':views,'accessors':acc}
  raw=json.dumps(doc,separators=(',',':')).encode();raw+=b' '*((-len(raw))%4)
  payload+=bytes((-len(payload))%4)
  return struct.pack('<III',0x46546c67,2,12+8+len(raw)+8+len(payload))+struct.pack('<II',len(raw),0x4E4F534A)+raw+struct.pack('<II',len(payload),0x004E4942)+payload

# Travessia normalizes imported GLBs to unit maximum dimension. Authored
# colliders are normalized to the same units with the base at zero.
hab=Model('Modulo habitacional S07')
hab.box('dark',(0,.14,0),(3.2,.28,1.95)).box('shell',(0,1.31,0),(3.1,2.12,1.9))
hab.box('trim',(0,2.42,0),(3.2,.17,1.95))
for x in (-1.48,1.48):
 hab.box('orange',(x,1.36,0),(.12,2.0,1.96))
for x in (-.85,.75):
 hab.box('dark',(x,1.58,1.0),(.85,.72,.055)).box('window',(x,1.58,1.035),(.72,.58,.035))
 hab.box('trim',(x,1.58,1.06),(.045,.58,.02))
hab.box('orange',(0,.75,1.005),(3.0,.16,.04))
hab.box('dark',(.0,1.28,-.965),(.7,1.65,.08)).box('trim',(0,1.28,-1.016),(.60,1.55,.035))
hab.box('window',(0,1.66,-1.04),(.35,.43,.025))
hab.box('trim',(.23,1.1,-1.08),(.045,.19,.045))
hab.box('dark',(1.04,2.59,-.33),(.62,.20,.48))
for x in (-.98,-.40):hab.box('trim',(x,2.59,.33),(.43,.18,.34))
hab.box('lamp',(0,2.09,-1.06),(.23,.08,.045))
radio=Model('Retransmissor S07')
radio.box('dark',(0,.14,0),(.85,.28,.70)).box('shell',(0,.60,0),(.66,.72,.56)).box('orange',(0,.71,.30),(.57,.12,.055))
radio.box('window',(0,.85,.31),(.36,.20,.03)).box('cyan',(-.18,.49,.31),(.075,.075,.025)).box('lamp',(.18,.49,.31),(.075,.075,.025))
for x in (-.13,.13):radio.box('trim',(x,1.74,0),(.055,2.28,.055))
for y in (1.05,1.52,2.0,2.48):radio.box('trim',(0,y,0),(.26,.045,.065))
for x in (-.13,.13):
 for y in (1.30,1.78,2.25):
  radio.box('trim',(0,y,0),(.047,.52,.05),rz=(.44 if x<0 else -.44))
radio.box('orange',(0,2.94,0),(.11,.21,.11)).box('lamp',(0,3.09,0),(.14,.12,.14))
radio.box('dark',(0,2.61,0),(.75,.06,.12))
panel=Model('Matriz solar S07')
panel.box('dark',(0,.055,0),(1.72,.11,1.1))
for x in (-.61,.61):
 panel.box('trim',(x,.53,-.12),(.10,.96,.10));panel.box('trim',(x,.27,.45),(.11,.42,.11))
panel.box('trim',(0,.89,0),(1.82,.10,1.32),rx=-.34)
for x in (-.62,0,.62):
 for z in (-.39,.0,.39):
  panel.box('panel',(x,.955+z*math.sin(-.34),z*math.cos(.34)),(.575,.035,.37),rx=-.34)
for x in (-.90,.90):panel.box('orange',(x,.87,0),(.06,.09,1.32),rx=-.34)
beacon=Model('Baliza do pouso S07')
beacon.box('dark',(0,.08,0),(.45,.16,.45)).box('orange',(0,.31,0),(.22,.34,.22))
beacon.box('trim',(0,.57,0),(.09,.42,.09)).box('cyan',(0,.82,0),(.25,.13,.25)).box('dark',(0,.91,0),(.28,.05,.28))
models={
 'glb-1':hab.glb({'shape':'box','halfX':.5,'halfZ':.31,'height':.84}),
 'glb-2':radio.glb({'shape':'box','halfX':.135,'halfZ':.12,'height':1}),
 'glb-3':panel.glb({'shape':'box','halfX':.49,'halfZ':.37,'height':.58}),
 'glb-4':beacon.glb({'shape':'cylinder','radius':.23,'height':1}),
}
entities=[]
def add(kind,x,z,scale=1,yaw=0,y=0,solid=True,**extra):
 e={'id':len(entities)+1,'kind':kind,'x':x,'z':z,'y':y,'scale':scale,'yaw':yaw,'solid':solid,**extra};entities.append(e);return e['id']
# A clear, gently sloped northbound mission lane. Objects use native physics.
cargo=add('block',-.62,10.15,1.08,dynamic=True)
switch=add('target',0,4.2,.88)
# Original station modules and readable radio/supply yard. The operation
# targets are native visible block/target, never a decorative GLB masquerade.
for x,z,yaw in [(-5.1,7.4,90),(-5.1,3.7,90),(5.5,1,270)]:
 add('glb',x,z,3,yaw,asset='glb-1')
add('glb',2.8,3.7,3,0,asset='glb-2')
for x,z in [(4.2,7.4),(6.9,7.4),(4.2,10.0),(6.9,10.0)]:
 add('glb',x,z,2.3,0,asset='glb-3')
# Helipad-like extraction area built from supported native platforms, not a
# fake trigger. Reach marker is the sole objective-owned completion.
for x,z in [(-3.6,-9),(3.6,-9),(-3.6,-5.4),(3.6,-5.4)]:
 add('platform',x,z,1.8,0,.05)
for x,z in [(-5.4,-10.7),(5.4,-10.7),(-5.4,-3.7),(5.4,-3.7)]:
 add('glb',x,z,.9,0,asset='glb-4')
# Station worker is a native humanoid action actor, not autonomous AI.
add('actor',-3.0,3.0,1.0,35,solid=True,model='woman',outfit='utility',action='idle')
for x,z in [(-7.8,8.5),(-7.8,6.5),(7.6,1.5),(8.9,1.5)]:
 add('block',x,z,.76,0,dynamic=False)
# Sparse rocky alpine vegetation intentionally off the traversable lane.
rng=random.Random(707)
for x,z in [(-10,11),(-12,3),(-11,-4),(-13,-10),(13,12),(14,5),(16,-2),(14,-10),(-21,17),(23,-16),(-18,-22),(19,20)]:
 add('vegetation',x,z,round(rng.uniform(1,2.1),2),rng.randrange(360),solid=False,asset='tree_small_02')
for i in range(25):
 side=-1 if i%2==0 else 1
 x=side*rng.uniform(8.6,28);z=rng.uniform(-27,26)
 if x>0 and 7<x<14 and -13<z<-2:continue
 add('vegetation',round(x,2),round(z,2),round(rng.uniform(.5,1.40),2),rng.randrange(360),solid=False,asset='rock_07' if i%3==0 else 'shrub_02')
for i in range(18):
 x=(-1 if i%2 else 1)*rng.uniform(3,27);z=rng.uniform(-27,26)
 if abs(x)<8 and -12<z<13 or x>0 and 7<x<14 and -13<z<-2:continue
 add('vegetation',round(x,2),round(z,2),round(rng.uniform(.6,1.1),2),rng.randrange(360),solid=False,asset='grass_bermuda_01')
doc={
 'version':1,'world':'travessia-studio','relief':'hills','seed':707,'amplitude':.36,'movementProfile':'explore','model':'woman',
 'playerSpawn':{'version':1,'x':0,'z':11.8,'yaw':0},
 'playProfile':{'version':1,'camera':{'distance':4.65,'response':8,'fov':62,'shoulder':.64,'startPOV':'third'},
 'feedback':{'motion':True,'contact':True},'input':{'lookSensitivity':.0024,'doubleTapMs':250}},
 'environment':{'mode':'outdoor','weather':'clear','hour':7.7,'ground':0x89908a,'hdr':True,
 'surface':'rocky','surfaceScale':4,'surfaceBump':.16},
 'terrainProfile':{'version':1,'size':[64,64],'margin':0,'resolution':128,'seed':707,'biome':'station-upland',
 'weather':'clear','hour':7.7,'relief':[{'amplitude':.36,'frequency':.075},{'amplitude':.12,'frequency':.19}],
 'paths':[{'from':[0,13],'to':[0,-11],'width':2.6}]},
 'water':{'x':12,'z':-7,'size':8,'depth':.25,'currentX':.12,'currentZ':0},
 'entities':entities,
 'operations':{'version':1,'id':'station07','targets':[
  {'id':'cargo','entityId':cargo,'actionId':'push','label':'Libere a via: empurre o suprimento (E)'},
  {'id':'radio','entityId':switch,'actionId':'checkpoint-switch','label':'Reative o retransmissor (E)'}],
  'markers':[{'id':'extract','x':0,'z':-7.2,'radius':1.3,'label':'Sinal recuperado: alcance a área de extração'}],
  'objectives':[{'id':'clear-route','kind':'interaction','targetId':'cargo','next':'restore-link'},
                {'id':'restore-link','kind':'interaction','targetId':'radio','next':'finish'},
                {'id':'finish','kind':'reach','markerId':'extract','next':None}],
  'initial':'clear-route'},
 'audio':{'version':1,'cues':[
  {'id':'wind','asset':'noise','category':'ambience','priority':1,'gain':.07,'rate':.65,'reference':8,'cutoff':650,'loop':True,'anchor':'world'},
  {'id':'cargo-chime','asset':'bell','category':'signal','priority':4,'gain':.28,'rate':.78,'reference':5,'cutoff':3500,'loop':False,'anchor':'world','offset':0,'duration':.7}],
  'emitters':[{'id':'station-ambience','cue':'wind','trigger':'zone','position':{'x':0,'y':1,'z':5},'radius':26},
   {'id':'supply-feedback','cue':'cargo-chime','trigger':'push','position':{'x':-.62,'y':.6,'z':10.15},'target':str(cargo)}]},
 'models':{name:base64.b64encode(data).decode() for name,data in models.items()}
}
(OUT/'estacao07.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('Generated',len(entities),'entities,',len(models),'original meshes and',len(doc['operations']['objectives']),'objectives')
