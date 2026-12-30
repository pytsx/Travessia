// Integer cells and shared edges are the persistent authoring format. Every
// visual and obstacle is compiled by the existing metric architecture catalogue.
import {planArchitecture,buildArchitecture} from './architecture.js'

const require=(ok,message='Planta inválida')=>{if(!ok)throw RangeError(message)}
const edge=k=>['wall','door','window'].includes(k)
const tile=(x,z,l)=>[l,x,z].join('/')
const id=({kind,x,z,level,turn})=>tile(x,z,level)+'/'+(edge(kind)?'edge'+turn:kind)
const step=q=>[[1,0],[0,-1],[-1,0],[0,1]][q]
const neighbours=(x,z,l)=>[tile(x+1,z,l),tile(x,z-1,l),tile(x-1,z,l),tile(x,z+1,l)]
const sides=(x,z,level)=>[[x,z,0],[x+1,z,1],[x,z+1,0],[x,z,1]]
 .map(([x,z,turn])=>id({x,z,turn,kind:'wall',level}))
const bounds=n=>Number.isSafeInteger(n)&&Math.abs(n)<1000000
const finite=n=>Number.isFinite(n)&&Math.abs(n)<100000
const requireSupport=b=>require(b,'Falta apoio ou existe uma peça dependente')

export function createFloorPlan({grid=1.5,storey=2.4,seed=0}={}){
 return readFloorPlan({version:1,grid,storey,seed,parts:[]})
}

function structure(doc){
 const pieces=new Map(),floors=new Map(),roofs=new Map(),stairs=new Set(),supported=new Set()
 for(const p of doc.parts){
  const {x,z,level:l,turn:q,kind:k,deck,base}=p,key=tile(x,z,l)
  require(Object.keys(p).every(a=>['kind','level','x','z','turn','deck','base'].includes(a)))
  require(bounds(x)&&bounds(z)&&Number.isInteger(l)&&l>=0&&l<=7&&
   Number.isInteger(q)&&q>=0&&q<=(k==='stairs'?3:edge(k)||k==='roof'?1:0))
  require(!pieces.has(id(p)),'Encaixe ocupado')
  pieces.set(id(p),p)
  if(k==='floor'){
   require(finite(deck)&&finite(base)&&deck-base>=.09999&&deck-base<=1.5)
   if(l)require(Math.abs(deck-base-.1)<1e-6)
   floors.set(key,p)
  }else{
   require(!('base' in p||'deck' in p)&&(edge(k)||k==='stairs'||k==='roof'))
   if(k==='roof')roofs.set(key,p)
  }
 }
 for(const [key,{x,z,level:l,deck}] of floors){
  if(l){
   const below=floors.get(tile(x,z,l-1))
   requireSupport(below&&Math.abs(deck-below.deck-doc.storey)<1e-6)
  }
  for(const n of neighbours(x,z,l))if(floors.has(n))
   require(Math.abs(floors.get(n).deck-deck)<1e-6,'Pisos em cotas diferentes')
  if(sides(x,z,l).some(k=>pieces.has(k)))supported.add(key)
 }
 // Continuous decks can span a room. No floating island may carry a roof
 // or another storey after removal of its last load-bearing edge.
 const queue=[...supported]
 for(const key of queue){
  const {x,z,level:l}=floors.get(key)
  for(const n of neighbours(x,z,l))if(floors.has(n)&&!supported.has(n)){
   supported.add(n)
   queue.push(n)
  }
 }
 for(const [key,p] of floors)if(p.level)requireSupport(supported.has(tile(p.x,p.z,p.level-1)))
 for(const p of doc.parts){
  const {x,z,level:l,turn:q,kind:k}=p,key=tile(x,z,l)
  if(edge(k))requireSupport(floors.has(key)||floors.has(tile(x-q,z-(1-q),l)))
  if(k==='roof'){
   requireSupport(supported.has(key))
   require(!floors.has(tile(x,z,l+1)),'Já há um pavimento superior')
  }
  if(k==='stairs'){
   const [dx,dz]=step(q)
   const cross=sides(x,z,l)[[1,0,3,2][q]]
   require(!pieces.has(cross),'Uma parede atravessa a escada')
   for(const [a,b] of [[x,z],[x+dx,z+dz]]){
    const t=tile(a,b,l)
    requireSupport(floors.has(t))
    require(!stairs.has(t)&&!roofs.has(t)&&!floors.has(tile(a,b,l+1)),'Reserve o vão da escada')
    stairs.add(t)
   }
  }
 }
 return {pieces,floors}
}

