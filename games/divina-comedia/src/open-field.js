import {clamp, finishSteps, noise, random, terrainGridSteps, wade} from '@travessia/engine'
import {wildProp} from './mundo.js'
import {authorForestCoverSteps} from './campaign-forest.js'
import {limit} from './relevo.js'

// Coordinates outside the canonical square are the neighbouring copies visible
// across a seam. Only the player, save keys and procedural seeds are canonical.
export const edge = limit * 100
export const span = edge * 2
export const tileSize = 80
export const origin = 5440
export const spawn = {x:0,z:5243}
export const wrap = v => v - span * Math.floor((v + edge) / span)
export const wrapZ = z => origin + wrap(z-origin)
export const nearbyCopy = (p, o) => ({...o, x:p.x + wrap(o.x-p.x), z:p.z + wrap(o.z-p.z)})
export const north = {x:0,z:-54,kind:'pass',direction:1}
export const east = {x:edge-16,z:spawn.z,kind:'pass',direction:-1}
export const arena = {x:0,z:north.z+20}
export const altar = {x:0,z:arena.z+10,kind:'altar'}
export const invocations = {1:'Tocar o sino de Caronte',3:'Romper o selo de gelo',6:'Chamar pelo próprio nome'}
export const schools = [
  {name:'Alba', gifts:['fire','heal'], sign:'das brasas'},
  {name:'Névoa', gifts:['ice','ward'], sign:'da geada'},
  {name:'Íris', gifts:['pull','bolt'], sign:'dos fios'},
  {name:'Nox', gifts:['gust','drain'], sign:'dos ventos'},
]
const smooth = t => {t=clamp(t,0,1);return t*t*(3-2*t)}
const mix = (a,b,k) => a+(b-a)*k
const hash = (seed,x,z) => seed ^ Math.imul(x,73856093) ^ Math.imul(z,19349663)
const homeSize = 160
export function forestHome(seed,x,z) {
  const a=Math.floor(x/homeSize), b=Math.floor(z/homeSize)
  const i=Math.floor(wrap(x)/homeSize), j=Math.floor(wrap(z)/homeSize)
  const rng=random(hash(seed,i,j))
  const school=schools[((i&1)+2*(j&1)+(seed&3))%4]
  return {kind:'hut',id:i+','+j,school,
    x:a*homeSize+68+Math.floor(rng()*25),z:b*homeSize+50+Math.floor(rng()*15)}
}


// The origin of the narrative remains at the authored gate. All coordinates,
// including the player's starting clearing, use this single river valley.
export const riverSpacing=400
const row=z=>Math.round(z/riverSpacing)*riverSpacing
const half=tileSize/2
const key=(x,z)=>Math.round(x/tileSize)+','+Math.round(z/tileSize)
const resourceKinds={tree:'wood',cypress:'wood',rock:'ore',ice:'ore',bush:'herb'}
const resource=(o,id)=>({...o,id,material:resourceKinds[o.kind]})

