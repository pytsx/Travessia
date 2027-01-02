import { motionRest } from '../../engine/src/motion-rest.js'
import { humanReference } from '../../engine/src/procedural-human.js'
// Pass a directory containing the six original CMU BVHs. No BVH, world
// translation or playable keyframe track is shipped to a character.
import {Bone,Quaternion,AnimationMixer,Vector3} from 'three'
import {BVHLoader} from 'three/addons/loaders/BVHLoader.js'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {shape} from '../../studio/motor/anatomy.js'

const rig=motionRest(humanReference('man').rig)
const target=rig.map(([name,,position,q])=>{
  const b=new Bone()
  b.name=name
  b.position.fromArray(position)
  b.quaternion.fromArray(q).normalize()
  return b
})
rig.forEach(([,p],i)=>{if(p>=0)target[p].add(target[i])})
const bind=target.map(b=>b.getWorldQuaternion(new Quaternion()))
const bones=Object.fromEntries(target.map(b=>[b.name,b]))
const map={pelvis:'Hips',spine_01:'Spine',spine_02:'Spine1',spine_03:'Spine1',neck_01:'Neck1'}
for(const [side,key] of [['l','Left'],['r','Right']]){
  for(const [bone,name] of Object.entries({clavicle:'Shoulder',upperarm:'Arm',lowerarm:'ForeArm',
    hand:'Hand',thigh:'UpLeg',calf:'Leg',foot:'Foot'}))map[bone+'_'+side]=key+name
}
function take(id,orientation){
  const bytes=readFileSync(join(process.argv[2]??'.cache/human',id+'.bvh'))
  const {skeleton,clip}=new BVHLoader().parse(bytes.toString())
  const root=skeleton.bones[0],mixer=new AnimationMixer(root),action=mixer.clipAction(clip).play()
  action.paused=true
  const sample=t=>{action.time=t;mixer.update(0);root.updateMatrixWorld(true)}
  sample(0)
  const source=Object.fromEntries(skeleton.bones.map(b=>[b.name,b]))
  const rest=Object.fromEntries(skeleton.bones.map(b=>[b.name,b.getWorldQuaternion(new Quaternion()).invert()]))
  const frames=[],height=[]
  for(let k=1;k<clip.duration*15;k++){
    sample(k/15)
    height.push(root.position.y)
    // Same world change from the T-pose as engine/tools/mocap.mjs.
    // The root is free to turn. Only the lengths and axes of our rig enter FK.
    target.forEach((b,i)=>{
      const name=map[b.name]
      if(!name)return
      const world=source[name].getWorldQuaternion(new Quaternion()).multiply(rest[name]).multiply(bind[i])
      b.quaternion.copy(b.parent.getWorldQuaternion(new Quaternion()).invert().multiply(world)).normalize()
    })
    const at=name=>bones[name].getWorldPosition(new Vector3())
    frames.push(shape((a,b)=>at(b).sub(at(a))))
  }
  const span=Math.max(...height)-height[0]
  const cross=p=>height.findIndex(v=>v>=height[0]+p*span)
  const begin=Math.max(0,cross(.12)-18),end=Math.min(frames.length,cross(.95)+8)
  if(end-begin<12||end>frames.length)throw Error('Janela CMU inválida '+id)
  return {id,orientation,sha256:createHash('sha256').update(bytes).digest('hex'),first:begin+1,frames:frames.slice(begin,end)}
}
for(const [split,offset] of [['train',0],['test',1]]){
  const clips=['prone','side','supine'].map((k,i)=>take('140_0'+([1,3,8][i]+offset),k))
  writeFileSync('docs/articulated/neural/rise-'+split+'.json',JSON.stringify({
    source:'CMU/140',hz:15,channels:['hip','knee','elbow','inclination'],clips})+'\n')
  for(const c of clips)console.log(c.id,c.frames.length,c.frames[0],c.frames.at(-1))
}
