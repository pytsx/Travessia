// Game-owned first connection: original seeded Selva and Aqueronte remain
// intact except for a bounded road cut through their otherwise steep rims.
import { terrainGrid } from '@travessia/engine'
import { ribbonSurface } from '@travessia/engine/ribbon-surface'
import { extent } from './relevo.js'

export const FIRST_LINK = Object.freeze({
  id:'selva-aqueronte',from:0,to:1,offsetZ:-260,mouth:extent,
  entry:-43, arrival:43, width:6.4,
  encounter:Object.freeze([{id:8001,kind:'guarda',fraction:.31},{id:8002,kind:'arauto',fraction:.47}]),
})
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
// Same source terrain and side must keep identity on normal chapter retry.
// Weak ownership follows the existing bounded map cache.
const mouths=new WeakMap()
export function bridgeMouth(field, side) {
  if(side!==-1&&side!==1)throw new RangeError('Invalid mouth side')
  let bySide=mouths.get(field)
  if(!bySide)mouths.set(field,bySide=new Map())
  if(bySide.has(side))return bySide.get(side)
  const anchor=field.height(0,side*43)
  const cut=(x,z)=>ease((side*z-45)/9)*(1-ease((Math.abs(x)-4)/9))
  const bed=terrainGrid(extent,field.resolution,(x,z)=>{
    const w=cut(x,z)
    return field.bed(x,z)*(1-w)+anchor*w
  })
  const height=(x,z)=>cut(x,z)>0?bed.height(x,z):field.height(x,z)
  const mouth={...field,...bed,bed:bed.height,height,cameraHeight:(x,z)=>cut(x,z)>0?height(x,z):field.cameraHeight(x,z)}
  bySide.set(side,mouth)
  return mouth
}

// Used by both rendered geometry and native colliders. In world coordinates
// the source's north rim and destination's south rim are 116 metres apart.
export function campaignBridgeLayout(source,destination) {
  const a=bridgeMouth(source,-1),b=bridgeMouth(destination,1)
  const shift=FIRST_LINK.offsetZ, far=shift+extent
  const y0=a.height(0,-extent), y1=b.height(0,extent)
  const route=ribbonSurface([
    [0,y0,-extent],[0,y0,-extent-12],[7,y0+4,-extent-32],
    [19,(y0+y1)/2+7,-extent-60],[15,y1+4,far+29],[0,y1,far+12],[0,y1,far],
  ],{step:.6,width:u=>FIRST_LINK.width+3.2*Math.sin(Math.PI*u)**4})
  const height=(x,z)=>z>=-extent?a.height(x,z):z<=far?b.height(x,z-shift):(route.height(x,z)??-32)
  const region=(x,z)=>z>=-extent?a:z<=far?b:null
  function fieldAt(originZ) {
    const local=(x,z)=>({x,z:z+originZ})
    const map=(fn,fallback)=>(x,z)=>{const p=local(x,z),r=region(x,p.z);return r?r[fn](x,r===b?p.z-shift:p.z):fallback}
    return {...(originZ===0?a:b),height:(x,z)=>height(x,z+originZ),
      cameraHeight:(x,z)=>{const p=local(x,z),r=region(x,p.z);return r?r.cameraHeight(x,r===b?p.z-shift:p.z):height(x,p.z)},
      bank:map('bank',8),depth:map('depth',0),pace:map('pace',1),bridge:map('bridge',true),bed:(x,z)=>height(x,z+originZ),
      submerged(body,time,swell){const p=local(body.x,body.z),r=region(p.x,p.z);return r?r.submerged({...body,z:r===b?p.z-shift:p.z},time,swell):0},
      drift(body,time,dt,swell){const p=local(body.x,body.z),r=region(p.x,p.z);return r?r.drift({...body,z:r===b?p.z-shift:p.z},time,dt,swell):{dx:0,dz:0}},
    }
  }
  return {source:a,destination:b,route,shift,far,height,fieldAt}
}

// Exact regular grid triangulation, including the native engine diagonal.
export function bridgeTerrainMesh(field,offsetZ=0,resolution=288) {
  const size=resolution+1,vertices=new Float32Array(size*size*3),indices=new Uint32Array(resolution*resolution*6)
  let k=0,j=0
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const px=x*2*extent/resolution-extent,pz=z*2*extent/resolution-extent
    vertices.set([px,field.height(px,pz),pz+offsetZ],k);k+=3
    if(x<resolution&&z<resolution){const n=z*size+x;indices.set([n,n+size,n+1,n+1,n+size,n+size+1],j);j+=6}
  }
  return {vertices,indices}
}
