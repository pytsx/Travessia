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
function room(scene,sim) {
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
  box(scene,0x354651,0,-.035,0,32,.06,32)
  const grid=new T.GridHelper(32,64,0x556a76,0x485b65)
  scene.add(grid)
  for(const s of sim.solids){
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

// One rig, one simulation. 1P draws the native arm range from the same pose.
export function bodyStage(canvas,library) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.setScissorTest(true)
  const near=new T.PerspectiveCamera(86,1,.055,22)
  const far=new T.PerspectiveCamera(39,1,.04,32)
  let scene,sim,rig,mask,item,apply,rows,started,elapsed
  let physical,debug
  function clear(){
    if(!scene)return
    physical?.dispose()
    debug?.dispose()
    physical=debug=null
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
    scene=new T.Scene()
    sim=previewHost(spec)
    item=room(scene,sim)
    const person=new T.Group()
    scene.add(person)
    const source=library[model]
    rig=humanRig(person,source)
    fittedOutfit(rig,source,{coat:new T.Color(0x277989),trousers:new T.Color(0x233046),
      skin:new T.Color(0xc08763),shoes:new T.Color(0x201e25)})
    humanFeatures(rig,source,[])
    mask=firstPersonArms(rig)
    const native=groundActionMotion(rig,library.clips,{contextual:bodyClips,floor:()=>0})
    // A retains the same contextual clip and foot solver. Only the
    // optional post-mixer composition is absent from the comparison.
    const baseline=(dt,body,{composeBody,...input})=>native(dt,body,input)
    const pose=createBodyActions(rig,library.clips,baseOnly?baseline:native)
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
    const height=Math.round(width*.48)
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false)
    const z=sim.body.z
    if(sim.object)item.position.copy(sim.object)
    const eye=T.MathUtils.clamp(rig.bones.pelvis.getWorldPosition(new T.Vector3()).y+.735,1.04,1.62)
    near.position.set(sim.body.x,eye,z-.055-Math.max(0,1.56-eye)*.45)
    near.lookAt(sim.body.x,eye-.25,z+.55)
    far.position.set(sim.body.x-2.87,1.64,z+1.16)
    far.lookAt(sim.body.x,.91,z+.08)
    const cameras=[near,far]
    const frame=physical?.frame
    debug?.update(frame)
    if(frame?.state){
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
    return {elapsed,rows,articulation,done:sim.frame.done,body:sim.body,object:sim.object,held:sim.held,
      commits:sim.commits,draws:renderer.info.render.calls,camera:near.matrixWorld.elements}
  }
  function anatomy(model,recipe) {
    // Validate imports against a fresh bind before retiring the live view.
    const bind=humanRig(new T.Group(),library[model])
    try{return validateBody(recipe??humanoidBody(bind),bind)}
    finally{bind.skeleton.dispose()}
  }
  return {reset,advance,render,anatomy,dispose(){clear();renderer.dispose()}}
}
