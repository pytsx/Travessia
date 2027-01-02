import * as T from '@travessia/engine/three'
import {finishSteps} from '@travessia/engine'
import {buildArchitecture} from '@travessia/engine/architecture'
import {dispose,ownSceneLease,sceneLeaseResources} from '@travessia/engine/graphics'
import {surfaceBytes,surfacePool} from '@travessia/engine/pbr-surfaces'
import {vegetationPartGeometry} from '@travessia/engine/vegetation-catalogue'
import {createWoodUltraDetailView} from '@travessia/engine/surface-ultra-detail'
import {flora} from './flora.js'
import {createCampaignForestVisitSteps} from './campaign-forest-visit.js'
import {prepareNextSector,tileSize} from './open-field.js'
import {designs} from './open-buildings.js'

const oreColors=['#ffc973','#efa5a5','#89f0eb','#b2e2ff','#f5b082','#83ffbc','#c3a9ff','#ffedaa']

// Each forest borrows the original procedural oak models and bark textures.
// The scene owns its branch/root tables only while the sector is resident.
export function streamFlora(scene,assets,g,high,volumes,sunRig){
  const world=g.open,views=new Map(),shared=new Set(Object.values(assets).map(a=>a.tex))
  const barkPool=surfacePool({budgetBytes:4*surfaceBytes(2)+surfaceBytes(1)})
  // The models, their LOD buffers and 512px bark relief never depend on
  // placement. Only the selected trunk and its response tables are local.
  const geometries=new Map(),preparing=new Map()
  let micro
  const forestAssets={
    geometry(kind,lod,support){
      if(!geometries.has(lod)){
        const geometry=vegetationPartGeometry(kind,lod,support)
        geometries.set(lod,geometry)
        shared.add(geometry)
      }
      return geometries.get(lod)
    },
    detail(selector){
      micro??=createWoodUltraDetailView(selector).texture
      return {selector,texture:micro,uniforms:{ultraOwner:selector.key,ultraMicro:{value:micro}}}
    }
  }
  function remove(id,view){
    view.root.removeFromParent()
    view.local.forestVisit?.dispose()
    dispose(view.root,shared)
    views.delete(id)
  }
  const owner={dispose(){
    for(const steps of preparing.values())steps.return()
    preparing.clear()
    for(const [id,v] of views)remove(id,v)
    for(const geometry of geometries.values())geometry.dispose()
    micro?.dispose()
    barkPool.dispose()
  }}
  ownSceneLease(scene,()=>{
    const resources=new Set([owner,...geometries.values()])
    if(micro)resources.add(micro)
    for(const {root} of views.values())for(const item of sceneLeaseResources(root))resources.add(item)
    return resources
  },owner.dispose)
  function* add(id,tile){
    const root=new T.Scene()
    root.fog=scene.fog
    const local={i:g.i,seed:g.seed,field:{...g.field,cover:tile},data:g.data,
      scenery:tile.props,obstacles:tile.props,environment:g.environment,region:g.region,
      climate:g.climate,p:g.p,open:world}
    if(g.i===0){
      local.forestVisit=yield* createCampaignForestVisitSteps(local)
      local.vegetationResponse=local.forestVisit.reaction
    }
    const draw=flora(root,assets,local,high,volumes,{barkPool,forestAssets})
    views.set(id,{root,draw,local,tile,version:tile.version})
    return root
  }
  let revision=-1
  const animate=(camera,changed,dt)=>{
    const f=g.field
    for(const [id,steps] of preparing)if(!f.queued.has(id)&&!f.tiles.has(id)){
      steps.return();preparing.delete(id)
    }
    for(const [id,v] of views)if((f.tiles.get(id)??f.queued.get(id)?.tile)!==v.tile||v.version!==v.tile.version)remove(id,v)
    if(revision!==world.revision){
      sunRig.invalidate()
      changed=true
      revision=world.revision
      for(const [id,tile] of f.tiles){
        const root=views.get(id)?.root??finishSteps(preparing.get(id)??add(id,tile))
        preparing.delete(id)
        if(!root.parent)scene.add(root)
      }
    }
    const job=f.next
    if(job?.soilReady&&!views.has(job.id)){
      if(!preparing.has(job.id))preparing.set(job.id,add(job.id,job.tile))
      const end=performance.now()+3
      do{
        if(preparing.get(job.id).next().done){
          job.complete=true
          preparing.delete(job.id)
          break
        }
      }while(performance.now()<end)
    }
    for(const {root,draw,local,tile} of views.values()){
      if(!root.parent)continue
      if(tile.cx===world.tx*tileSize&&tile.cz===world.tz*tileSize)g.vegetationResponse=local.vegetationResponse
      draw(camera,changed||world.falling.size>0,dt)
    }
  }
  animate.rainCanopies=(camera,out)=>{
    for(const {root,draw,tile} of views.values()){
      if(root.parent&&Math.abs(tile.cx-camera.position.x)<tileSize/2+24&&
        Math.abs(tile.cz-camera.position.z)<tileSize/2+24)draw.rainCanopies(camera,out)
    }
  }
  return animate
}

