import {actors,humanRig,fittedOutfit,humanFeatures,groundActionMotion} from '@travessia/engine/humans'
import {Group,Color,Scene,HemisphereLight,PerspectiveCamera,WebGLRenderer} from '@travessia/engine/three'
import {rigidWorld} from '@travessia/engine/rigid-bodies'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {bodyClips,createBodyActions} from '@travessia/engine/body-actions'
import {bindProfile} from '../../studio/body-stage.js'
import {npcDocument,compileNpc,driveNpc} from '../../studio/body-npc.js'
import {previewHost} from '../../studio/body-preview.js'
await prepareCharacters()
const library=await actors(),dt=1/60
const stimulus=__REAR_SIDE__?{force:79,angle:-118}:{force:48,angle:-45}
const hit=__REAR_SIDE__?{x:79*Math.sin(-118*Math.PI/180),y:0,z:79*Math.cos(-118*Math.PI/180)}:
  {x:-48*Math.SQRT1_2,y:0,z:48*Math.SQRT1_2}
const stats=times=>[.5,.95,.99].map(p=>times.slice().sort((a,b)=>a-b)[Math.ceil(p*times.length)-1])
function character(group){
  const s=library.man,rig=humanRig(group,s)
  const mesh=fittedOutfit(rig,s,{coat:new Color(0x277989),trousers:new Color(0x233046),skin:new Color(0xc08763),shoes:new Color(0x201e25)})
  humanFeatures(rig,s,[])
  return {mesh,rig}
}
function free(root){
  root.traverse(p=>{p.geometry?.dispose();p.material?.dispose();p.skeleton?.dispose()})
}
// Snapshot the approved pre-acquisition pose once. Give each lane a distinct
// rig and body identity before attachment. No per-tick copying or reposing.
function acquire(){
  const group=new Group(),{mesh,rig}=character(group)
  const doc=npcDocument(bindProfile(library,'man'),{action:'free',terrain:'flat'})
  doc.commands=[{tick:40,move:0,turn:0,...stimulus}]
  const spec=compileNpc(doc),sim=previewHost(spec)
  const motion=groundActionMotion(rig,library.clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,library.clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:group,spec,resetMotion:motion.reset,
    sample(b,time,resolve,delta){pose(delta,b,spec.recipe,time,{resolve})}})
  let snapshot
  const attach=sim.physics.attachBody
  sim.physics.attachBody=args=>{
    const transforms=[group,rig.root,...rig.skeleton.bones].map(o=>[o.position.clone(),o.quaternion.clone(),o.scale.clone()])
    snapshot={args,transforms}
    return attach(args)
  }
  try{
    for(let t=0;t<=40;t++)sim.advance(dt,apply)
    if(!snapshot)throw Error('Missing physical pose')
    return snapshot
  }finally{model.dispose();sim.dispose();free(group)}
}
const seed=acquire()
const renderer=new WebGLRenderer({antialias:true})
renderer.setSize(1280,720)
const camera=new PerspectiveCamera(40,1280/720,.03,100)
const canvas=renderer.domElement
document.body.append(canvas)
async function run(count,mode,draw,sample=false,motorPolicy=null,steps){
  const readbacks=[],pixel=new Uint8Array(4)
  const gl=renderer.getContext()
  const initialHeap=performance.memory?.usedJSHeapSize
  const scene=new Scene()
  scene.add(new HemisphereLight(0xffffff,0xd4e0e4,2))
  const world=rigidWorld({step:1,resolution:64,height:()=>0},{contactHz:120})
  const leases=[],times=[],submit=[],states={},groups=[],resting=[]
  const active=Math.min(count,8)
  // The game applies the impulse on acquisition. Warming up the
  // articulated pose here changes the loaded foot before the strike.
  const warm=__REAR_SIDE__?0:24,duration=steps??(__REAR_SIDE__?360:240)
  let recruited=0,hipRecovery=0
  let liveHeap,resources
  let release=false
  try{
    for(let i=0;i<20;i++)world.step()
    camera.position.set(0,count>8?14:2.1,Math.max(5,active*3.5))
    camera.lookAt(0,.85,0)
    for(let i=0;i<count;i++){
      const group=new Group(),{rig}=character(group)
      const nodes=[group,rig.root,...rig.skeleton.bones]
      seed.transforms.forEach(([p,q,s],idx)=>{
        nodes[idx].position.copy(p);nodes[idx].quaternion.copy(q);nodes[idx].scale.copy(s)
      })
      group.position.x+=4*(i%active-(active-1)/2)
      group.position.z-=4*Math.floor(i/active)
      group.updateMatrixWorld(true);scene.add(group)
      groups.push(group)
      if(!world.canAttachBody(15)){
        // Resident but not articulated. Run ordinary idle references
        // on the remaining real rigs and include their matrix/skin work.
        const pose=groundActionMotion(rig,library.clips,{floor:()=>0})
        const body={x:group.position.x,z:group.position.z,y:0,grounded:true,moving:0,travel:0}
        const intent={action:'idle',walking:false,grounded:true,heading:0}
        resting.push(()=>{pose(dt,body,intent);rig.skeleton.update()})
        continue
      }
      if(mode!=='plain'&&mode!=='integrated')throw Error('Use the actual controllers')
      const lease=world.attachBody({...seed.args,motorPolicy,recipe:{...seed.args.recipe,recovery:{...seed.args.recipe.recovery,bilateralReplant:mode==='integrated',loadFeedback:mode==='integrated'}},rig,id:i+1,adaptiveReach:mode==='integrated'})
      leases.push({lease,rig,rest:0,acted:false})
    }
    if(world.articulatedCount!==active*15||world.articulatedJoints!==active*14||active===8&&world.canAttachBody(15))
      throw Error('Capacity invariant')
    liveHeap=performance.memory?.usedJSHeapSize
    resources=[world.articulatedCount,world.articulatedJoints]
    for(let tick=-warm;tick<duration;tick++){
      const start=performance.now()
      for(const b of leases){
        if(tick===0)b.lease.impact(seed.args.recipe.segments[0].id,hit)
        b.rest=b.lease.frame?.state==='resting'?b.rest+1:0
        if(b.rest===24)b.lease.recover(true)
      }
      world.step()
      for(const idle of resting)idle()
      scene.updateMatrixWorld(true)
      for(const b of leases)b.rig.skeleton.update()
      const physics=performance.now()-start
      if(draw)renderer.render(scene,camera)
      if(sample&&tick>=0&&tick%30===0){
        const begin=performance.now()
        renderer.render(scene,camera)
        const issued=performance.now()
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        readbacks.push({tick,submit:issued-begin,fence:performance.now()-issued})
      }
      const total=performance.now()-start
      if(tick>=0){
        times.push(physics);submit.push(total)
        for(const b of leases){
          const f=b.lease.frame
          states[f.state]=(states[f.state]??0)+1
          if(f.armActive){recruited++;b.acted=true}
          if(b.acted&&f.state==='rising')hipRecovery++
        }
      }
      if(draw&&tick%8===0)await new Promise(ok=>setTimeout(ok,0))
    }
    if(renderer.getContext().isContextLost())throw Error('GL context')
  }finally{
    leases.forEach(b=>b.lease.dispose())
    release=!world.articulatedCount&&!world.articulatedJoints
    world.dispose()
    groups.forEach(free)
  }
  if(!release)throw Error('Lease leak')
  return {mode,count,active,...(sample?{readbacks}:{}),idle:resting.length,draw,warm,duration,states,stimulus,actorsRecruited:leases.filter(b=>b.acted).length,recruited,hipRecovery,release,resources,initialHeap,liveHeap,finalHeap:performance.memory?.usedJSHeapSize,ms:stats(times),msPerActor:stats(times.map(x=>x/count)),
    submit:stats(submit),times,submission:submit}
}
window.run=run
