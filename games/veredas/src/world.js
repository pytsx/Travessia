import { worldStream, fixedStep } from '@travessia/engine'
import { characterWorld, prepareCharacters } from '@travessia/engine/character-controller'
import { createVoxelPages } from '@travessia/engine/voxel-world'
import { gameSpec } from '../game.js'
import { start as authored } from './edition.js'
import { cell, landscape, region, size } from './land.js'

export const streaming = Object.freeze({radius:2, budget:1, size})
export const check = (condition,message='Save inválido') => { if (!condition) throw RangeError(message) }
export const uint = n => Number.isSafeInteger(n) && n>=0
export function generate(seed=gameSpec.world.seed) {
  return {version:1,generator:gameSpec.rules.generator,seed,tick:0,player:null,
    removed:[],bag:{},buildings:[],beds:[],matter:null}
}
export async function openWorld(save=generate()) {
  const data=structuredClone(save)
  check(data.version===1 && data.generator===gameSpec.rules.generator && uint(data.seed) &&
    data.seed<=0xffffffff && uint(data.tick) && data.tick<2**40)
  const land=landscape(data.seed), pages=createVoxelPages(land,data.matter)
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
    Math.max(Math.abs(player.x),Math.abs(player.z))<=50000 && player.y>0 && player.y<12 &&
    Math.abs(player.vy)<60 && typeof player.grounded==='boolean')
  const physics=characterWorld({height:()=>0},{...c,extent:50000,streamedTerrain:true,terrainOcclusion:true})
  const active=new Map()
  let serial=0, revision=-1, error, obstacles=[],changed=0,focus
  function load(key,{x,z,lod},owner=pages) {
    return {key,x,z,lod,atRevision:pages.revision,mesh:owner.mesh(x,z,lod),serial:++serial,
      items:land.entities(x,z).filter(q=>!removed.has(q.id))}
  }
  const stream=worldStream({...streaming,seed:data.seed,loadSector:load,onError:e=>{error=e}})
  function entities() {return [...active.values()].filter(p=>!p.lod).flatMap(p=>p.items)}
  function sync(solids=obstacles) {
    obstacles=solids
    physics.sync([...solids,...entities().filter(q=>q.kind==='tree').map(q=>({
      id:q.id,x:q.x,z:q.z,bottom:q.y-.22,top:q.y+2.8,r:.18
    }))])
    changed++
  }
  // Register every incoming native mesh first. A failed staging operation
  // leaves the old visible surface, colliders and ticket store untouched.
  function swap(next,commit) {
    const added=[]
    try {
      for(const [key,q] of next) if(!q.lod && active.get(key)!==q) {
        physics.addTerrain(q.serial,q.mesh.vertices,q.mesh.indices)
        added.push(q.serial)
      }
      commit?.()
    } catch(e) {
      for(const id of added)physics.removeTerrain(id)
      throw e
    }
    for(const [key,q] of active) if(!q.lod && next.get(key)!==q) physics.removeTerrain(q.serial)
    active.clear()
    for(const [k,q] of next) active.set(k,q)
    sync()
  }
  function update(observer=player) {
    if(error)throw error
    stream.update(observer)
    const here=region(observer.x,observer.z)
    if(revision!==stream.revision||here!==focus) {
      focus=here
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
      revision=stream.revision
    }
  }
  async function settle(observer=player) {
    do {update(observer);await Promise.resolve();await Promise.resolve()} while(stream.backlog)
    update(observer)
  }
  function editable(x,z) {return active.get(region(x,z))?.lod===0}
  function edit(request) {
    const [gx,,gz]=request.center
    check(editable(gx*cell,gz*cell),'Região indisponível')
    const tx=pages.prepare(request)
    check(!tx.denied,'Trabalho insuficiente')
    const next=new Map(active)
    for(const k of tx.keys) {
      const old=active.get(k)
      if(old)next.set(k,{...load(k,old,tx),source:old.source??old})
    }
    swap(next,tx.commit)
    return tx.item
  }
  function remove(id) {
    const q=entities().find(v=>v.id===id)
    check(q && !removed.has(id),'Recurso indisponível')
    removed.add(id)
    const page=active.get(region(q.x,q.z))
    page.items=page.items.filter(v=>v.id!==id)
    sync()
  }
  function step(dx,dz,jump=false) {
    const {x,z}=player
    if(![-.45,.45].every(i=>[-.45,.45].every(j=>editable(x+dx+i,z+dz+j))))return false
    physics.step(player,fixedStep,{dx,dz,jump})
    data.tick++
    return true
  }
  function surface(x,z) {
    if(!editable(x,z))return null
    return physics.sweepTerrainContact({x,y:8,z},{x,y:.1,z},.012)?.contactPoint??null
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
    const {x,y,z,vy,grounded}=player
    return structuredClone({...data,player:{x,y,z,vy,grounded},removed:[...removed].sort(),matter:pages.snapshot()})
  }
  return {player,pages,land,data,physics,active,removed,entities,remove,step,edit,editable,top,
    surface,snapshot,update,settle,sync,get changed(){return changed},get backlog(){return stream.backlog},
    dispose(){stream.dispose();physics.dispose();active.clear()}}
}
