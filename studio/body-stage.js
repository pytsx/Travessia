import { driveNpc, fitNpcProfile } from './body-npc.js'
import * as research from '@travessia/engine/articulated-research-v1'
import * as T from '@travessia/engine/three'
import { humanRig, fittedOutfit, humanFeatures, groundActionMotion, firstPersonArms } from '@travessia/engine/humans'
import { createBodyActions, bodyClips } from '@travessia/engine/body-actions'
import { previewHost } from './body-preview.js'
import { bodyDebug, protectiveBody, bindHumanoidBody, createArticulatedBody, humanoidBody, validateBody } from '@travessia/engine/articulated-body'

function box(parent,color,x,y,z,w,h,d) {
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.75}))
  mesh.position.set(x,y,z)
  mesh.castShadow=mesh.receiveShadow=true
  parent.add(mesh)
  return mesh
}
export function bodyRoom(scene,sim) {
  scene.background=new T.Color(0x23333e)
  scene.fog=new T.FogExp2(0x23333e,.135)
  const key=new T.DirectionalLight(0xffebd3,2.6)
  key.position.set(-3,5,3)
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  key.shadow.normalBias=.008
  const back=new T.DirectionalLight(0xb8edff,2.1)
  back.position.set(1,3,-4)
  scene.add(key,back,new T.HemisphereLight(0xfbfcff,0xa7abb8,1.25))
  const floor=box(scene,0x354651,0,-.035,0,32,.06,32)
  const grid=new T.GridHelper(32,64,0x556a76,0x485b65)
  if(sim.ground){
    const roll=Math.atan(sim.ground.grade)
    floor.rotation.z=grid.rotation.z=roll
    floor.position.y=-.031/Math.cos(roll)
    grid.position.y=.001
    // Half-metre inlays make slip and travelled distance visible while
    // the camera tracks the actor. The surface follows the actual grade.
    for(let i=-4;i<=11;i++){
      const z=i*.5
      const line=box(scene,0x475d68,0,sim.floor(0,z)+.0005,z,4.35,.001,.009)
      line.rotation.z=roll
      line.castShadow=false
    }
    key.shadow.camera.left=-4
    key.shadow.camera.right=4
    key.shadow.camera.top=4
    key.shadow.camera.bottom=-4
    key.shadow.camera.updateProjectionMatrix()
    key.target.position.z=1.3
    scene.add(key.target)
  }
  scene.add(grid)
  for(const s of sim.solids){
    if(sim.ground){
      box(scene,0x506775,s.x,s.top/2,s.z,s.halfX*2,s.top,s.halfZ*2)
      box(scene,0xbcaa80,s.x,s.top-.01,s.z-s.halfZ-.001,s.halfX*2,.013,.002)
      continue
    }
    const seat=s.id==='seat'
    box(scene,seat?0x8c613f:0x54697a,s.x,s.top-.025,s.z,s.halfX*2,.05,s.halfZ*2)
    box(scene,0x21303a,s.x,(s.top-.05)/2,s.z,s.halfX*(seat?1.76:.68),s.top-.05,s.halfZ*(seat?1.76:.68))
    if (seat) box(scene,0x8c613f,s.x,.65,s.z-.15,.68,.52,.04)
  }
  const item=new T.Group()
  if(sim.object){
    scene.add(item)
    box(item,0xe57b28,0,.059,0,.17,.118,.15)
    box(item,0xffad4e,0,.10,0,.175,.012,.155)
    for(const z of [-.061,.061])box(item,0x262a32,0,.135,z,.02,.05,.02)
    box(item,0x303240,0,.16,0,.032,.032,.15)
  }
  return item
}

export function bindProfile(library,model,recipe,experimental=false){
  const bind=humanRig(new T.Group(),library[model])
  try{
    const profile=experimental?research.validateBody(recipe??research.humanoidBody(bind),bind):validateBody(recipe??humanoidBody(bind),bind)
    if(!recipe)(experimental?research.fitHumanoidIntentProfile:fitNpcProfile)(profile,bind,library[model])
    return profile
  }finally{bind.skeleton.dispose()}
}

