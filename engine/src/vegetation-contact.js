// Render and contact use the same authored pose of a catalogue rock.
// Projectile geometry uses the real static LOD0 surface, independently of
// the character's deliberately conservative walking/navigation footprint.
import {rockContactVertices,rockContactIndices} from './stone-contact-mesh.js'
const indices=new Uint32Array(rockContactIndices)
const cached=new WeakMap()
// Radial bound in units of the authored footprint, at any yaw.
let rockRadialRatio=0
for(let i=0;i<rockContactVertices.length;i+=3)rockRadialRatio=Math.max(rockRadialRatio,Math.hypot(rockContactVertices[i]*10,rockContactVertices[i+2]*6.7))
export const rockVegetationContactOverhang=r=>Math.max(0,r*(rockRadialRatio-1))
export function rockVegetationPose({x,y,z,r,h,spin}){
  return {x,y:y-.27*h,z,sx:10*r,sy:8*h,sz:6.7*r,yaw:spin||0}
}
export function rockVegetationContact(rock){
  const {x,y,z,sx,sy,sz,yaw}=rockVegetationPose(rock)
  if(![x,y,z,sx,sy,sz,yaw].every(Number.isFinite)||Math.min(sx,sy,sz)<=0)return null
  const prev=cached.get(rock)
  if(prev&&prev.x===x&&prev.y===y&&prev.z===z&&prev.sx===sx&&prev.sy===sy&&prev.sz===sz&&prev.yaw===yaw)return prev.solid
  const vertices=new Float32Array(rockContactVertices.length)
  let bottom=Infinity,top=-Infinity,r=0
  for(let i=0;i<vertices.length;i+=3){
    const vx=vertices[i]=rockContactVertices[i]*sx,vy=vertices[i+1]=rockContactVertices[i+1]*sy,vz=vertices[i+2]=rockContactVertices[i+2]*sz
    bottom=Math.min(bottom,vy);top=Math.max(top,vy);r=Math.max(r,Math.hypot(vx,vz))
  }
  const center=(bottom+top)/2
  for(let i=1;i<vertices.length;i+=3)vertices[i]-=center
  const solid={x,z,bottom:y+bottom,top:y+top,r,yaw,mesh:{vertices,indices}}
  cached.set(rock,{x,y,z,sx,sy,sz,yaw,solid})
  return solid
}