export function openView(scene,a,g) {
  const world=g.open,houses=new Map(),ice=new Map()
  function crystals(){
    if(g.i!==3)return
    for(const [o,m] of ice)if(!world.nodes.includes(o)||!world.available(o)){
      m.removeFromParent();ice.delete(o)
    }
    for(const o of world.nodes)if(o.kind==='ice'&&world.available(o)&&!ice.has(o)){
      const m=a.mesh(scene,'diamond','@#6faac6',o.x,o.y+.19,o.z,o.r,o.h*1.5,o.r)
      m.rotation.set(0,o.spin,.47*Math.sin(o.spin))
      ice.set(o,m)
    }
  }
  function architecture(){
    const keep=new Set()
    for(const h of world.sites){
      const key=h.design+':'+h.x+':'+h.z
      keep.add(key)
      if(houses.has(key))continue
      const building=buildArchitecture(designs[h.design]),root=building.root
      root.name=h.school?'Cabana de '+h.school.name:h.design==='shelter'?'Abrigo':h.design==='shrine'?'Ruínas de '+g.region.boss:'Ponte'
      root.position.set(h.x,h.y,h.z)
      const details=new T.Group()
      root.add(details)
      const lantern=h.school?'!#7cffdf':'!#ffbe63'
      if(h.design==='shrine'){
        const light='!'+oreColors[g.i]
        for(const x of [-10,10])for(const [j,y] of [6.8,2.6,5.1,6.8].entries()){
          a.mesh(details,'rod','@#ba8951',x,y+.12,j*7-11,.64,.24,.64)
          a.mesh(details,'diamond',light,x,y+.94,j*7-11,.32,.68,.32)
        }
        if(world.invocation){
          building.sigil=new T.Group()
          details.add(building.sigil)
          a.mesh(building.sigil,'diamond',light,0,1.25,10,.38,.74,.38)
          a.mesh(building.sigil,'band','@#ba8951',0,1.25,10,1)
        }
        if(g.i===7)for(let j=0;j<3;j++)a.mesh(details,'ring',light,0,5,-12,3+j*.6)
      }else if(h.design==='hut'||h.design==='shelter'){
        for(const s of [-1,1]){
          a.mesh(details,'rod','@#ba8951',s*1.14,2,2.25,.08,.45,.08)
          a.mesh(details,'diamond',lantern,s*1.14,2.3,2.25,.12,.23,.12)
          for(let j=0;j<5;j++)a.mesh(details,'box','#402b28',s*1.4,.28+j*.49,2.11,1.38,.035,.06)
        }
        if(h.school){
          a.mesh(details,'rod','#594640',1.42,3.98,-.65,.32,2.3,.32)
          a.mesh(details,'band',lantern,0,3.59,2.54,.36)
          a.mesh(details,'diamond',lantern,0,3.59,2.54,.13,.28,.12)
          a.mesh(details,'ball','#252839',1,.3,-1,.53,.45,.53)
          a.mesh(details,'rod',lantern,1,.71,-1,.38,.04,.38)
        }
      }else{
        if(h.direction<0)details.rotation.y=-Math.PI/2
        for(const s of [-1,1])for(const z of [-6,6]){
          a.mesh(details,'rod','#513932',s*2,1,z,.16,2,.16)
          a.mesh(details,'diamond',lantern,s*2,2.3,z,.23,.47,.23)
        }
        a.mesh(details,'ring',lantern,0,2.1,-.5,1.76)
      }
      scene.add(root);houses.set(key,building)
    }
    for(const [key,building] of houses)if(!keep.has(key)){building.dispose();houses.delete(key)}
  }
  let revision=-1
  return t=>{
    prepareNextSector(g)
    if(revision!==world.revision){
      revision=world.revision
      architecture();crystals()
    }
    for(const h of houses.values())if(h.sigil){
      h.sigil.visible=!!world.invocation
      h.sigil.position.y=.16*Math.sin(t*2)
    }
  }
}
