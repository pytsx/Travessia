import { worldStream, fixedStep } from '@travessia/engine'
import { characterWorld, prepareCharacters } from '@travessia/engine/character-controller'
import { createVoxelPages } from '@travessia/engine/voxel-world'
import { gameSpec } from '../game.js'
import { recipes } from './recipes.js'
import { edition, start as authored } from './edition.js'
import { cell, landscape, region, size } from './land.js'
import {veredasGenesis} from './genesis.js'
import {veredasClimatology,regionalClimatologyKey} from './climatology.js'
import {looseSupport,loosePose} from './loose-support.js'

export const streaming = Object.freeze({radius:2, budget:1, size})
export const check = (condition,message='Save inválido') => { if (!condition) throw RangeError(message) }
export const uint = n => Number.isSafeInteger(n) && n>=0
// Identity includes authored entities, prices and generator contract. Keep
// v1 files intact in their original browser slot when migration is needed.
const recipe=JSON.stringify([gameSpec.rules.generator,edition??null,recipes])
function climateSaveRecipe(seed,key,genesis=false,oakProfileVersion=0){
  check((oakProfileVersion===0||oakProfileVersion===1)&&(genesis||oakProfileVersion===0),'Unsupported oak profile version')
  check(!edition,'Climatologia regional não altera mapas autorais existentes')
  const climatology=veredasClimatology(seed,key)
  if(genesis){
    check(key===regionalClimatologyKey,'Gênese requer climatologia regional')
    return {version:4,generator:3,climatologyKey:key,climatology,genesis:veredasGenesis,
      ...(oakProfileVersion?{oakProfileVersion}:{}),recipe:JSON.stringify([recipe,3,key,climatology,veredasGenesis,...(oakProfileVersion?[oakProfileVersion]:[])])}
  }
  return {version:3,generator:2,climatologyKey:key,climatology,recipe:JSON.stringify([recipe,2,key,climatology])}
}
export function generate(seed=gameSpec.world.seed,{genesis=false,climatologyKey=genesis?regionalClimatologyKey:null}={}) {
  check(!genesis||climatologyKey===regionalClimatologyKey)
  return {...(climatologyKey===null?{version:2,recipe,generator:gameSpec.rules.generator}:climateSaveRecipe(seed,climatologyKey,genesis,genesis?1:0)),seed,tick:0,player:null,
    removed:[],bag:{},buildings:[],beds:[],matter:null}
}
export async function openWorld(save=generate(),options={}) {
  const {mesher='dual',presentGenesis}=options
  const data=structuredClone(save)
  check(uint(data.seed)&&data.seed<=0xffffffff&&uint(data.tick)&&data.tick<2**40)
  const genesis=data.version===4,oakProfileVersion=data.oakProfileVersion??0
  check((oakProfileVersion===0||oakProfileVersion===1)&&(genesis||oakProfileVersion===0),'Unsupported oak profile version')
  check(genesis?JSON.stringify(data.genesis)===JSON.stringify(veredasGenesis):!Object.hasOwn(data,'genesis'),'Gênese incompatível')
  if(data.version===2){
    check(data.recipe===recipe&&data.generator===gameSpec.rules.generator&&!Object.hasOwn(data,'climatology')&&!Object.hasOwn(data,'climatologyKey'))
  }else{
    check((data.version===3||genesis)&&typeof data.climatologyKey==='string')
    const expected=climateSaveRecipe(data.seed,data.climatologyKey,genesis,oakProfileVersion)
    check(data.recipe===expected.recipe&&data.generator===expected.generator&&JSON.stringify(data.climatology)===JSON.stringify(expected.climatology),'Climatologia do save incompatível')
  }
  const land=landscape(data.seed,data.climatologyKey??null,genesis,oakProfileVersion)
  if(genesis&&presentGenesis){
    const {x,z}=data.player??gameSpec.rules.start
    check([x,z].every(v=>Number.isFinite(v)&&Math.abs(v)<=50000))
    await presentGenesis(land.history.prepareAt(x,z,{resume:!!data.player}))
  }
  const pages=createVoxelPages({...land,mesher},data.matter)
  const removed=new Set(data.removed)
  check(removed.size===data.removed.length)
  for(const id of removed) {
    check(typeof id==='string' && /^-?\d+:-?\d+:\d+$/.test(id))
    const [a,b]=id.split(':').map(Number)
    check(Math.abs(a)<8500 && Math.abs(b)<8500 && land.entities(a,b).some(q=>q.id===id))
  }
  await prepareCharacters()
  const c=gameSpec.character, start=authored?{x:authored.x,z:authored.z}:gameSpec.rules.start
  const player={...start,y:land.heightAt(start.x,start.z)+.1,vy:0,grounded:false,
    ...data.player,r:c.radius,vx:0,vz:0}
  check([player.x,player.z,player.y,player.vy].every(Number.isFinite) &&
    Math.max(Math.abs(player.x),Math.abs(player.z))<=50000 && player.y>0 && player.y<16 &&
    Math.abs(player.vy)<60 && typeof player.grounded==='boolean')
  const physics=characterWorld({height:()=>0},{...c,extent:50000,streamedTerrain:true,terrainOcclusion:true,walkableGrounded:true})
  const active=new Map(),looseGround=looseSupport(pages)
  let itemPoses=new Map(),itemMatter=pages.snapshot()
  const timings=[]
  let serial=0, revision=-1, error, obstacles=[],changed=0,focus
  function load(key,{x,z,lod,meshLod=lod},owner=pages) {
    // Authority may retire before the scheduler's reduced mesh arrives.
    // Preserve actual geometry resolution through edit/re-entry.
    const start=performance.now(), mesh=owner.mesh(x,z,meshLod)
    timings.push({ms:performance.now()-start,edit:owner!==pages,lod:meshLod})
    if(timings.length>128)timings.shift()
    return {key,x,z,lod,meshLod,atRevision:pages.revision,mesh,serial:++serial,
      items:land.entities(x,z).filter(q=>!removed.has(q.id))}
  }
  const stream=worldStream({...streaming,seed:data.seed,loadSector:load,onError:e=>{error=e}})
  function itemPose(q,interactive=false){return loosePose(itemPoses,q,interactive)}
  function entities(map=active) {return [...map.values()].filter(p=>!p.lod).flatMap(p=>p.items).map(q=>itemPose(q,true)).filter(Boolean)}
  const refit=physics.sync
  const solidsFor=(solids,map)=>[...solids,...entities(map).filter(q=>q.kind==='tree').map(q=>({
      id:q.id,x:q.x,z:q.z,bottom:q.y-.22,top:q.y+2.8,r:.18
    }))]
  function sync(solids=obstacles) {
    ready()
    try {physics.sync(solidsFor(solids))}
    catch(e){refit(solidsFor(obstacles));throw e}
    obstacles=solids
    changed++
  }
  let fatal,closed=false
  function ready(){
    if(closed)throw Error('Mundo encerrado. Reabra o jogo antes de continuar.')
    if(fatal)throw fatal
  }
  // Record the intent before calling Rapier. A wrapper can throw after
  // mutation. Normalize uncertain removals to absence before rebuilding.
  function swap(next) {
    const nextPoses=looseGround.prepare(next,itemPoses,itemMatter,active)
    const added=[],retired=[],count=physics.terrainCount
    try {
      for(const [key,q] of next) if(!q.lod && active.get(key)!==q) {
        check(q.meshLod===0,'Reduced terrain cannot become a native collider')
        added.push(q.serial)
        physics.addTerrain(q.serial,q.mesh.vertices,q.mesh.indices)
      }
      for(const [key,q] of active) if(!q.lod && next.get(key)!==q){
        retired.push(q)
        check(physics.removeTerrain(q.serial),'Missing terrain collider')
      }
      physics.sync(solidsFor(obstacles,next))
      check(physics.terrainCount===count+added.length-retired.length,'Terrain count mismatch')
    } catch(e) {
      try{
        for(const id of added.reverse())physics.removeTerrain(id)
        for(const q of retired.reverse()){
          physics.removeTerrain(q.serial)
          physics.addTerrain(q.serial,q.mesh.vertices,q.mesh.indices)
        }
        refit(solidsFor(obstacles))
        check(physics.terrainCount===count,'Incomplete terrain rollback')
      }catch(recovery){
        fatal=new AggregateError([e,recovery],'Falha ao restaurar o terreno. Gravação bloqueada. Reabra o último save.')
        throw fatal
      }
      throw e
    }
    active.clear()
    for(const [k,q] of next) active.set(k,q)
    itemPoses=nextPoses
    changed++
  }
  function update(observer=player) {
    ready()
    if(error)throw error
    land.history?.warm(observer.x,observer.z,27)
    stream.update(observer)
    const here=region(observer.x,observer.z)
    if(revision!==stream.revision||here!==focus) {
      const [cx,cz]=here.split(',').map(Number)
      const next=new Map()
      for(const p of stream.values()) {
        const prev=active.get(p.key)
        // A resident edit supersedes a descriptor still held by worldStream.
        let q=prev?.source===p || prev===p ? prev :
          p.atRevision===pages.revision ? p : {...load(p.key,p),source:p}
        // The scheduler retains the outgoing visual until its reduced mesh
        // arrives. Retire native authority immediately on losing the near ring.
        const far=Math.max(Math.abs(cx-p.x),Math.abs(cz-p.z))>1
        if(!p.lod && q.lod!==Number(far))q={...q,lod:Number(far),source:p}
        next.set(q.key,q)
      }
      swap(next)
      focus=here
      revision=stream.revision
    }
  }
  async function settle(observer=player) {
    do {update(observer);await Promise.resolve();await Promise.resolve()} while(stream.backlog)
    update(observer)
  }
  function editable(x,z) {return active.get(region(x,z))?.lod===0}
  let pending=null
  function atomic(run,store) {
    ready()
    if(pending)return run()
    const initial={...data,bag:{...data.bag},beds:data.beds.slice(),buildings:data.buildings.slice()}
    const plants=data.beds.map(b=>({...b})), old=new Map(active), harvested=[...removed], prior=obstacles,priorPoses=itemPoses,priorMatter=itemMatter
    const grounded=player.grounded,support=player.support, undo=pending=[]
    try {
      return pages.atomic(()=>{
        const result=run()
        if(store?.()?.then)throw Error('Save must be synchronous')
        return result
      })
    } catch(e) {
      for(const f of undo.reverse())f()
      active.clear()
      for(const [k,q] of old)active.set(k,q)
      removed.clear()
      for(const id of harvested)removed.add(id)
      for(const k of Object.keys(data))if(!Object.hasOwn(initial,k))delete data[k]
      Object.assign(data,initial)
      initial.beds.forEach((b,i)=>Object.assign(b,plants[i]))
      obstacles=prior
      itemPoses=priorPoses;itemMatter=priorMatter
      player.grounded=grounded
      if(support===undefined)delete player.support;else player.support=support
      refit(solidsFor(prior))
      changed++
      throw e
    } finally {pending=null}
  }
  function edit(request) {
    if(!pending)return atomic(()=>edit(request))
    const [gx,,gz]=request.center
    check(editable(gx*cell,gz*cell),'Região indisponível')
    return applyEdit(pages.prepare(request))
  }
  function applyEdit(tx) {
    if(!pending)return atomic(()=>applyEdit(tx))
    check(!tx.denied,'Trabalho insuficiente')
    const oldItemPages=new Map(active),next=new Map(active)
    for(const k of tx.keys) {
      const old=active.get(k)
      if(old)next.set(k,{...load(k,old,tx),source:old.source??old})
    }
    // Reuse the heightfield host's reversible Rapier shape swap. Keep
    // the original ids live through refit and the single durable write.
    for(const [k,q] of next){
      const old=active.get(k)
      if(q===old)continue
      if(!q.lod){
        check(q.meshLod===0,'Reduced terrain cannot become a native collider')
        const stage=physics.stageTerrainPartEdit(old.serial,q.mesh.vertices,q.mesh.indices)
        pending.push(()=>stage.rollback())
        stage.commit()
        q.serial=old.serial
      }
      active.set(k,q)
    }
    sync()
    tx.commit()
    itemMatter=pages.snapshot()
    itemPoses=looseGround.prepare(active,itemPoses,itemMatter,oldItemPages)
    if(typeof __TEST__==='undefined'||__TEST__||(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__))options.afterTerrainEdit?.(tx)
    if(player.grounded&&!physics.probeAdoption(player,fixedStep,{dx:0,dz:0})){
      player.grounded=false;player.support=0 // same no-support sentinel as native resolveMovement
    }
    return tx.items??tx.item
  }
  function remove(id) {
    if(!pending)return atomic(()=>remove(id))
    const q=entities().find(v=>v.id===id)
    check(q && !removed.has(id),'Recurso indisponível')
    removed.add(id)
    const page=active.get(region(q.x,q.z))
    active.set(page.key,{...page,source:page.source??page,items:page.items.filter(v=>v.id!==id)})
    sync()
  }
  // A narrow edited pit can support the capsule on steep native faces
  // without walkable grounding. Observe the real controller's results,
  // never manufacture grounded/support. Only the host's widening tool
  // action may use this bounded stationary bracing witness.
  const brace=[]
  function bracedSupport(){
    if(player.grounded||brace.length!==8||player.vy>0)return null
    const first=brace[0],last=brace.at(-1)
    if(last.tick!==data.tick||first.revision!==pages.revision||first.changed!==changed)return null
    const ys=brace.map(q=>q.y),rangeY=Math.max(...ys)-Math.min(...ys)
    const rangeXZ=Math.max(...brace.map(q=>Math.hypot(q.x-first.x,q.z-first.z)))
    // Over eight 60Hz ticks unimpeded descent from rest is ~8.7cm.
    // ≤8mm variation AND repeated lost gravity displacement establishes
    // native bracing, not a free-falling actor near its jump apex.
    if(rangeY>.008||rangeXZ>.015||brace.filter(q=>q.blocked).length<4)return null
    return {tick:last.tick,rangeY,rangeXZ,blockedTicks:brace.filter(q=>q.blocked).length}
  }
  function bracedWiden(center){
    const floor=top(player.x,player.z)?.center
    return !!bracedSupport()&&!!floor&&Array.isArray(center)&&center.length===3&&center.every(Number.isSafeInteger)&&
      center[1]>floor[1]&&Math.abs(center[0]-floor[0])+Math.abs(center[2]-floor[2])===1
  }
  function step(dx,dz,jump=false) {
    ready()
    const {x,z,y,vy,grounded}=player
    if(![-.45,.45].every(i=>[-.45,.45].every(j=>editable(x+dx+i,z+dz+j)))){brace.length=0;return false}
    physics.step(player,fixedStep,{dx,dz,jump})
    data.tick++
    if(!grounded&&!player.grounded&&!dx&&!dz&&!jump&&vy<=0&&player.vy<=0){
      const last=brace.at(-1)
      if(last&&(last.revision!==pages.revision||last.changed!==changed||last.tick!==data.tick-1))brace.length=0
      const intended=(vy-gameSpec.character.acceleration*fixedStep/2)*fixedStep
      brace.push({tick:data.tick,x:player.x,y:player.y,z:player.z,revision:pages.revision,changed,
        blocked:player.y-y>intended+1e-4})
      if(brace.length>8)brace.shift()
    }else brace.length=0
    return true
  }
  function surface(x,z) {
    if(!editable(x,z))return null
    const cast=(hi,lo)=>physics.sweepTerrainContact({x,y:hi,z},{x,y:lo,z},.012)?.contactPoint
    const hit=cast(8,.1)
    // A long, thin shape cast grazing two triangle edges may miss or
    // return the underside of the protected base. Re-query Rapier with
    // shorter overlapping intervals. Never synthesize a floor height.
    if(hit?.y>=cell)return hit
    for(let i=8;i>=1;i--){
      const local=cast(i*cell+.05,(i-1)*cell-.05)
      if(local?.y>=cell)return local
    }
    return null
  }
  function top(x,z) {
    const ix=Math.round(x/cell),iz=Math.round(z/cell)
    for(let i=7;i>0;i--) {
      const center=[ix,i,iz],item=pages.read(center)
      if(item)return {center,...item}
    }
    return null
  }
  function snapshot() {
    ready()
    const {x,y,z,vy,grounded}=player
    return structuredClone({...data,player:{x,y,z,vy,grounded},removed:[...removed].sort(),matter:pages.snapshot()})
  }
  return {onRollback(fn){check(pending);pending.push(fn)},get obstacles(){return solidsFor(obstacles)},
    timings,atomic,player,pages,land,data,physics,active,removed,entities,itemPose,remove,step,edit,applyEdit,editable,top,
    surface,snapshot,update,settle,sync,bracedSupport,bracedWiden,get changed(){return changed},get backlog(){return stream.backlog},
    dispose(){
      if(closed)return
      if(pending)throw Error('Transação do mundo em andamento.')
      closed=true
      // Retire authority before any resource port can throw or complete
      // late. Captured snapshots remain caller data; this visit cannot
      // authorize another edit, native tick or durable snapshot.
      const errors=[]
      for(const retire of [()=>stream.dispose(),()=>physics.dispose(),()=>looseGround.dispose()]){
        try{retire()}catch(error){errors.push(error)}
      }
      active.clear();itemPoses.clear();itemMatter=null
      if(errors.length===1)throw errors[0]
      if(errors.length)throw new AggregateError(errors,'Falha ao encerrar o mundo.')
    }}
}