export function readFloorPlan(input){
 const {version,grid,storey,parts,seed}=input
 require(version===1&&finite(grid)&&grid>=1.5&&grid<=4&&finite(storey)&&storey>=2.15&&storey<=3.2&&
  Number.isInteger(seed)&&seed>=0&&seed<=4294967295&&Array.isArray(parts)&&parts.length<=4096)
 const doc={version,grid,storey,seed,parts:Object.freeze(parts.map(p=>Object.freeze({...p})))}
 structure(doc)
 return Object.freeze(doc)
}

// A floor slab and its plinth are one removable unit. Store sampled support
// elevations, never regenerated meshes or transient collider handles.
// Share a junction's thickness between incident edges, rather than
// shortening every edge on one axis. Straight runs keep the whole grid
// interval. At a corner/T/crossing, prefer the through axis, then X. An
// endpoint on the owner axis extends to fill the joint's outer half;
// other endpoints meet its face. Both geometry and collider use this
// one interval; no overlapping wall boxes or centimetre-wide seams.
const thickness=.1
function edgeFloor(p,floors){
 const {x,z,level:l,turn:q}=p
 return floors.get(tile(x,z,l))??floors.get(tile(x-q,z-(1-q),l))
}
function wallEnds(p,floors,pieces){
 const {x,z,level,turn:q}=p,deck=edgeFloor(p,floors).deck
 const exists=(x,z,turn)=>{
  const other=pieces.get(id({x,z,level,turn,kind:'wall'}))
  return !!other&&Math.abs(edgeFloor(other,floors).deck-deck)<1e-6
 }
 const end=high=>{
  const nx=x+high*(1-q),nz=z+high*q
  const along=exists(x+(high?1:-1)*(1-q),z+(high?1:-1)*q,q)
  const crossA=exists(nx,nz,1-q)
  const crossB=exists(nx-q,nz-(1-q),1-q)
  if(!crossA&&!crossB)return 0
  const crossThrough=crossA&&crossB
  const owns=(along&&!crossThrough)||(along===crossThrough&&q===0)
  return owns?(along?0:thickness/2):-thickness/2
 }
 return [end(0),end(1)]
}

function compile(doc,p,floors,pieces,group){
 const {grid:g,storey:h,seed}=doc,{kind:k,level:l,turn:q,x,z}=p
 const floor=edgeFloor(p,floors)
 let cx=(x+.5)*g,cz=(z+.5)*g
 const y=floor.deck,elements=[]
 function add(kind,size,dy=0,options={}){
  elements.push({kind,id:'part-'+elements.length,at:[0,dy,0],turn:q,size,...options})
 }
 if(k==='floor'){
  const height=y-p.base
  if(height>.14)add('wall',[g,height-.1,g],-height,{bind:{wall:'stone'}})
  const depth=height>.14?.1:height
  add(k,[g,depth,g],-depth,{bind:{stone:'wood'},count:4})
 }else if(edge(k)){
  if(q)cx-=g/2
  else cz-=g/2
  const [low,high]=wallEnds(p,floors,pieces)
  const shift=(high-low)/2
  // Keep the original cell centre authoritative for door treads and
  // streaming. Offset only the aligned wall/opening itself.
  add(k,[g+low+high,h-.1,thickness],0,{at:[q?0:shift,0,q?shift:0],...(k==='door'?{open:true}:{})})
  // A level platform on uneven ground can exceed the ordinary walking
  // step at the entrance. Give an exterior door real catalogue treads.
  if(k==='door'&&!l&&y-floor.base>.40){
   const positive=floors.has(tile(x,z,l)),negative=floors.has(tile(x-q,z-(1-q),l))
   if(positive!==negative){
    const rise=y-floor.base-.08,steps=Math.ceil(rise/.26)
    for(let i=1;i<steps;i++){
     const depth=.5,offset=(positive?-1:1)*(i-.5)*depth
     add('floor',[g-.26,y-floor.base-rise*i/steps,depth],-y+floor.base,
       {at:[q?offset:0,floor.base-y,q?0:offset],bind:{stone:'wood'}})
    }
   }
  }
 }else if(k==='stairs'){
  const [dx,dz]=step(q)
  cx+=dx*g/2
  cz+=dz*g/2
  add(k,[2*g,h,g-.18],0,{count:Math.ceil(h/.21)})
 }else add(k,[g,.46,g],h-.1,{count:4})
 const source={version:1,seed,elements}
 const key=id(p),plan=planArchitecture(source)
 const colliders=plan.colliders.map(c=>({...c,id:'plan/'+key+'/'+c.id,
  x:cx+c.x,y:y+c.y,z:cz+c.z,bottom:y+c.bottom,top:y+c.top}))
 return {key,kind:k,x:cx,y,z:cz,level:l,source,colliders,triangles:plan.triangles,
  instantiate(options){
   const building=buildArchitecture(source,{...options,section:{group,level:l,kind:k,storey:h}})
   building.root.position.set(cx,y,cz)
   return building
  }}
}

