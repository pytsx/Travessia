import { groundActionMotion } from '../../engine/src/humans.js'
import { compileBodyRecipe } from '../../engine/src/body-catalog.js'
import { createBodyActions, bodyClips } from '../../engine/src/body-actions.js'
import { bindHumanoidBody } from '../../engine/src/articulation/controller.js'
import { createBodySupport, humanoidBody } from '../../engine/src/articulation/public.js'
import { createArticulatedContacts } from '../../engine/src/articulated-contacts.js'
import { swordPoses, bladeOrigin } from '../../games/divina-comedia/src/sword-lunge.js'
import { gameSpec } from '../../games/divina-comedia/game.js'
import { rigidWorld, rigidStep } from '../../engine/src/rigid-bodies.js'
import { Vector3 } from 'three'

// Only bundled by --test --trials. Use the live game, real skinned hero,
// native KCC, scenery, camera and existing renderer. Freeze one intent sample.
export function inspectBody({x,z,yaw}) {
  const { game:g,view }=window.lab
  const { hero }=view.cast, p=g.p
  Object.assign(p,{x,z,yaw,grounded:true,y:0,vy:0,support:0,moving:0,travel:yaw})
  for(let i=0;i<6;i++)g.character.step(p,1/60,{dx:0,dz:0})
  hero.run.reset()
  for(let i=0;i<16;i++)view.cast.show(hero,p,1+i/60,true)
  const root=hero.group.getObjectByName('Humano')
  let mesh
  root.traverse(o=>{if(o.isSkinnedMesh && (!mesh || o.geometry.attributes.position.count>mesh.geometry.attributes.position.count))mesh=o})
  const skeleton=mesh.skeleton
  const bones=Object.fromEntries(skeleton.bones.map(b=>[b.name,b]))
  const rig={root,bones,skeleton}
  const contacts=createArticulatedContacts({rig,mesh})
  const recipe=humanoidBody(rig,{mesh})
  const control=createBodySupport({rig,recipe,surfaces:g.character.surfaces,contacts})
  function skinClearance(id) {
    const {skinWeight,skinIndex}=mesh.geometry.attributes
    const xyz=new Vector3(), suffix=id.slice(-1)
    let gap=Infinity
    skeleton.update()
    for(let i=0;i<skinWeight.count;i++) {
      let weight=0
      for(let j=0;j<4;j++) {
        const name=skeleton.bones[skinIndex.array[4*i+j]].name
        if(name===id||name==='ball_'+suffix)weight+=skinWeight.array[4*i+j]
      }
      if(weight<.75)continue
      mesh.getVertexPosition(i,xyz).applyMatrix4(mesh.matrixWorld)
      gap=Math.min(gap,xyz.y-g.field.height(xyz.x,xyz.z))
    }
    return gap
  }
  const mark=()=>[p.x,p.y,p.z,p.hp,p.mana,p.support,p.yaw,g.time,g.shots.length]
  const before=mark(), h=g.field.height(x,z)+p.y+p.support
  const cam=view.cam
  cam.position.set(x-1.85,h+1.32,z+1.7)
  cam.lookAt(x,h+.77,z)
  cam.updateMatrixWorld(true)
  // Refresh the native sector selection at the proof camera before
  // freezing scenery. Teleporting only the actor leaves stale culling.
  view.animateLevel(view.age,0,cam)
  const draw=()=>{
    hero.group.updateMatrixWorld(true)
    view.cast.updateBatches()
    view.display.present(view.scene)
    return view.gl.domElement.toDataURL('image/jpeg',.94)
  }
  const compact=r=>({mode:r.mode,margin:r.base.margin,center:r.center,shift:r.shift,
    feet:r.contacts.map(({id,plane,signed,error,weight,bend})=>({id,plane,signed,error,weight,bend,skin:skinClearance(id)}))})
  const a=compact(control.sample({inspect:true})), imageA=draw()
  const b=compact(control.sample()), imageB=draw()
  return {a,b,imageA,imageB,before,after:mark(),camera:cam.matrixWorld.toArray(),grounded:p.grounded}
}