// Absolute simulation time advances across sleep and visits to other
// dimensions. Unloaded sectors keep just the planting record in the save.
export const maturity=(plant,time,day)=>clamp((time-plant.at)/day,0,1)
export function growTree(o,time,day){
  const age=maturity(o.plant,time,day)
  const scale=.09+.91*age
  if(o.scale===scale)return false
  o.scale=scale
  o.h=o.mature.h*scale
  o.r=o.mature.r*scale
  return true
}
export function addPlant(g,tile,plant,time){
  const {x,z}=nearbyCopy({x:tile.cx,z:tile.cz},plant)
  if(key(x,z)!==tile.id)return
  const rng=random(hash(g.seed,Math.round(plant.x*100),Math.round(plant.z*100)))
  const mature={r:.35+rng()*.23,h:8+rng()*5}
  const tree=resource({kind:g.field.spec.tree??'tree',x,z,y:tile.grid.height(x-tile.cx,z-tile.cz),
    spin:rng()*Math.PI*2,plant,mature,canonical:plant,leaf:true},plant.id)
  growTree(tree,time,g.field.spec.daySeconds)
  tile.props.push(tree);tile.nodes.push(tree)
  tile.version++
}
export function openField(base,seed,chapter) {
  const tiles=new Map(),queued=new Map(),forest=!!base.spec.tree
  const gateY=base.height(0,-43)
  // Crossfade the final reach into its opposite neighbour on both axes.
  const seam=x=>.5*smooth((Math.abs(x)-edge+96)/96)
  function across(x,fn){
    x=wrap(x)
    const k=seam(x)
    return k?mix(fn(x),fn(x-Math.sign(x)*span),k):fn(x)
  }
  const bends=noise(seed^0x40db25)
  function river(x,z=0){
    const offset=wrap(row(z))
    return across(x,u=>{
      const weight=smooth((Math.abs(u)-56)/220)
      // Preserve the ford and its banks exactly. Longer bends beyond it
      // change independently in each watershed, including across the seam.
      return base.river(u)+weight*(84*bends(u/270,offset/112)+22*bends(u/87,offset/147))
    })
  }
  const radius=x=>across(x,base.radius)
  const surface=x=>base.surface(wrap(x))*(1-smooth((Math.abs(wrap(x))-60)/90))
  const bank=(x,z)=>Math.abs(z-row(z)-river(x,z))-radius(x)
  const path=z=>{
    const v=wrap(z),d=Math.abs(v)
    if(d<44)return base.path(v)
    return smooth((d-44)/60)*(8*Math.sin(v*Math.PI*96/span)+3*Math.sin(v*Math.PI*272/span))
  }
  function valley(x,z){
    const d=Math.max(Math.abs(x),Math.abs(z))
    if(d<=48)return base.bed(x,z)
    const reach={bank:bank(x,z),lateral:x-path(z),level:surface(x),
      rise:clamp(base.crossing-(z-row(z)),-55,65)*(1-smooth((Math.abs(z-row(z))-70)/110))}
    const y=base.valleySample(x,z,reach)
    return d<56?mix(base.bed(x,z),y,smooth((d-48)/8)):y
  }
  function land(x,z){
    const k=seam(z)
    const y=across(x,u=>valley(u,z))
    return k?mix(y,across(x,u=>valley(u,z-Math.sign(z)*span)),k):y
  }
  const homes=new Map()
  function home(x,z){
    const id=Math.floor(x/homeSize)+','+Math.floor(z/homeSize)
    if(!homes.has(id)){
      const h=forestHome(seed,x,z)
      if(bank(h.x,h.z)<14)h.z+=32
      h.y=land(wrap(h.x),wrap(h.z))
      if(homes.size>64)homes.clear()
      homes.set(id,h)
    }
    return homes.get(id)
  }
  function sample(x,z){
    x=wrap(x);z=wrap(z)
    let y=land(x,z)
    if(forest){
      const hut=home(x,z),d=Math.hypot(x-hut.x,z-hut.z)
      if(d<14)y=mix(hut.y,y,smooth((d-6)/8))
    }
    const start=Math.hypot(x,z-spawn.z)
    if(start<12)y=mix(1.45,y,smooth((start-5)/7))
    function abutment(along,side,level){
      const d=Math.max(Math.abs(along)-8,Math.abs(side)-4)
      const bed=level-1.55*(1-smooth((Math.abs(along)-2)/4))
      return mix(bed,y,smooth(d/8))
    }
    if(chapter<7&&z<-44&&z>-72&&Math.abs(x)<12)
      y=mix(y,abutment(z-north.z,x,gateY),smooth((-44-z)/2))
    if(chapter&&Math.abs(z-east.z)<12)y=abutment(wrap(x-east.x),z-east.z,3)
    return y
  }
  function bed(x,z){
    const id=key(x,z),tile=tiles.get(id)??queued.get(id)?.tile
    return tile?tile.grid.height(x-tile.cx,z-tile.cz):sample(x,z)
  }
  function height(x,z){
    if(chapter<7&&Math.abs(x)<2.1&&Math.abs(z-north.z)<=7)return gateY+.22
    if(chapter&&Math.abs(z-east.z)<2.1&&Math.abs(wrap(x-east.x))<=7)return 3.22
    if(Math.abs(x)<6&&Math.abs(z-base.crossing)<10)return base.height(x,z)
    const y=bed(x,z)
    return base.frozen&&bank(x,z)<2?Math.max(y,surface(x)):y
  }
  const depth=(x,z)=>bank(x,z)<2?Math.max(0,surface(x)-bed(x,z)):0
  function submerged(p,t,scale=1){
    const {x,z}=p
    if(base.frozen||base.bridge(x,z)||bank(x,z)>1)return 0
    const d=depth(x,z),feet=Math.max(p.y||0,p.grounded?p.support||0:0)
    return d>0&&feet<=.95?Math.max(0,d+base.swell.at(x,z,t,scale)*smooth((d-.01)/.37)-feet):0
  }
  const bounds={x:edge+tileSize*3,z:origin+edge+tileSize*3}
  return {...base,base,height,bed,depth,bounds,tiles,queued,sample,forest,home,gateY,bank,path,river,radius,surface,row,
    cameraHeight:(x,z)=>Math.max(height(x,z),depth(x,z)>0?surface(x):-Infinity),
    submerged,drift:(p,t,dt,scale)=>wade(submerged(p,t,scale),base.current,dt),
    pace:(x,z)=>base.frozen||base.bridge(x,z)?1:1-.43*smooth(depth(x,z)/.57),
  }
}