export function compileFloorPlan(doc){
 const {floors,pieces}=structure(doc)
 // One visual building per edge-connected ground footprint. Keep islands
 // independent even when they share a document, chunk or material. Every
 // upper slab has a corresponding ground tile by the support invariant.
 const groups=new Map()
 for(const [key,p] of floors)if(!p.level&&!groups.has(key)){
  const group=Symbol(),queue=[key]
  groups.set(key,group)
  for(const cell of queue){
   const {x,z}=floors.get(cell)
   for(const n of neighbours(x,z,0))if(floors.has(n)&&!groups.has(n)){
    groups.set(n,group)
    queue.push(n)
   }
  }
 }
 return doc.parts.map(p=>{
  const {x,z,level,turn}=p
  const support=floors.get(tile(x,z,level))??floors.get(tile(x-turn,z-(1-turn),level))
  return compile(doc,p,floors,pieces,groups.get(tile(support.x,support.z,0)))
 })
}

export function floorOccupies(doc,{x,z},halfX=0,halfZ=halfX){
 const g=doc.grid
 return doc.parts.some(p=>p.kind==='floor'&&!p.level&&
  Math.abs(x-(p.x+.5)*g)<halfX+g/2&&Math.abs(z-(p.z+.5)*g)<halfZ+g/2)
}

export function snapFloorPlan(doc,{kind,from,to=from,turn=0,level=0}){
 const g=doc.grid
 require([from.x,from.z,to.x,to.z].every(finite)&&Number.isInteger(turn)&&turn>=0&&turn<=3)
 const point=p=>[Math.floor(p.x/g),Math.floor(p.z/g)]
 const [a,b]=point(from),[c,d]=point(to)
 require(Math.abs(a-c)<12&&Math.abs(b-d)<12,'Traço muito longo')
 const steps=[]
 const put=(kind,x,z,turn=0)=>steps.push({kind,x,z,level,turn})
 if(edge(kind)){
  const q=turn%2
  const x=q?Math.round(from.x/g):Math.min(a,c),z=q?Math.min(b,d):Math.round(from.z/g)
  for(let i=0;i<=(q?Math.abs(d-b):Math.abs(c-a));i++)put(kind,x+i*(1-q),z+i*q,q)
 }else if(kind==='room'||kind==='floor'){
  const left=Math.min(a,c),right=Math.max(a,c),back=Math.min(b,d),front=Math.max(b,d)
  for(let x=left;x<=right;x++)for(let z=back;z<=front;z++){
   put('floor',x,z)
   if(kind==='room'){
    if(x===left)put('wall',x,z,1)
    if(x===right)put('wall',x+1,z,1)
    if(z===back)put(x===left?'window':'wall',x,z)
    if(z===front)put(x===left?'door':'wall',x,z+1)
    put('roof',x,z,turn%2)
   }
  }
 }else put(kind,a,b,kind==='stairs'?turn:turn%2)
 return steps
}

