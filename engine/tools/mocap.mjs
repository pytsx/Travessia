import { motionRest } from '../src/motion-rest.js'
import { humanReference } from '../src/procedural-human.js'
// Offline retargeting from the CMU public motion database (see license).
// Directional clips from observed gait/jump windows, 30 Hz, in-place root translation.
import * as T from 'three'
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'

const rig=motionRest(humanReference('man').rig)
const targets = rig.map(([name, parent, p, q]) => {
  const bone = new T.Bone()
  bone.name = name
  bone.position.fromArray(p)
  bone.quaternion.fromArray(q).normalize()
  return bone
})
rig.forEach(([,parent],i) => { if (parent >= 0) targets[parent].add(targets[i]) })
targets[0].updateMatrixWorld(true)
const targetRest = targets.map(b=>b.getWorldQuaternion(new T.Quaternion()))
const pelvis = targets.findIndex(b=>b.name==='pelvis')
const jointMap = {
  pelvis:'Hips',spine_01:'Spine',spine_02:'Spine1',spine_03:'Spine1',neck_01:'Neck1',Head:'Head',
}
for (const [s, side] of [['l','Left'],['r','Right']])
  Object.assign(jointMap, {
    ['clavicle_'+s]:side+'Shoulder', ['upperarm_'+s]:side+'Arm',
    ['lowerarm_'+s]:side+'ForeArm', ['hand_'+s]:side+'Hand',
    ['thigh_'+s]:side+'UpLeg', ['calf_'+s]:side+'Leg',
    ['foot_'+s]:side+'Foot', ['ball_'+s]:side+'ToeBase'
  })
const rounded = n=>Math.round(n*1e5)/1e5
const result = {}
const original = JSON.parse(gunzipSync(readFileSync('engine/assets/movimentos.gz')))
const fingers = original.idle[1].filter(([name]) => /^(index|middle|ring|pinky|thumb)_0[123]_[lr]\.quaternion$/.test(name))

for (const [id,file,start,end,loop,flight] of [
  ['walk','35_01',1.12,2.22,true,false],
  ['run','35_17',0.20,0.98,true,false],
  ['back','41_02',6.14,7.36,true,false],
  ['right','41_02',3.97,5.12,true,false],
  ['left','41_02',3.97,5.12,true,false],
  ['jump','16_05',1.08,1.60,false,true],
  ['land','16_05',1.60,2.02,false,false],
]) {
  const { skeleton, clip }=new BVHLoader().parse(readFileSync('.cache/human/'+file+'.bvh','utf8'))
  const root=skeleton.bones[0]
  const source=new Map(skeleton.bones.map(b=>[b.name,b]))
  const mixer=new T.AnimationMixer(root)
  const action=mixer.clipAction(clip).play()
  action.paused=true
  const sample=t=>{action.time=t;mixer.update(0);root.updateMatrixWorld(true)}
  sample(0)
  const rest=new Map(skeleton.bones.map(b=>[b.name,b.getWorldQuaternion(new T.Quaternion()).invert()]))
  sample(start)
  const begin=root.position.clone()
  sample(end)
  const finish=root.position.clone()
  const heading=Math.atan2(finish.x-begin.x,finish.z-begin.z)
  const facing=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-heading + (id === "back" ? Math.PI : file === "41_02" ? -Math.PI/2 : 0))
  const n=Math.ceil((end-start)*30)
  const times=Array.from({length:n+1},(_,i)=>rounded(i*(end-start)/n))
  const qs=targets.map(()=>[])
  const positions=[]
  // Use actual pelvis oscillation, not global trajectory. Flight elevation
  // belongs exclusively to the character controller.
  const ys=[]
  for(let i=0;i<=n;i++){sample(start+(end-start)*i/n);ys.push(root.position.y)}
  const mean=ys.reduce((a,b)=>a+b,0)/ys.length
  const groundY=loop?mean:17.8
  const sourceLeg=source.get('LeftLeg').position.length()+source.get('LeftFoot').position.length()
  const scale=(targets.find(b=>b.name==='calf_l').position.length()+targets.find(b=>b.name==='foot_l').position.length())/sourceLeg
  for(let i=0;i<=n;i++) {
    sample(start+(end-start)*i/n)
    const worlds=[]
    targets.forEach((bone,j)=>{
      const parent=rig[j][1]
      const name=jointMap[id==='left'?bone.name.replace(/_([lr])$/,(_,side)=>side==='l'?'_r':'_l'):bone.name]
      let world
      if(name) {
        // Apply the observed world-space change from the calibration T pose.
        world=source.get(name).getWorldQuaternion(new T.Quaternion())
          .multiply(rest.get(name)).premultiply(facing)
        if(id==='left') { world.y*=-1; world.z*=-1 }
        world.multiply(targetRest[j])
      } else {
        const bind=new T.Quaternion().fromArray(rig[j][3])
        world=parent>=0?worlds[parent].clone().multiply(bind):bind
      }
      worlds.push(world)
      const local=parent>=0?worlds[parent].clone().invert().multiply(world):world.clone()
      if(qs[j].length && qs[j].at(-1).dot(local)<0) local.set(-local.x,-local.y,-local.z,-local.w)
      qs[j].push(local.normalize())
    })
    const p=new T.Vector3().fromArray(rig[pelvis][2])
    const vertical=flight?0:T.MathUtils.clamp((root.position.y-groundY)*scale,-0.16,0.06)
    // The root bind rotates -90 degrees about X; its +Z axis is world +Y.
    p.z+=vertical
    positions.push(p)
  }
  if(loop) {
    // Distribute a small endpoint correction over the final 20% of the
    // captured stride, preventing a discontinuity when it wraps.
    for(const track of qs)
      for(let i=Math.ceil(n*.8);i<=n;i++)track[i].slerp(track[0],(i-n*.8)/(n*.2))
    for(let i=Math.ceil(n*.8);i<=n;i++) positions[i].lerp(positions[0],(i-n*.8)/(n*.2))
  }
  const tracks=targets.flatMap((b,j)=>jointMap[b.name]?[[b.name+'.quaternion',times,qs[j].flatMap(q=>q.toArray().map(rounded))]]:[])
  tracks.push(['pelvis.position',times,positions.flatMap(p=>p.toArray().map(rounded))])
  // The capture does not include individual fingers. Use the already licensed
  // neutral hand pose, never invent a finger capture.
  for (const [name,,values] of fingers)
    tracks.push([name,[0,rounded(end-start)],[...values.slice(0,4),...values.slice(0,4)]])
  result[id]=[rounded(end-start),tracks]
  console.log(id, times.length, 'frames', 'source',file,'heading',heading.toFixed(2),'stride',begin.distanceTo(finish)*scale)
}
writeFileSync('engine/assets/mocap.gz',gzipSync(JSON.stringify(result),{level:9}))