// Compare live mounts with the same fixed resolver used by sweep.advance.
// Never feed a measured render pose back into gameplay.
export function auditBodyActions(){
  const {game:g,view}=window.lab, {hero}=view.cast, p=g.p
  const saved={...p}, root=hero.group.getObjectByName('Humano')
  const blade=hero.group.getObjectByName('Espada do peregrino')
  const report={sword:[],palms:[],locked:true}
  let tick=0
  const mark=()=>[p.x,p.y,p.z,p.hp,p.mana,p.support,g.time,g.shots.length,g.data.blades]
  function show(third){
    view.cast.show(hero,p,10+(++tick)*rigidStep,third)
    hero.group.updateMatrixWorld(true)
    if(root.userData.bodyFrame)report.locked=false
  }
  try{
    Object.assign(p,{equipped:'sword',moving:0,grounded:true,hurt:0,cast:0,charge:0,swing:.2,shield:false})
    hero.run.reset()
    report.before=mark()
    for(const [variant,pose] of Object.entries(swordPoses)){
      for(const phase of [pose.window[0],(pose.window[0]+pose.window[1])/2,pose.window[1]]){
        const yaw=g.effectiveAim().yaw
        p.swordFrame={phase,yaw,variant,weight:pose.weight(phase)}
        const fixed=pose.toolPose(phase,bladeOrigin(g.field,p),yaw)
        for(const third of [true,false]){
          show(third)
          const mounted=pose.mountedPose(blade)
          report.sword.push({variant,phase,third,tip:mounted.tip.distanceTo(fixed.tip),base:mounted.base.distanceTo(fixed.base)})
        }
      }
    }
    Object.assign(p,{swordFrame:null,swing:0,equipped:'fire',charge:.4})
    for(const third of [true,false]){
      show(third)
      const source=third?hero.group:hero.run.viewmodel.root
      const points=['Chama','Chama suporte'].map(id=>source.getObjectByName(id).getWorldPosition(new Vector3()))
      report.palms.push({third,points,span:points[0].distanceTo(points[1])})
    }
    report.after=mark()
  }finally{
    Object.assign(p,saved)
    hero.run.reset()
  }
  return report
}

// Disposable free-mode proof. One shared rigid host for the scene, with
// the same field resolution and scenery as the KCC. The existing damage
// callback only requests an impulse, never a second damage application.
export function auditAcceptedImpact(){
  const {game:g,view}=window.lab, {hero}=view.cast, p=g.p
  if(!g.data.free || g.mode!=='play')throw Error('Requires a free-mode trial')
  Object.assign(p,{x:13.5,z:14.5,grounded:true,moving:0,yaw:Math.PI,
    y:0,vy:0,support:0,hurt:0,shield:false,dash:0,swing:0,cast:0,charge:0})
  for(let i=0;i<6;i++)g.character.step(p,rigidStep,{dx:0,dz:0})
  hero.run.reset()
  for(let i=0;i<16;i++)view.cast.show(hero,p,12+i*rigidStep,true)
  const root=hero.group.getObjectByName('Humano')
  let mesh
  root.traverse(o=>{if(o.isSkinnedMesh && (!mesh || o.geometry.attributes.position.count>mesh.geometry.attributes.position.count))mesh=o})
  const skeleton=mesh.skeleton
  const rig={root,bones:Object.fromEntries(skeleton.bones.map(b=>[b.name,b])),skeleton}
  const extent=Math.max(...gameSpec.world.size)/2+(gameSpec.world.margin??0)
  const world=rigidWorld({resolution:gameSpec.rules.collisionResolution,height:(x,z)=>g.field.height(x,z)},{extent})
  try{
    let id=0
    for(const o of g.obstacles)if(Math.hypot(o.x-p.x,o.z-p.z)<4+o.r)
      world.add({id:++id,shape:'cylinder',x:o.x,y:g.field.height(o.x,o.z),z:o.z,r:o.r,height:o.stepHeight||o.h||1.2})
    const recipe=humanoidBody(rig,{mesh})
    let body, calls=0
    const mark=()=>[p.x,p.y,p.z,p.mana,g.time,g.shots.length,g.data.blades]
    const before=mark(),hp=p.hp
    const source={x:p.x,y:p.y,z:p.z+1}
    const contact={onAcceptedDamage(){
      calls++
      body=world.attachBody({rig,recipe})
      body.impact(recipe.root,{x:0,y:0,z:-1})
    }}
    g.hurt(source,3,false,source,contact)
    g.hurt(source,3,false,source,contact)
    const states=[], samples=[]
    for(let i=0;i<180 && body;i++){
      world.step()
      const f=body.frame
      if(f.state!==states.at(-1))states.push(f.state)
      if(i%10===0)samples.push({tick:i,spin:f.spin,gap:f.gap,margin:f.margin,depth:f.penetration})
      if(body.handoff())break
    }
    return {calls,before,after:mark(),damage:hp-p.hp,expected:3*g.data.difficulty,states,samples}
  }finally{world.dispose();hero.run.reset()}
}

