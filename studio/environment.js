import * as T from '@travessia/engine/three'
import { worldClimate } from '@travessia/engine'
import { atmosphereDome, volume, sceneLighting } from '@travessia/engine/graphics'

// Authored data only; old v1 documents retain the lab grid.
export const environmentDefaults=Object.freeze({mode:'lab',weather:'clear',hour:10,ground:0x657949,hdr:false})
export const environmentModes=Object.freeze(['lab','outdoor'])
export const weatherModes=Object.freeze(['auto','clear','rain','storm','fog'])
export function validateEnvironment(value){
  if(value===undefined)return
  if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(k=>!Object.hasOwn(environmentDefaults,k))||
    !environmentModes.includes(value.mode)||!weatherModes.includes(value.weather)||
    !Number.isFinite(value.hour)||value.hour<0||value.hour>=24||
    !Number.isInteger(value.ground)||value.ground<0||value.ground>0xffffff||
    typeof value.hdr!=='boolean')throw Error('Ambiente inválido. Confira clima, hora, material e HDR.')
}
export function environmentValues(doc){return doc.environment??environmentDefaults}
const outdoorProfile=Object.freeze({
  quality:1,span:48,range:34,
  fog:{color:0xa1bdce,density:.016,layer:{height:34,variation:.10,frequency:.035,strength:.82}},
  sunlight:{color:0xffebc8,intensity:2.7,fill:0xbad8fa,ground:0x50514a,ambient:1.15,strength:.22},
  rim:{color:0xc4dffc,intensity:.25,position:[-8,14,6]},
})
export function createOutdoorEnvironment(scene,spec,doc){
  const values=environmentValues(doc)
  const clouds=volume()
  const sky=atmosphereDome(scene,{clouds,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44],cover:.72})
  const previousChildren=new Set(scene.children)
  const {rig,applyWeather}=sceneLighting(scene,outdoorProfile,{sky,quality:spec.visuals.quality})
  // Owned additions only; never dispose authored scene objects.
  const owned=scene.children.filter(o=>!previousChildren.has(o)&&o!==rig.sun&&o!==rig.hemisphere)
  let clock
  function reset(seed){clock=worldClimate({...spec.world,seed,hour:values.hour,weather:values.weather,daySeconds:3600})}
  reset(doc.seed)
  const material=new T.MeshStandardMaterial({color:values.ground,roughness:.92})
  return {
    material, reset,
    update(time){
      // Same climate scheduler; begin with settled authored weather, then
      // advance only in existing fixed simulation time.
      const state=clock.update(time+2.4)
      applyWeather(state)
      rig.update(time)
      return state
    },
    invalidate:()=>rig.invalidate(),
    dispose(){
      rig.dispose()
      sky.dispose()
      clouds.dispose()
      for(const o of owned){scene.remove(o);o.geometry?.dispose();o.material?.dispose();o.dispose?.()}
      material.dispose()
    },
  }
}
