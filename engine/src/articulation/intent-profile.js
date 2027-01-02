// Extracted from the approved interactive Studio NPC calibration. Keep the same measured bind profile.
import { Vector3 } from 'three'
import { protectiveBody } from './recipe.js'
export function fitHumanoidIntentProfile(profile,rig,source){
  source=source.detail??source
  const inverse=name=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(rig.bones[name])]
  const head=profile.segments.find(s=>s.from==='neck_01')
  function bounds(names){
    const indices=new Set(names.map(n=>rig.skeleton.bones.indexOf(rig.bones[n])))
    const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate(),v=new Vector3()
    for(let i=0;i<source.weights.length;i++){
      if(source.weights[i]<.6||!indices.has(source.joints[i]))continue
      v.fromArray(source.points,Math.floor(i/4)*3)
      lo.min(v)
      hi.max(v)
    }
    return {lo,hi}
  }
  const {lo,hi}=bounds(['Head'])
  head.end=lo.clone().lerp(hi,.5).applyMatrix4(inverse(head.from)).multiplyScalar(2).toArray()
  head.radius=Math.max(hi.y-lo.y,hi.z-lo.z)*.54
  head.joint.swing=[[-.45,.45],[-.4,.4]]
  for(const pad of profile.supports){
    const foot=pad.bones[2]
    const {lo,hi}=bounds([foot,foot.replace('foot','ball')])
    const sole=source.physics?.soles?.[foot.at(-1)]
    if(sole){
      // The loaded patch stops at the rolling edge of the toes.
      lo.y=sole.floor
      lo.z=sole.heel
      hi.z=sole.toe
    }
    const origin=new Vector3().setFromMatrixPosition(inverse(foot).clone().invert())
    pad.point=origin.setY(lo.y).setZ((hi.z+lo.z)/2).applyMatrix4(inverse(foot)).toArray()
    pad.halfLength=(hi.z-lo.z)*(sole ? .5 : .52)
  }
  for(const s of profile.segments){
    if(s.from.startsWith('thigh_'))s.joint.gather=-.75
    if(s.from.startsWith('calf_'))s.joint.gather=1.25
    if(s.from.startsWith('foot_'))s.joint.gather=-.44
  }
  profile.recovery={strength:1,seconds:8,slope:.8,ramp:.75,obliqueRecovery:true,trunkDamping:{parallel:.455,staggered:.465}}
  return profile
}


export function prepareHumanoidIntentProfile(articulation,rig,mesh,{rocker=false,contacts}={}) {
  const profile=protectiveBody(articulation)
  profile.recovery.contactTransfer=true
  // The attachment pivot stays at the neck. The sphere follows the skull,
  // including its orientation at the instant of transfer.
  const head=profile.segments.find(s=>s.from==='neck_01')
  const inverse=b=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(rig.bones[b])]
  const point=new Vector3().fromArray(head.end).multiplyScalar(.5)
    .applyMatrix4(inverse(head.from).clone().invert()).applyMatrix4(inverse('Head'))
  head.ballCenter={bone:'Head',point:point.toArray()}
  for(const id of profile.protection.contact){
    const segment=profile.segments.find(s=>s.id===id)
    // The catching surface slides under shear. A palm or sleeve
    // should not have the default rubber sole's grip.
    segment.friction=Math.min(segment.friction,.5)
    if(!profile.protection.contact.includes(segment.parent)){
      // The authored lower arm flexes about local -X. The seated arm
      // opens towards the front of the rig as the elbow absorbs load.
      const joint=segment.joint
      const authored=articulation.segments.find(s=>s.id===id).joint
      joint.min=Math.max(authored.min,-.18)
      joint.max=Math.min(authored.max,2.40)
      const within=angle=>Math.max(joint.min,Math.min(joint.max,angle))
      joint.response.start=within(.18)
      joint.response.yieldTo=within(1.34)
    }
  }
  // Lateral centre of the weighted shoe, in the sole's own frame.
  // Existing documents measured only the sagittal centre.
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes
  const v=new Vector3(),rims=new Map()
  for(const pad of profile.supports){
    const foot=pad.bones[2],tip=foot.replace('foot','ball')
    const lateral=new Vector3().fromArray(pad.normal).cross(new Vector3()
      .setFromMatrixPosition(inverse(foot).clone().multiply(inverse(tip).clone().invert()))).normalize()
    const pivot=new Vector3().fromArray(pad.point)
    const normal=new Vector3().fromArray(pad.normal)
    const along=lateral.clone().cross(normal)
    const rim=[]
    const arc=Array(13).fill(0),heel=Array(5).fill(0)
    let lo=Infinity,hi=-Infinity
    for(let i=0;i<skinWeight.array.length;i++){
      if(skinWeight.array[i]<.6)continue
      const bone=rig.skeleton.bones[skinIndex.array[i]].name
      if(bone!==foot&&bone!==tip)continue
      const x=v.fromBufferAttribute(position,Math.floor(i/4)).applyMatrix4(inverse(foot)).sub(pivot).dot(lateral)
      // Support function of the weighted toe profile. Precompute the
      // lowest point for 0..0.6 rad in 0.05 rad increments once per rig.
      if(rocker){
        const h=v.dot(normal),z=v.dot(along)
        if(h<=pad.radius)rim.push(Math.floor(i/4))
        for(let k=1;k<arc.length;k++)arc[k]=Math.max(arc[k],z-h/Math.tan(.05*k))
        for(let k=1;k<heel.length;k++)heel[k]=Math.max(heel[k],-z-h/Math.tan(.05*k))
      }
      lo=Math.min(lo,x)
      hi=Math.max(hi,x)
    }
    if(rocker){
      pad.rocker=arc
      pad.heel=heel
      rims.set(foot,rim)
    }
    if(lo<hi)pad.point=pivot.addScaledVector(lateral,(hi+lo)/2).toArray()
  }
  // The posterior rim contains mixed shank/foot weights. The lowest
  // material vertex can move even with an exactly stationary ankle.
  if(rocker&&contacts)contacts.soleVertex=(id,normal,out,index)=>{
    // Refresh the skinned mesh's bind inverse in the same host frame.
    // Updating bones alone leaves the previous KCC displacement in it.
    mesh.updateMatrixWorld(true)
    const read=i=>mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
    if(index!=null){out.copy(read(index));return index}
    let low=Infinity
    for(const i of rims.get(id)){
      const y=read(i).dot(normal)
      if(y<low){low=y;index=i;out.copy(v)}
    }
    return index
  }
  return profile
}