// Isolated to the test build. Borrow the native model during a frozen,
// empty-hand third-person review, then return every local transform.
export function reviewSocial(input){
  const {game:g,view}=window.lab, {hero}=view.cast,p=g.p
  const at=inspectBody(input)
  // Sample intent without a second terrain projection. #265 owns the feet.
  const {gait,action}=hero.group.getObjectByName('Humano').userData
  const root=hero.group.getObjectByName('Humano')
  let mesh
  root.traverse(o=>{if(o.isSkinnedMesh&&(!mesh||o.geometry.attributes.position.count>mesh.geometry.attributes.position.count))mesh=o})
  const skeleton=mesh.skeleton
  const rig={root,bones:Object.fromEntries(skeleton.bones.map(b=>[b.name,b])),skeleton}
  const clips=view.cast.art.tex.actors.clips
  const mark=()=>[p.x,p.y,p.z,p.hp,p.mana,p.support,p.yaw,g.time,g.shots.length,g.data.blades,...view.cam.matrixWorld.elements]
  const before=mark(),frames=[]
  const state=[root,...skeleton.bones].map(b=>[b,b.position.clone(),b.quaternion.clone(),b.scale.clone()])
  const restore=()=>{
    for(const [b,pos,q,scale] of state){b.position.copy(pos);b.quaternion.copy(q);b.scale.copy(scale)}
    root.updateWorldMatrix(true,true)
  }
  for(const style of [undefined,'observed']){
    const score=compileBodyRecipe({version:'1.0.0',style,steps:['wave','beckon','point','greet'].map(action=>({action,side:'l'}))})
    const native=groundActionMotion(rig,clips,{contextual:bodyClips,player:true})
    const pose=createBodyActions(rig,clips,native)
    const support=bindHumanoidBody(rig,g.character.surfaces)
    try{
      for(let i=-24;i<321;i++){
        support.sample(()=>{pose(1/60,p,score,Math.max(0,i/60),{grip:false,walking:false,heading:Math.PI-root.parent.rotation.y})})
        if(![38,130,221,289].includes(i))continue
        hero.group.updateMatrixWorld(true)
        view.cast.updateBatches()
        view.display.present(view.scene)
        const f=support.frame
        frames.push({style:style??'classic',tick:i,feet:f.contacts.filter(c=>c.planted).length,margin:f.base.margin,center:f.center,feetXYZ:f.contacts.map(c=>c.point),root:root.getWorldPosition(new Vector3()),depth:f.self?.after.max,
          image:view.gl.domElement.toDataURL('image/jpeg',.92)})
      }
    }finally{support.dispose();restore()}
  }
  Object.assign(root.userData,{gait,action})
  return {before,after:mark(),frames,grounded:at.grounded}
}
