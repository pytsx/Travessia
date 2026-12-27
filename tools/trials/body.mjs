import { createBodySupport, humanoidBody } from '../../engine/src/articulation/public.js'
import { createArticulatedContacts } from '../../engine/src/articulated-contacts.js'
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