export function terrainTriangles(grid,cx,cz,height) {
  const n=grid.resolution, vertices=new Float32Array((n+1)**2*3), indices=new Uint32Array(n*n*6)
  let j=0
  for(let b=0;b<=n;b++)for(let a=0;a<=n;a++){
    const k=b*(n+1)+a, x=cx+(a-n/2)*grid.step, z=cz+(b-n/2)*grid.step
    vertices[3*k]=x;vertices[3*k+1]=height?height(x,z):grid.heights[k];vertices[3*k+2]=z
    if(b<n&&a<n){
      indices[j++]=k;indices[j++]=k+n+1;indices[j++]=k+1
      indices[j++]=k+1;indices[j++]=k+n+1;indices[j++]=k+n+2
    }
  }
  return {vertices,indices}
}


function* tileSteps(g,tx,tz,id) {
  const f=g.field,cx=tx*tileSize,cz=tz*tileSize
  const seed=hash(g.seed,wrap(cx),wrap(cz))>>>0,rng=random(seed)
  const grid=yield* terrainGridSteps(half,160,(x,z)=>f.sample(cx+x,cz+z),4)
  const tile={id,cx,cz,size:tileSize,seed,grid,props:[],nodes:[],homes:[],bushes:[],patches:new Map(),version:0}
  const inside=(x,z)=>key(x,z)===id
  if(f.forest){
    for(const x of [cx-half,cx+half])for(const z of [cz-half,cz+half]){
      const h=f.home(x,z)
      if(inside(h.x,h.z)&&!tile.homes.includes(h))tile.homes.push(h)
    }
  }
  const prefix=wrap(cx)+','+wrap(cz)+':'
  const crown=random(g.seed^927489)
  for(const [index,o] of g.scenery.entries()){
    // Leaf decisions in the original forest consume one draw per tree,
    // including trees outside the currently resident patch.
    const leaf=o.kind==='tree'?crown()<.76:undefined
    if(!resourceKinds[o.kind]||!inside(o.x,o.z))continue
    tile.props.push(resource({...o,leaf,y:grid.height(o.x-cx,o.z-cz)},'story:'+index))
  }
  const count=Math.round(f.spec.density*(tileSize/120)**2)
  for(let k=0;k<count;k++){
    const x=cx+(rng()-.5)*tileSize,z=cz+(rng()-.5)*tileSize
    const o=wildProp(f,g.i,rng,x,z),r=o.r
    o.spin=rng()*6.28
    if(Math.max(Math.abs(x),Math.abs(z))<60||Math.abs(x-f.path(z))<2.15+r||
       f.bank(x,z)<r+.6||Math.hypot(x,z-spawn.z)<6+r||
       g.i&&Math.hypot(wrap(x-east.x),z-east.z)<16||
       f.forest&&Math.hypot(x-f.home(x,z).x,z-f.home(x,z).z)<6+r||
       tile.props.some(a=>(x-a.x)**2+(z-a.z)**2<(r+a.r+1.95)**2))continue
    o.y=grid.height(x-cx,z-cz)
    if(o.kind==='tree')o.canonical={x:wrap(x),z:wrap(z)}
    if(o.kind==='rock'&&o.h<=.42)o.stepHeight=o.h
    tile.props.push(resource(o,prefix+k))
  }
  tile.nodes.push(...tile.props)
  const cover=random(seed^927489)
  const bed=(x,z)=>Math.abs(x-cx)<=half&&Math.abs(z-cz)<=half?grid.height(x-cx,z-cz):f.sample(x,z)
  yield* authorForestCoverSteps({...f,bed},g.i,cover,(kind,...args)=>{
    const [x,y,z]=args
    if(f.forest&&Math.hypot(x-f.home(x,z).x,z-f.home(x,z).z)<3)return
    if(kind==='bush'){
      const o=resource({kind,x,y,z,args},prefix+'b'+tile.bushes.length)
      tile.bushes.push(o);tile.nodes.push(o)
    }else{
      const patch=Math.floor(x/8)+','+Math.floor(z/8)
      if(!tile.patches.has(patch))tile.patches.set(patch,[])
      tile.patches.get(patch).push(x,y,z,args[3],args[4],args[6],args[7])
    }
  },tile)
  for(const [key,data] of tile.patches)tile.patches.set(key,Float32Array.from(data))
  for(const plant of g.open.level.plants)addPlant(g,tile,plant,g.open.state.time)
  return tile
}