function ground(doc,p,environment){
 const heights=[]
 for(const i of [0,.5,1])for(const j of [0,.5,1]){
  const h=environment.height((p.x+i)*doc.grid,(p.z+j)*doc.grid)
  require(finite(h),'Terreno indisponível')
  heights.push(h)
 }
 return {low:Math.min(...heights),high:Math.max(...heights)}
}

function revise(doc,command,env){
 const {pieces,floors}=structure(doc),steps=snapFloorPlan(doc,command)
 if(command.kind==='erase'){
  const p=steps[0],key=command.key
  require(pieces.has(key)&&pieces.get(key).level===p.level,'Aponte para uma peça')
  pieces.delete(key)
 }else{
  const supports=new Map(),adjacent=new Set()
  let high=-Infinity
  for(const p of steps)if(p.kind==='floor'&&!p.level){
   const sample=ground(doc,p,env)
   supports.set(p,sample)
   high=Math.max(sample.high,high)
   for(const n of neighbours(p.x,p.z,0))if(floors.has(n))adjacent.add(floors.get(n).deck)
  }
  const datum=adjacent.size?[...adjacent][0]:high+.1
  for(const p of steps){
   const key=id(p),old=pieces.get(key)
   require(!old||edge(p.kind)&&p.kind!==old.kind&&command.kind!=='room','Encaixe ocupado')
   if(p.kind==='floor'){
    if(p.level){
     const lower=floors.get(tile(p.x,p.z,p.level-1))
     requireSupport(lower)
     p.deck=lower.deck+doc.storey
     p.base=p.deck-.1
    }else{
     const sample=supports.get(p)
     require(datum>=sample.high+.035&&datum-sample.low<1.4,'Desnível excessivo')
     p.deck=datum
     p.base=sample.low-.08
    }
   }
   pieces.set(key,p)
  }
 }
 return readFloorPlan({...doc,parts:[...pieces.values()]})
}

// Check a streamed foundation from the same collision surface used at placement.
export function verifyFoundation(doc,p,env){
 require(p.kind==='floor'&&!p.level)
 const {low,high}=ground(doc,p,env)
 require(p.base<=low&&p.deck>=high+.025&&low-p.base<.2,'O apoio mudou')
}

// Pure history. A host can commit the returned session with its resource,
// physics and save transaction or discard it without touching either stack.
export function floorSession(doc=createFloorPlan()){
 return {doc:readFloorPlan(doc),past:[],future:[]}
}
export function editFloorPlan(session,command,env){
 const {doc,past,future}=session
 const undo=command.kind==='undo',redo=command.kind==='redo'
 const next=undo?past.at(-1):redo?future.at(-1):revise(doc,command,env)
 require(next,'Histórico vazio')
 const before=structure(doc),after=structure(next)
 const changed=(a,b)=>[...a.pieces].filter(([k,p])=>JSON.stringify(b.pieces.get(k))!==JSON.stringify(p))
 const removed=changed(before,after).map(([,p])=>compile(doc,p,before.floors,before.pieces))
 const added=changed(after,before).map(([,p])=>{
  if(!p.level&&p.kind==='floor')verifyFoundation(next,p,env)
  return compile(next,p,after.floors,after.pieces)
 })
 // A topology change can also alter the metric ends of existing edges.
 // Keep these separate from resource transactions; revalidate expanded
 // geometry with the same host permit before committing.
 const updated=[]
 for(const [key,p] of after.pieces){
  const old=before.pieces.get(key)
  if(!edge(p.kind)||JSON.stringify(old)!==JSON.stringify(p))continue
  const previous=wallEnds(old,before.floors,before.pieces),current=wallEnds(p,after.floors,after.pieces)
  if(previous.every((v,i)=>v===current[i]))continue
  const part=compile(next,p,after.floors,after.pieces)
  if(current.some((v,i)=>v>previous[i]))env.permit?.(part,false)
  updated.push(part)
 }
 for(const part of [...added,...removed])env.permit?.(part,removed.includes(part))
 return {added,removed,updated,session:{doc:next,
  past:undo?past.slice(0,-1):[...past.slice(-31),doc],
  future:undo?[...future,doc]:redo?future.slice(0,-1):[]}}
}
