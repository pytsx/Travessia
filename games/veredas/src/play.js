import { selectVoxel,prepareVoxelSelection,sameVoxelSelection,voxelSurfaceMatches } from '@travessia/engine/voxel-world'
import { createFloorPlan,compileFloorPlan,editFloorPlan,floorSession,floorOccupies,verifyFoundation } from '@travessia/engine/floor-plan'
import { planArchitecture,isBuilding } from '@travessia/engine/architecture'
import { materialEditWork,prototypePhysicalMaterials } from '@travessia/engine/physical-materials'
import { gameSpec } from '../game.js'
import { cell,distance,region,size } from './land.js'
import {nativeDryFootprint,savedDryElevation} from './dry-footprint.js'
import {captureEstablishedBeds,verifyEstablishedBeds} from './established-bed-native-support.js'
import { recipes,blueprint,isTool } from './recipes.js'
import { receive,timber,logs } from './materials.js'
import { toolContact,markBracedSelection } from './tool-contact.js'
import { openWorld,check,uint } from './world.js'

const rewards={tree:['wood',logs],stone:['stone',3],twig:['twig',3],seed:['seed',3]}
const reward=q=>q.amount?[q.kind,q.amount]:rewards[q.kind]
const plans=Object.fromEntries(['shed','fence'].map(kind=>[kind,planArchitecture(blueprint(kind))]))
const near=(a,b,pad=0)=>Math.abs(a.x-b.x)<(recipes[a.kind]?.width??0)/2+pad &&
  Math.abs(a.z-b.z)<(recipes[a.kind]?.depth??0)/2+pad
function overlap(a,b) {
  return Math.abs(a.x-b.x)<(recipes[a.kind].width+recipes[b.kind].width)/2+.08 &&
    Math.abs(a.z-b.z)<(recipes[a.kind].depth+recipes[b.kind].depth)/2+.08
}
const floorBox=(p,g)=>({x:(p.x+.5)*g,z:(p.z+.5)*g,halfX:g/2,halfZ:g/2})
const buildingBox=(b,r)=>({x:b.x,z:b.z,halfX:r.width/2,halfZ:r.depth/2})
const count=(bag,id)=>bag[id]??0
function bump(bag,k,n) {
  const v=count(bag,k)+n
  check(uint(v) && v<1e7,'Recursos insuficientes')
  if(v)bag[k]=v
  else delete bag[k]
}
function pay(bag,id) {
  const copy={...bag}
  for(const [k,v] of Object.entries(recipes[id].cost))bump(copy,k,-v)
  return copy
}
function validate(world) {
  const {bag,buildings,beds,harvests=0,grain=0}=world.data
  check(bag && Object.getPrototypeOf(bag)===Object.prototype && Array.isArray(buildings) && Array.isArray(beds))
  check(uint(grain) && uint(harvests) && grain>=harvests && grain<=harvests*5 && harvests<=world.data.tick)
  const expected={}
  for(const id of world.removed) {
    const [x,z,i]=id.split(':').map(Number)
    const [key,n]=reward(world.land.entities(x,z)[i])
    bump(expected,key,n)
  }
  // Each completed crop uses one seed and returns two. Only a planted,
  // unharvested bed holds a seed now. Reconcile every other material too.
  bump(expected,'grain',grain)
  bump(expected,'seed',harvests-beds.filter(b=>b.planted).length)
  for(const k of Object.keys(recipes).filter(isTool)) if(Object.hasOwn(bag,k)) {
    check(bag[k]===1)
    for(const [id,cost] of Object.entries(recipes[k].cost))bump(expected,id,-cost)
    bump(expected,k,1)
  }
  let boards=count(bag,'board')
  if(world.data.plan){
    const d=world.data.plan
    check(d.seed===world.data.seed&&d.grid===1.5&&d.storey===2.4&&
      d.parts.every(p=>p.level<=1&&Math.max(Math.abs(p.x),Math.abs(p.z))*d.grid<50012&&
       (p.kind!=='floor'||savedDryElevation(world.land,floorBox(p,d.grid),p.deck,{deck:true})&&p.deck<10)))
    boards+=d.parts.length
    for(const b of buildings)check(!floorOccupies(d,b,recipes[b.kind]?.width/2,recipes[b.kind]?.depth/2))
    for(const b of beds)check(!floorOccupies(d,b,.61))
  }
  check(uint(boards))
  for(const [i,b] of buildings.entries()) {
    check(Object.hasOwn(plans,b.kind) && [b.x,b.y,b.z].every(Number.isFinite) &&
      Math.max(Math.abs(b.x),Math.abs(b.z))<=50005 && savedDryElevation(world.land,buildingBox(b,recipes[b.kind]),b.y) && b.y<7 &&
      !buildings.slice(0,i).some(a=>overlap(a,b)))
    boards+=recipes[b.kind].cost.board
    bump(expected,'grain',-(recipes[b.kind].cost.grain??0))
  }
  bump(expected,'wood',-boards/recipes.board.amount)
  bump(expected,'board',count(bag,'board'))
  check(Object.keys(expected).length===Object.keys(bag).length &&
    Object.keys(expected).every(k=>expected[k]===bag[k]),'Inventário sem origem')
}