// Prepare the approaching strip before the active 3×3 window shifts.
// Each frame works on one phase only. A fast jump can finish the same
// generator synchronously without duplicating placement or physics.
export function prepareNextSector(g){
  const f=g.field,{tx,tz}=g.open
  const dx=g.p.x-tx*tileSize,dz=g.p.z-tz*tileSize
  const ix=Math.abs(dx)>17?Math.sign(dx):0,iz=Math.abs(dz)>17?Math.sign(dz):0
  const keep=new Set()
  function request(x,z){
    const id=x+','+z
    keep.add(id)
    if(!f.queued.has(id))f.queued.set(id,{id,steps:tileSteps(g,x,z,id)})
  }
  for(const delta of [0,-1,1]){
    if(ix)request(tx+2*ix,tz+delta)
    if(iz)request(tx+delta,tz+2*iz)
  }
  if(ix&&iz)request(tx+2*ix,tz+2*iz)
  for(const [id,job] of f.queued)if(!keep.has(id)){
    job.steps?.return()
    f.queued.delete(id)
  }
  f.next=null
  for(const job of f.queued.values()){
    if(job.complete)continue
    if(job.tile){f.next=job;break}
    const end=performance.now()+3
    do{
      const step=job.steps.next()
      if(step.done){job.tile=step.value;job.steps=null;break}
    }while(performance.now()<end)
    break
  }
}

export function streamField(g,force=false) {
  const f=g.field,world=g.open
  // Hysteresis keeps a step back across a sector line from reloading
  // three forests. Physical queries only need the four closest meshes.
  const sector=(v,old)=>Math.abs(v-old*tileSize)<half+5?old:Math.round(v/tileSize)
  const x=sector(g.p.x,world.tx),z=sector(g.p.z,world.tz)
  const side=(v,c,old)=>Math.abs(v-c*tileSize)<4&&old?old:v<c*tileSize?-1:1
  const sx=side(g.p.x,x,world.sideX),sz=side(g.p.z,z,world.sideZ)
  if(!force&&world.tx===x&&world.tz===z&&world.sideX===sx&&world.sideZ===sz&&world.physics===g.character)return false
  world.tx=x;world.tz=z
  world.sideX=sx;world.sideZ=sz
  if(world.physics!==g.character){world.physics=g.character;world.colliders=new Set()}
  const keep=new Set(),near=new Set()
  for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
    const id=i+','+j
    keep.add(id)
    if(!f.tiles.has(id)){
      const job=f.queued.get(id)
      const tile=job?.tile??finishSteps(job?.steps??tileSteps(g,i,j,id))
      f.queued.delete(id)
      f.tiles.set(id,tile)
    }
    if(i===x-sx||j===z-sz)continue
    near.add(id)
    if(g.character&&!world.colliders.has(id)){
      const t=f.tiles.get(id)
      const mesh=terrainTriangles(t.grid,t.cx,t.cz,f.height)
      g.character.addTerrain(id,mesh.vertices,mesh.indices)
    }
  }
  for(const id of f.tiles.keys())if(!keep.has(id))f.tiles.delete(id)
  if(g.character){
    for(const id of world.colliders)if(!near.has(id))g.character.removeTerrain(id)
    world.colliders=near
  }
  return true
}
