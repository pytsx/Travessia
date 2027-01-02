import { noise, random, waves } from '@travessia/engine'
import {valleyHistory} from './genesis.js'
import {sampleOak} from '@travessia/engine/natural-oaks'
import { edition } from './edition.js'
import {landClimatology,climateGeneratorKey,treeHabitatDensity} from './climatology.js'
import { prototypePhysicalMaterials as profiles } from '@travessia/engine/physical-materials'

export const cell = .75, size = 8*cell, water = 2.94
export const riverWaves=waves([[5,3,2,.018],[0,7,-1.45,.023]])
export const riverLevel=(x,z,weather)=>water+riverWaves.at(x,z,weather.time,weather.swell)
// The existing authored water strip is not a global sea level. This is
// only a footprint/surface query, not a finite-volume or moisture model.
export const riverHalfWidth=3.5
export function riverSurfaceAt(land,x,z,weather=null){
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x-land.river(z))>=riverHalfWidth)return null
  return weather?riverLevel(x,z,weather):water
}
export function riverWetAt(land,x,z,y,weather=null){
  const surface=riverSurfaceAt(land,x,z,weather)
  return surface!==null&&Number.isFinite(y)&&y<surface
}
export const region = (x,z) => Math.floor(x/size)+','+Math.floor(z/size)
export const names = {'dry-loam':'Terra','river-sand':'Areia','fractured-scree':'Rocha'}
export const distance = (p,q) => Math.hypot(p.x-q.x,p.z-q.z)

export function landscape(seed,climatologyKey=null,genesis=false,oakProfileVersion=0) {
  if((oakProfileVersion!==0&&oakProfileVersion!==1)||(!genesis&&oakProfileVersion))throw RangeError('Unsupported oak profile version')
  const climatology=landClimatology(seed,climatologyKey)
  const relief = noise(seed), bank = noise(seed^711), stone = noise(seed^8193)
  const river = z => 8.7 + 4*(bank(0,z/21)-bank(0,0)) + 1.8*Math.sin(z/13)
  const margin = (x,z) => Math.abs(x-river(z)) - 1.68 - .34*bank(x/12,z/8)
  const rise = (x,z) => Math.min(1,Math.hypot(x-3,z-3)/16)
  function baseHeight(x,z) {
    const slope = Math.max(0,Math.min(1,(margin(x,z)+1.5)/3))
    const h = .71*relief(x/12,z/12)+.32*relief(x/5,z/5)
    return 2.23 + slope*1.28 + h*rise(x,z)*slope + .09*relief(x/3,z/3)
  }
  const history=genesis?valleyHistory(seed,climatology,baseHeight,margin,water):null
  const site={},reliefChannel=['delta'],geology=['rock','sediment','wear']
  function heightAt(x,z){
    const h=baseHeight(x,z)
    if(!history)return h
    const influence=Math.min(1,Math.max(0,(Math.hypot(x-3,z-3)-7)/3))
    return h+influence*history.sampleAt(x,z,site,reliefChannel).delta
  }
  function materialAt(x,z) {
    if (margin(x,z)<1.14 || heightAt(x,z)<water+.06) return 0
    if(history&&Math.hypot(x-3,z-3)>7){
      const sample=history.sampleAt(x,z,site,geology)
      if(sample.sediment>.045&&margin(x,z)<5)return 0
      if(sample.rock+sample.wear>.68)return 2
      return 1
    }
    return Math.hypot(x-1.5,z-4.5)<.82 || (rise(x,z)>.6 && stone(x/5,z/5)>.45) ? 2 : 1
  }
  function entities(rx,rz) {
    const rng = random((seed^Math.imul(rx,73939133)^Math.imul(rz,19349663))>>>0)
    const items = []
    function add(kind,x,z,amount) {
      if(!amount && edition?.entities.some(e=>Math.hypot(e.x-x,e.z-z)<.68))return
      const id = [rx,rz,items.length].join(':')
      items.push({id,kind,x,z,amount,y:heightAt(x,z),variant:Math.floor(rng()*3),yaw:rng()*6.28})
    }
    for(const e of edition?.entities??[])if(e.kind!=='start' && region(e.x,e.z)===rx+','+rz)
      add(e.kind,e.x,e.z,e.size)
    if (!rx && !rz) {
      add('twig',2.05,2.85)
      add('stone',3.92,3.35)
      add('seed',3.25,1.48)
      add('tree',1.04,1.22)
      add('twig',4.68,4.65)
      add('stone',.62,3.36)
      return items
    }
    const authoredCount=items.length
    for(let i=0;i<7;i++) {
      const x=(rx+.1+.8*rng())*size,z=(rz+.1+.8*rng())*size
      if(heightAt(x,z)<water+.12 || items.some(q=>Math.hypot(q.x-x,q.z-z)<1.25)) continue
      add(i<2 && materialAt(x,z)===1 ? 'tree' : ['seed','twig','stone'][i%3],x,z)
    }
    if(!climatology)return items
    // Generate existing candidates first, including spacing and variants.
    // Independent stable habitat roll never perturbs the baseline RNG.
    const habitatRoll=random((seed^0x7ab316^Math.imul(rx,73939133)^Math.imul(rz,19349663))>>>0)
    return items.filter((q,i)=>{
      if(i<authoredCount||q.kind!=='tree')return true
      if(history){
        const site=history.sampleAt(q.x,q.z)
        if(habitatRoll()>=Math.min(1,site.canopy*1.32+.08*site.soil))return false
        const oak=oakProfileVersion===1?sampleOak(seed,q.x,q.z,site):null
        if(oak)q.oak=oak
        return true
      }
      return habitatRoll()<treeHabitatDensity(climatology.sampleAt(q.x,q.z))
    }).map((q,i)=>({...q,id:[rx,rz,i].join(':')}))
  }
  return {seed,mesher:'dual',...(history?{history}:{}),generatorKey:genesis?'veredas-regional-genesis-v1':climateGeneratorKey(climatologyKey),...(climatology?{climatology}:{}),cellSize:cell,materials:Object.keys(profiles),profiles,deepMaterial:2,
    heightAt,materialAt,margin,river,entities}
}
