import { createBodySupport } from './support.js'
import { createArticulatedContacts, humanoidContactProfile } from '../articulated-contacts.js'
import { humanoidBody } from './recipe.js'

// Bind the existing skinned actor, including its shared contact calibration.
// Only use this adapter when the native presentation does not already own it.
export function bindHumanoidBody(rig,surfaces,physics) {
  let mesh
  rig.root.traverse(o=>{
    if(o.isSkinnedMesh && o.skeleton===rig.skeleton &&
      (!mesh || o.geometry.attributes.position.count>mesh.geometry.attributes.position.count))mesh=o
  })
  if(!mesh)throw TypeError('Missing body mesh')
  const contacts=createArticulatedContacts({rig,mesh})
  const recipe=humanoidBody(rig,{mesh,contacts:{...humanoidContactProfile,segments:contacts.shapes}})
  return createArticulatedBody({rig,recipe,surfaces,physics,contacts})
}

// One fixed-tick pose owner. A host samples the existing motion composer
// through sampleIntent, then advances its shared rigidWorld exactly once.
// Two reusable pose buffers keep sampling and display independent.
function poseBuffer(rig) {
  const rows=[rig.root,...rig.skeleton.bones].map(b=>({
    b,p:b.position.clone(),q:b.quaternion.clone(),scale:b.scale.clone(),
  }))
  return {
    capture(){
      for(const {b,p,q,scale} of rows){p.copy(b.position);q.copy(b.quaternion);scale.copy(b.scale)}
    },
    apply(weight=1){
      for(const {b,p,q,scale} of rows) {
        b.position.lerp(p,weight)
        b.quaternion.slerp(q,weight)
        b.scale.lerp(scale,weight)
      }
      rig.root.updateWorldMatrix(true,true)
    },
  }
}

