import {Matrix4,Quaternion,Vector3} from 'three'
// Predeclared inputs. The controls and candidate share each initial state.
// All headings rotate the recorded world impulse around Y. A mirror reflects
// the whole scene, including the vector AFTER rotation, not just the labels.
export const reference=[
  ...[0,-5,-2,-1,-.5,.5,1,2,5].map(percent=>({percent,angle:0})),
  ...[-135,-90,-60,-45,-30,-15,-5,5,15,30,45,60,90,135,180].map(angle=>({angle,percent:0}))
]
const reserved=[[-75,-3],[-37,3],[-12,0],[0,1.5],[12,-3],[37,0],[75,3],[165,-1.5],
  [0,0,2],[15,-3,3],[-15,3,4],[0,0,5],[0,0,0,0],[-15,0,0,-8],[15,0,0,8],[0,0,0,14]]
export const validation=reserved.flatMap(([angle,percent,phase=0,slope],pair)=>
  [false,true].map(mirror=>({pair,mirror,angle,percent,phase,slope})))

const swap=id=>id.replace(/_([lr])$/,(_,s)=>s==='l'?'_r':'_l')
export function prepareTrial(take,{angle,percent,phase=0,slope,mirror=false},height){
  const {hit,frames,velocity,solids,bones}=take
  // The fixture contains the acquisition plus six intended gait samples.
  // Offset only the acquisition and shorten the stream. Never extend it.
  frames.splice(0,phase)
  const {x,y,z}=hit[1],a=angle*Math.PI/180,k=1+percent/100
  const vx=(x*Math.cos(a)+z*Math.sin(a))*k, vz=(z*Math.cos(a)-x*Math.sin(a))*k
  const s=mirror?-1:1
  hit[1]={x:s*vx,y:y*k,z:vz}
  velocity.x*=s
  const [, , , , , , , , , , , ,x0,,z0]=frames[0].parent
  const y0=height(x0,z0)
  // For plane controls, rotate the initial parent with the new support
  // normal about the stance origin. Keep the measured sole-to-floor gap.
  if(slope!=null){
    const t=Math.tan(slope*Math.PI/180),h=height
    height=(x,z)=>y0+(x-x0)*t
    const up=new Vector3(0,1,0),target=new Vector3(-t,1,0).normalize()
    for(const f of frames){
      const parent=new Matrix4().fromArray(f.parent),p=new Vector3().setFromMatrixPosition(parent)
      const q=new Quaternion().setFromUnitVectors(up.clone().transformDirection(parent),target)
      f.parent=parent.premultiply(new Matrix4().makeRotationFromQuaternion(q)).setPosition(p).toArray()
    }
    for(const b of solids)b.y+=height(b.x,b.z)-h(b.x,b.z)
  }
  if(mirror){
    for(const b of solids)b.x*=-1
    const indices=bones.map(id=>bones.indexOf(swap(id)))
    if(indices.includes(-1))throw Error('Unpaired anatomy')
    for(const f of frames){
      // X reflection on both sides of the local matrix, preserving det R=+1.
      for(const i of [1,2,4,8,12])f.parent[i]*=-1
      f.joints=indices.map(i=>{
        const [x,y,z,qx,qy,qz,qw]=f.joints[i]
        return [-x,y,z,qx,-qy,-qz,qw]
      })
    }
  }
  return (x,z)=>height(s*x,z)
}