export async function play(save,options) {
  const world=await openWorld(save,options)
  const {player,data,pages,physics}=world
  let session,pieces,structureRevision=0
  try {
    session=floorSession(data.plan??createFloorPlan({seed:data.seed}))
    if(data.plan)data.plan=session.doc
    pieces=compileFloorPlan(session.doc)
    validate(world)
  } catch(e) {world.dispose();throw e}
  const authorizer=(tool,selection)=>options?.authorizeToolFor?.(tool,selection)??options?.authorizeTool
  let solidsAt=-1
  function syncBuildings() {
    if(solidsAt===world.changed)return
    const solids=[]
    for(const [i,b] of data.buildings.entries()) if(world.editable(b.x,b.z))
      for(const c of plans[b.kind].colliders)solids.push({...c,id:'build:'+i+':'+c.id,cutaway:isBuilding(plans[b.kind]),
        x:b.x+c.x,z:b.z+c.z,bottom:b.y+c.bottom,top:b.y+c.top})
    for(const [i,p] of pieces.entries())if(world.editable(p.x,p.z)){
      const pad=session.doc.parts[i]
      if(p.kind==='floor'&&!p.level&&[0,1].every(a=>[0,1].every(b=>
        world.editable((pad.x+a)*session.doc.grid,(pad.z+b)*session.doc.grid))))
        verifyFoundation(session.doc,pad,{height:(x,z)=>world.surface(x,z)?.y})
      for(const c of p.colliders)solids.push({...c,cutaway:true})
    }
    world.sync(solids)
    solidsAt=world.changed
  }
  function target(x,z,lift=.16) {
    const point=world.surface(x,z)
    check(point && distance(player,point)<=gameSpec.rules.reach && Math.abs(point.y-player.y)<2.85,
      'Chegue mais perto')
    check(physics.clearSegment({...player,y:player.y+1.24},{x,y:point.y+lift,z}),'Caminho obstruído')
    return {x,z,y:point.y}
  }
  function clear(p,pad) {
    check(!floorOccupies(session.doc,p,pad)&&!data.buildings.some(b=>near(b,p,pad)) &&
      !data.beds.some(b=>distance(p,b)<.61+pad) &&
      !world.entities().some(q=>distance(p,q)<pad+(q.kind==='tree'?.25:.09)),
      'Espaço ocupado')
  }
  function craft(id) {
    check(isTool(id)||id==='board','Receita desconhecida')
    check(!isTool(id)||!data.bag[id],'Ferramenta já disponível')
    const next=pay(data.bag,id)
    bump(next,id,recipes[id].amount??1)
    data.bag=next
  }
  function gather(id,tool) {
    const q=world.entities().find(q=>q.id===id)
    check(q && distance(player,q)<=gameSpec.rules.reach && Math.abs(q.y-player.y)<2.4,'Fora de alcance')
    check(physics.clearSegment({...player,y:player.y+1},{...q,y:q.y+.24},id),'Caminho obstruído')
    if(q.kind!=='tree'&&options?.authorizePickup)check(options.authorizePickup(q,tool,world),'Coleta física não autorizada')
    if(q.kind==='tree') {
      check(isTool(tool)&&data.bag[tool],'Equipe o machado')
      const hit=toolContact(world,authorizer(tool),tool,{tree:q})
      receive(tool,'forest-bark',timber.volumeM3,hit.point,data.tick+1,undefined,hit.direction)
    }
    const next={...data.bag}
    bump(next,...reward(q))
    world.remove(id)
    data.bag=next
    return reward(q)
  }
  // The center exclusion protects authored pieces but not the native
  // mesher's stencil/grade halo. Recheck only affected ground foundations
  // against the staged same collider, within the existing durable write.
  function applyTerrain(tx,centers) {
    return world.atomic(()=>{
      if(!tx.keys.length)return world.applyEdit(tx)
      const establishedBeds=captureEstablishedBeds(world,data.beds,tx.keys,centers)
      if(!session.doc.parts.some(p=>p.kind==='floor'&&!p.level)){
        const result=world.applyEdit(tx)
        verifyEstablishedBeds(world,establishedBeds)
        return result
      }
      const dirty=new Set(tx.keys),grid=session.doc.grid
      const owners=(x,z)=>{
        const keys=new Set()
        // Native faces may belong to an incident cube across the chunk
        // edge; include the existing 12mm surface sweep.
        const h=cell+.012
        for(const a of [-h,0,h])for(const b of [-h,0,h]){
          const key=region(x+a,z+b);if(dirty.has(key))keys.add(key)
        }
        return [...keys]
      }
      const native=key=>{const p=world.active.get(key);return p&&!p.lod&&p.meshLod===0}
      const height=(x,z)=>world.editable(x,z)?world.surface(x,z)?.y:undefined
      // Same voxel-cells dirty contract: +/- stencil, incident cube,
      // gradient halo, and the adjacent grade centre on join/split.
      // This distance only bounds unresolved native support, not placement.
      const possible=(x,z)=>centers.some(c=>Math.max(Math.abs(x-c[0]*cell),Math.abs(z-c[2]*cell))<=4*cell+.012)
      const chunks=tx.keys.map(k=>k.split(',').map(Number))
      const minX=Math.min(...chunks.map(k=>k[0]*size))-cell-.012,maxX=Math.max(...chunks.map(k=>(k[0]+1)*size))+cell+.012
      const minZ=Math.min(...chunks.map(k=>k[1]*size))-cell-.012,maxZ=Math.max(...chunks.map(k=>(k[1]+1)*size))+cell+.012
      const affected=[]
      for(const pad of session.doc.parts){
        if(pad.kind!=='floor'||pad.level||pad.x*grid>maxX||(pad.x+1)*grid<minX||pad.z*grid>maxZ||(pad.z+1)*grid<minZ)continue
        const points=[]
        for(const i of [0,.5,1])for(const j of [0,.5,1]){
          const x=(pad.x+i)*grid,z=(pad.z+j)*grid,keys=owners(x,z)
          points.push({x,z,keys})
        }
        if(!points.some(p=>p.keys.length))continue
        for(const p of points)if(p.keys.length&&possible(p.x,p.z))
          check(world.editable(p.x,p.z)&&p.keys.every(native),'Região indisponível para verificar o apoio')
        const before=points.map(p=>height(p.x,p.z))
        affected.push({pad,points,before})
      }
      const result=world.applyEdit(tx)
      for(const {pad,points,before} of affected){
        const after=points.map(p=>height(p.x,p.z))
        if(after.every((y,i)=>Object.is(y,before[i])))continue
        check(points.every(p=>world.editable(p.x,p.z)),'Região indisponível para verificar o apoio')
        const sampled=new Map(points.map((p,i)=>[p.x+','+p.z,after[i]]))
        verifyFoundation(session.doc,pad,{height:(x,z)=>sampled.get(x+','+z)})
      }
      verifyEstablishedBeds(world,establishedBeds)
      return result
    })
  }
  function editTerrain(request){
    const [gx,,gz]=request.center
    check(world.editable(gx*cell,gz*cell),'Região indisponível')
    return applyTerrain(pages.prepare(request),[request.center])
  }
  function dig(x,z,tool,moisture) {
    check(isTool(tool) && data.bag[tool],'Fabrique uma ferramenta')
    const p=target(x,z),item=world.top(x,z)
    check(item && item.center[1]>1,'Camada de base')
    const at=target(item.center[0]*cell,item.center[2]*cell)
    clear(at,.64)
    // Legacy direct call has no presented/authored single-cell action.
    check(distance(player,at)>1.02,'Afaste-se da célula')
    const hit=toolContact(world,authorizer(tool),tool,{point:p})
    const result=receive(tool,item.material,item.volumeM3,hit.point,data.tick+1,moisture)
    return editTerrain({mode:'dig',center:item.center,revision:pages.revision,workBudget:result.workJ})
  }
  function place(x,z,ticket) {
    const item=pages.carried().find(q=>q.ticket===ticket)
    check(item,'Sem matéria em transporte')
    const center=world.top(x,z)?.center
    check(center && center[1]<7,'Limite de altura')
    const at=target(center[0]*cell,center[2]*cell,cell+.16)
    clear(at,.64)
    check(distance(player,at)>1.02,'Afaste-se da célula')
    const workBudget=materialEditWork(prototypePhysicalMaterials[item.material],'fill',item.volumeM3)
    return editTerrain({mode:'fill',center:[center[0],center[1]+1,center[2]],revision:pages.revision,
      ticket,workBudget})
  }
  function select(hit,tool,ticket,brush,turn,moistureAt) {
    const result=selectVoxel(pages,{hit,mode:tool==='place'?'fill':'dig',brush,turn,ticket,tool,
      actor:[player.x,player.y,player.z],reach:gameSpec.rules.reach,
      resident:region=>{
        const page=world.active.get(region.join(','))
        return page?.lod===0?page:null
      },
      permit(candidate,mode){
        const [x,y,z]=candidate.position
        check(candidate.center[1]>1,'Camada de base')
        const p=target(x,z,mode==='fill'?cell+.16:.16)
        clear(p,.64)
        // Removing a supporting cell is safe only through the existing
        // physically authored single-cell tool pipeline. Fill, bulk edit
        // and disconnected terminal-sweep callers keep their exclusion.
        const posedRemoval=mode==='dig'&&brush==='cell'&&['hoe','pick'].includes(tool)&&(hit.normal[1]>=.65||!player.grounded&&hit.normal[1]>0)&&
          typeof options?.authorizeToolFor==='function'
        if(!posedRemoval)check(distance(player,p)>1.02,'Afaste-se da célula')
        else if(!player.grounded){
          check(world.bracedSupport(),'Pare e apoie os pés')
          check(world.bracedWiden(candidate.center),'Alargue a célula vizinha para sair do poço')
        }
        const {material,volumeM3}=candidate
        if(mode==='fill'){
          check(candidate.center[1]===world.top(x,z).center[1]+1||brush==='ramp','Sem apoio')
          return materialEditWork(prototypePhysicalMaterials[material],'fill',volumeM3)
        }
        check(isTool(tool)&&data.bag[tool],'Fabrique uma ferramenta')
        check(brush!=='cell'||candidate.center[1]===world.top(x,z).center[1],'Remova a camada acima')
        return receive(tool,material,volumeM3,{x,y,z},data.tick+1,moistureAt(x,z,material)).workJ
      }})
    if(result.allowed&&result.operation==='dig'&&result.brush==='cell'&&['hoe','pick'].includes(tool)&&!player.grounded&&world.bracedWiden(result.cells[0].center)&&result.normal[1]>0)
      markBracedSelection(result)
    return result
  }
  function sculpt(shown,current,moistureAt) {
    check(sameVoxelSelection(shown,current)&&current.allowed,'Seleção desatualizada')
    if(current.operation==='dig'){
      const authorize=authorizer(current.tool,current)
      if(current.cells.some(c=>Math.hypot(c.position[0]-player.x,c.position[2]-player.z)<=1.02))
        check(typeof authorize?.terrainTarget==='function','Ação não autorizada para remoção próxima')
      const hit=toolContact(world,authorize,current.tool,{selection:current})
      const live=[...world.active.values()].filter(q=>!q.lod)
      const page=live.find(q=>q.serial===hit.id)
      const source=live.find(q=>voxelSurfaceMatches(current,q.mesh))
      // Two triangles can own the same seam point. Rapier orders equal
      // witnesses by serial, Three by submission. Both must still be live.
      check(source&&page&&Math.abs(source.x-page.x)<=1&&Math.abs(source.z-page.z)<=1,
        'Superfície desatualizada')
      check(isTool(current.tool)&&data.bag[current.tool],'Equipe uma ferramenta')
      for(const c of current.cells){
        const [x,,z]=c.position
        const response=receive(current.tool,c.material,c.volumeM3,hit.point,data.tick+1,moistureAt?.(x,z,c.material),options?.authorizeToolFor?.(current.tool,current)?hit.direction:undefined)
        check(response.workJ>=c.workBudget,'Trabalho insuficiente')
      }
    }
    return applyTerrain(prepareVoxelSelection(pages,shown,current),current.cells.map(c=>c.center))
  }
  function build(kind,x,z) {
    check(Object.hasOwn(plans,kind),'Construção desconhecida')
    const b={kind,...target(x,z)},r=recipes[kind], next=pay(data.bag,kind)
    check(!floorOccupies(session.doc,b,r.width/2,r.depth/2)&&!near(b,player,.38) && !data.buildings.some(a=>overlap(a,b)) &&
      !data.beds.some(a=>near(b,a,.72)) && !world.entities().some(a=>near(b,a,.24)),
      'Escolha uma área livre')
    check(savedDryElevation(world.land,buildingBox(b,r),b.y)&&nativeDryFootprint(world,buildingBox(b,r)),'Escolha uma área plana e seca')
    for(const i of [-1,0,1]) for(const j of [-1,0,1]) {
      const point=world.surface(x+i*r.width/2,z+j*r.depth/2)
      check(point && Math.abs(b.y-point.y)<.2,'Escolha uma área plana e seca')
    }
    if(options?.permitWaterPlacement){
      const colliders=plans[kind].colliders.map(c=>({...c,x:b.x+c.x,z:b.z+c.z,bottom:b.y+c.bottom,top:b.y+c.top}))
      check(options.permitWaterPlacement(colliders),'A construção ocupa água conservada')
    }
    data.buildings.push(b)
    solidsAt=-1
    try {syncBuildings()} catch(e){data.buildings.pop();throw e}
    data.bag=next
  }
  // Construction uses the campaign economy. The engine alone owns topology,
  // joins, support, history, geometry and collision boxes.
  function previewPlan(command) {
    try{
      const result=editFloorPlan(session,command,{
        height(x,z){
          const y=world.surface(x,z)?.y
          check(Number.isFinite(y)&&y>=cell,'Terreno indisponível')
          return y
        },
        permitFinish(part){
          check(part.level<=1&&world.editable(part.x,part.z)&&distance(player,part)<=6,'Fora da área de obra')
        },
        permit(part,removing){
          check(part.level<=1&&world.editable(part.x,part.z)&&distance(player,part)<=6,'Fora da área de obra')
          if(!removing&&part.kind==='floor'&&!part.level){
            const box={x:part.x,z:part.z,halfX:session.doc.grid/2,halfZ:session.doc.grid/2}
            check(savedDryElevation(world.land,box,part.y,{deck:true})&&nativeDryFootprint(world,box),'Procure terra seca')
          }
          for(const c of part.colliders){
            const intersects=(p,rx,rz=rx)=>Math.abs(c.x-p.x)<c.halfX+rx&&Math.abs(c.z-p.z)<c.halfZ+rz
            check(!(intersects(player,player.r)&&player.y<=c.top+.06&&player.y+gameSpec.character.height>c.bottom),
              'Afaste-se da obra')
            if(removing)continue
            check(!world.entities().some(p=>intersects(p,p.kind==='tree'?.26:.1))&&
              !data.beds.some(p=>intersects(p,.61))&&
              !data.buildings.some(p=>intersects(p,recipes[p.kind].width/2,recipes[p.kind].depth/2)),
              'Espaço ocupado')
          }
          if(!removing&&options?.permitWaterPlacement)
            check(options.permitWaterPlacement(part.colliders),'A construção ocupa água conservada')
        }
      })
      const cost=result.added.length-result.removed.length
      return {...result,command,prior:session,cost,reason:cost>count(data.bag,'board')?'Fabrique mais tábuas':null}
    }catch(e){return {command,reason:e.message,added:[],removed:[],updated:[],repainted:[]}}
  }
  function construct(shown){
    return world.atomic(()=>{
      check(!shown.reason&&shown.prior===session,shown.reason??'Planta desatualizada')
      const current=previewPlan(shown.command)
      check(!current.reason&&JSON.stringify(current.session.doc)===JSON.stringify(shown.session.doc),
        current.reason??'O terreno mudou')
      if(current.session===session)return
      const old=session,prior=pieces,revision=structureRevision
      world.onRollback(()=>{session=old;pieces=prior;structureRevision=revision;solidsAt=-1})
      const structural=current.added.length||current.removed.length||current.updated.length
      if(current.cost)bump(data.bag,'board',-current.cost)
      session=current.session
      data.plan=session.doc
      if(structural){
        pieces=compileFloorPlan(session.doc)
        structureRevision++
        solidsAt=-1
        syncBuildings()
      }else{
        // Optical edits and their history retain metric geometry/cutaway
        // group identity. The renderer replaces only the affected slots.
        const updates=new Map(current.repainted.map(p=>[p.key,p.finishRecipes]))
        pieces=pieces.map(p=>updates.has(p.key)?{...p,finishRecipes:updates.get(p.key)}:p)
      }
    })
  }
  return {pieces:()=>pieces,structureRevision:()=>structureRevision,plan:()=>session,previewPlan,construct,world,gather,craft,dig,place,select,sculpt,build,target,clear,syncBuildings,
    update(){world.update();syncBuildings()},
    async settle(){await world.settle();syncBuildings()}}
}