export function createArticulatedBody({rig,recipe,surfaces,physics,contacts,id,skinClearance,explicitHandoff=false,activeControl=false,fluidProfile,aquaticRecovery=false}) {
  if((aquaticRecovery||fluidProfile!==undefined)&&(!aquaticRecovery||!explicitHandoff||!fluidProfile))
    throw RangeError('Aquatic controller requires explicit handoff and gated fluid profile')
  if(typeof activeControl!=='boolean'||activeControl&&(!explicitHandoff||!recipe.recovery?.contactTransfer||aquaticRecovery))
    throw RangeError('Active control requires a dry contact-transfer host')
  const config=structuredClone(recipe)
  const loadShapes=new Map()
  if(explicitHandoff&&config.recovery?.contactTransfer&&contacts?.shapes){
    const shapes=contacts.shapes
    for(const {bones} of config.supports)for(let i=0;i<2;i++){
      const shape=shapes.find(s=>s.from===bones[i]&&s.to===bones[i+1])
      if(shape&&Number.isFinite(shape.radius)&&shape.radius>0&&shape.radius<=2&&
        Number.isFinite(shape.trim)&&shape.trim>=0&&shape.trim<=.3)loadShapes.set(shape.from,shape)
    }
  }
  const support=createBodySupport({rig,recipe:config,surfaces,contacts,skinClearance})
  const source=poseBuffer(rig), physical=poseBuffer(rig)
  let steerable=false, lease=null, blend=0, frame=null, sampled=false, disposed=false
  let adoption=null
  function bindRoot({root,at,rotation}){
    root.position.copy(root.parent.worldToLocal(at.clone()))
    root.quaternion.copy(root.parent.getWorldQuaternion(rotation.clone()).invert().multiply(rotation))
    physical.capture()
  }
  function reset(){
    adoption=null
    if(sampled)source.apply()
    sampled=false
    lease?.dispose()
    lease=null
    support.reset()
    blend=0
    frame=null
  }
  function sample(sampleIntent, options={}) {
    if(disposed)throw Error('Disposed articulated body')
    if(typeof sampleIntent!=='function')throw TypeError('Expected intent sampler')
    if(options.locked) {
      reset()
      sampleIntent()
      return null
    }
    if(lease){
      lease.setDistance(options.distance??0)
      physical.capture()
    }
    if(sampled)source.apply()
    steerable=options.travel?.turnRate!==undefined
    const loads=sampleIntent()
    source.capture()
    sampled=true
    if(lease) {
      if(!explicitHandoff && lease.frame?.state==='controlled' && lease.frame.displacement.length()<.14 && lease.handoff()){
        lease=null
        blend=1
      } else {
        lease.intent(rig)
        physical.apply()
        return lease.frame
      }
    }
    if(blend>0 && !explicitHandoff) {
      physical.apply(blend)
      blend=Math.max(0,blend-(options.dt??1/60)/.28)
    }
    // A steering actor may have landed mid-stride. Interpolate the
    // intent first, then solve the actual loaded shoes. Local quaternion
    // interpolation after IK can sweep a split stance through the floor.
    // A host can update an ancestor outside the pose buffer on the
    // first reference sample (e.g. remove its pre-impact hurt tilt).
    // Express the accepted pose in that final frame before reading IK.
    const adopted=adoption!==null
    if(adopted){
      physical.apply()
      bindRoot(adoption)
      adoption=null
    }
    const steering=explicitHandoff&&blend>0&&(steerable||adopted)
    if(steering)physical.apply(blend*blend*(3-2*blend))
    frame=support.sample({...options,loads:options.loads??loads,inspect:steering&&blend===1||options.inspect})
    // Host adoption already preserved the world pose. Ease *from* that
    // pose to a fitted reference. Never refit the captured physical pose
    // in the handoff tick (a second IK pass would move the pelvis).
    if(blend>0 && explicitHandoff){
      if(!steering)physical.apply(blend*blend*(3-2*blend))
      blend=Math.max(0,blend-(options.dt??1/60)/.32)
      if(frame)frame={...frame,mode:'handoff',remaining:blend}
    }
    return frame
  }
  function impact(segment,impulse,point,velocity) {
    if(disposed || !physics || !sampled || (!lease && !frame?.contacts.some(p=>p.planted)))return false
    if(lease)lease.impact(segment,impulse,point)
    else {
      const planted=activeControl?frame.contacts.filter(p=>p.planted).map(p=>p.id):undefined
      const next=physics.attachBody({rig,recipe:config,id,velocity,activeControl,planted,predictContacts:explicitHandoff,loadShapes,...(fluidProfile===undefined?{}:{fluidProfile,aquaticRecovery})})
      try{next.impact(segment,impulse,point)}catch(e){next.dispose();throw e}
      lease=next
    }
    return true
  }
  // The host owns the authority transfer. Accept only a confirmed KCC
  // move and preserve the physical root in world space across the reparent.
  function handoff(adopt){
    if(!lease || lease.frame?.state!=='controlled'||typeof adopt!=='function')return false
    const ticket=lease.prepareHandoff?.()
    if(lease.prepareHandoff&&!ticket)return false // Before host #313 probe.
    const root=rig.bones[config.root]
    const at=root.getWorldPosition(root.position.clone())
    const rotation=root.getWorldQuaternion(root.quaternion.clone())
    if(ticket){
      let accepted=false
      try{accepted=adopt(lease.frame.displacement.clone())===true}
      finally{if(!accepted)lease.cancelHandoff(ticket)}
      if(!accepted)return false
    }else if(adopt(lease.frame.displacement.clone())!==true)return false
    const pose={root,at,rotation}
    bindRoot(pose)
    if(activeControl)adoption=pose
    if(ticket){
      if(!lease.handoff(ticket))throw Error('Native handoff lost its pre-adopt permission')
    }else lease.handoff()
    lease=null
    blend=1
    support.reset(steerable)
    return true
  }
  function recover(allowed){
    return lease?.recover(allowed)??false
  }
  return {id,sample,impact,recover,handoff,reset,
    sectors:bounds=>lease?.sectors(bounds)??[],
    rebase(delta){
      if(lease)lease.rebase(delta)
      if(explicitHandoff)support.reset()
      // KCC anchors are collider-local. The host moves the rig parent,
      // terrain and authority together and resamples static support.
      frame=null
    },get dynamic(){return !!lease},get transferring(){return blend>0},get frame(){return lease?.frame??frame},get aquaticReceipt(){return lease?.aquaticReceipt??null},
    dispose(){if(!disposed){reset();disposed=true}}}
}