// One rig, one simulation. 1P draws the native arm range from the same pose.
export function bodyStage(canvas,library) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.setScissorTest(true)
  const near=new T.PerspectiveCamera(86,1,.055,22)
  const far=new T.PerspectiveCamera(39,1,.04,32)
  let scene,sim,rig,mask,item,apply,rows,started,elapsed
  let physical,debug,npc,overlay=false,look,lookTime
  function clear(){
    if(!scene)return
    physical?.dispose()
    debug?.dispose()
    physical=debug=npc=null
    sim.dispose()
    rig.skeleton.dispose()
    scene.traverse(node=>{
      node.geometry?.dispose()
      node.shadow?.dispose()
      if(node.material)for(const material of [node.material].flat())material.dispose()
    })
    scene=null
  }
  function reset(spec,model,baseOnly){
    clear()
    look=undefined
    scene=new T.Scene()
    sim=previewHost(spec)
    item=bodyRoom(scene,sim)
    const person=new T.Group()
    scene.add(person)
    const source=library[model]
    rig=humanRig(person,source)
    const mesh=fittedOutfit(rig,source,{coat:new T.Color(0x277989),trousers:new T.Color(0x233046),
      skin:new T.Color(0xc08763),shoes:new T.Color(0x201e25)})
    humanFeatures(rig,source,[])
    mask=firstPersonArms(rig)
    const scale=spec.npc?.scale??1
    if(scale!==1)person.scale.setScalar(scale)
    const native=groundActionMotion(rig,library.clips,{...(spec.npc?.scale!==undefined?{scale}:{}),contextual:bodyClips,floor:sim.floor})
    // A retains the same contextual clip and foot solver. Only the
    // optional post-mixer composition is absent from the comparison.
    const baseline=(dt,body,{composeBody,...input})=>native(dt,body,input)
    const pose=createBodyActions(rig,library.clips,baseOnly&&!spec.npc?baseline:native)
    if(spec.npc){
      elapsed=0
      rows=[]
      started=false
      npc=driveNpc({rig,mesh,sim,person,spec,referenceOnly:baseOnly,resetMotion:native.reset,
        sample(body,t,resolve,dt){
          rows=pose(dt,body,spec.recipe,t,{resolve})
          started=true
        }})
      physical=npc.model
      apply=npc.apply
      debug=bodyDebug()
      scene.add(debug.lines)
      return
    }
    if(spec.impulse && !baseOnly){
      const recipe=spec.articulation??humanoidBody(rig)
      physical=createArticulatedBody({rig,recipe:spec.recipe.style==='observed'?protectiveBody(recipe):recipe,
        surfaces:sim.surfaces,physics:sim.physics})
      debug=bodyDebug()
      scene.add(debug.lines)
    }
    if(!baseOnly && !spec.impulse && spec.recipe.style==='observed' &&
       spec.recipe.steps.every(s=>s.def.category==='social') && !spec.walk.length){
      physical=bindHumanoidBody(rig,sim.surfaces,sim.physics)
    }
    let fired=false, attempted=false, restTicks=0
    started=false
    elapsed=0
    rows=[]
    apply=(body,t,resolve,dt)=>{
      person.position.set(body.x,body.y+body.support,body.z)
      function sample(){
        const status=pose(dt,body,spec.recipe,t,{resolve})
        if(!baseOnly)rows=status
      }
      // Warm the initial seated blend without advancing simulation or markers.
      if(!started){for(let i=0;i<24;i++)sample();started=true}
      if(physical){
        if(spec.stand && fired){
          restTicks=physical.frame?.state==='resting'?restTicks+1:0
          if(!attempted && restTicks>=24)attempted=physical.recover(true)
          if(attempted && physical.frame?.state==='controlled'){
            physical.handoff(delta=>{
              if(!sim.adopt(delta))return false
              person.position.set(body.x,body.y+body.support,body.z)
              return true
            })
          }
        }
        physical.sample(sample,{dt})
        if(spec.impulse && !fired && t>=.6){
          const [x,y,z]=spec.impulse
          fired=physical.impact(spec.articulation?.segments[0].id??'pelvis',{x,y,z})
        }
      }else sample()
    }
  }
  function advance(seconds) {
    do {
      const delta=Math.min(.12,seconds)
      const frame=sim.advance(delta,apply)
      elapsed=frame.elapsed
      seconds-=delta
    } while(seconds>1e-8&&!sim.frame.done)
    if(!started)sim.advance(1/60,apply)
    elapsed=sim.frame.elapsed
  }
  function render(){
    const width=Math.max(320,2*Math.round(canvas.clientWidth/2))
    const height=npc?Math.max(200,canvas.clientHeight):Math.round(width*.48)
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false)
    const z=sim.body.z
    if(sim.object)item.position.copy(sim.object)
    const eye=T.MathUtils.clamp(rig.bones.pelvis.getWorldPosition(new T.Vector3()).y+.735,1.04,1.62)
    near.position.set(sim.body.x,eye,z-.055-Math.max(0,1.56-eye)*.45)
    near.lookAt(sim.body.x,eye-.25,z+.55)
    far.position.set(sim.body.x-2.87,1.64,z+1.16)
    far.lookAt(sim.body.x,.91,z+.08)
    const cameras=npc?[]:[near,far]
    const frame=physical?.frame
    debug?.update(frame)
    if(npc){
      const focus=rig.bones.pelvis.getWorldPosition(new T.Vector3())
      const target=new T.Vector3(sim.body.x,sim.field.height(sim.body.x,z)+sim.body.support+.9,z)
      // Identical KCC camera in A/B. Follow displacement only in a fall.
      if(physical.dynamic){
        target.x=focus.x
        target.z=focus.z
        target.y+=Math.min(0,focus.y-target.y+.15)*.4
      }
      // Filter the camera only. The pelvis and contacts reflect this tick.
      if(!look||elapsed<lookTime)look=target.clone()
      else look.lerp(target,1-Math.exp(-12*(elapsed-lookTime)))
      lookTime=elapsed
      target.copy(look)
      const distance=Math.max(3.35,3.12*height/width)
      far.position.copy(target).addScaledVector(new T.Vector3(.77,.185,.61),distance)
      far.lookAt(target)
      mask(false)
      if(debug)debug.lines.visible=overlay
      far.aspect=width/height
      far.updateProjectionMatrix()
      renderer.setViewport(0,0,width,height)
      renderer.setScissor(0,0,width,height)
      renderer.render(scene,far)
    }else if(frame?.state){
      const head=rig.bones.Head
      const view=head.matrixWorld.clone().multiply(rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(head)])
      near.position.set(0,1.64,.045).applyMatrix4(view)
      near.position.y=Math.max(near.position.y,.085)
      near.lookAt(new T.Vector3(0,1.33,.9).applyMatrix4(view))
      far.position.copy(frame.center).add(new T.Vector3(-3.15,1.18,1.75))
      far.lookAt(frame.center)
    }
    // The native test recorder uses a fixed lens and tripod for both revisions.
    if(__TEST__ && canvas.reviewView){
      const floor=canvas.reviewView==='floor',close=canvas.reviewView==='close'
      far.position.set(floor?-3.92:close?-1.48:-1.22,floor?1.55:1.45,floor?2.52:close?1.26:3.04)
      far.lookAt(0,floor?.7:close?1.42:1.0,floor?1.18:0)
    }
    for(const [i,camera] of cameras.entries()){
      mask(i===0)
      if(debug)debug.lines.visible=i===1 && !(__TEST__ && canvas.reviewView)
      camera.aspect=width/(2*height)
      camera.updateProjectionMatrix()
      renderer.setViewport(i*width/2,0,width/2,height)
      renderer.setScissor(i*width/2,0,width/2,height)
      renderer.render(scene,camera)
    }
    const articulation=frame?{state:frame.state??frame.mode,height:frame.center.y,contacts:frame.contacts.length,
      mass:frame.mass,...(frame.protection!==undefined?{protection:frame.protection,braced:frame.braced}:{}),depth:frame.penetration??frame.self?.after.max??0,
      axes:frame.joints?.reduce((n,j)=>n+(j.axes?.length??1),0)??0,
      gap:frame.gap??Math.max(0,...frame.contacts.map(c=>c.error)),spin:frame.spin??0}:undefined
    if(npc&&articulation){
      const pads=frame.contacts.filter(c=>c.planted??c.pad)
      if(overlay&&frame.control){
        articulation.control=frame.control
        if(frame.motor)articulation.motor=frame.motor
        articulation.drives=frame.joints.filter(j=>['upperarm_l','lowerarm_l','calf_l'].includes(j.id))
      }
      Object.assign(articulation,{pads:new Set(pads.map(c=>c.id)).size,margin:frame.margin??frame.base.margin,
        event:physical.state.event,heading:npc.heading,owner:physical.state.owner,impacts:physical.state.impacts,recovery:physical.state.recovery,
        acceptedNs:physical.state.acceptedNs,returns:physical.state.returns})
    }
    return {elapsed,rows,articulation,done:sim.frame.done,body:sim.body,object:sim.object,held:sim.held,
      commits:sim.commits,draws:renderer.info.render.calls,camera:near.matrixWorld.elements}
  }
  function anatomy(model,recipe) {
    // Validate imports against a fresh bind before retiring the live view.
    const bind=humanRig(new T.Group(),library[model])
    try{return validateBody(recipe??humanoidBody(bind),bind)}
    finally{bind.skeleton.dispose()}
  }
  return {renderer,reset,advance,render,anatomy,get ticks(){return sim.ticks},showContacts(value){overlay=value},
    advanceTo(t){advance(Math.max(0,t-elapsed))},dispose(){clear();renderer.dispose()}}
}
