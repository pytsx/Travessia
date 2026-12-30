import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {Vector3,Quaternion} from 'three'
import {actor} from './body-rig.mjs'
import {bodyPool} from '../engine/src/articulation/dynamics.js'
import {soleReaction,loadedSole,solePressure} from '../engine/src/articulation/reaction.js'
import take from './fixtures/bilateral-stance.json' with {type:'json'}

// Native 15-segment body. Put a face at a measured distance from the
// left cuboid's support vertex, irrespective of the imported shoe bind.
function scene(kind,verify){
  const {rig}=actor()
  const world=new R.World({x:0,y:-9.81,z:0})
  const pool=bodyPool(world,24,()=>true)
  try{
    const recipe=structuredClone(take.recipe)
    recipe.recovery.bilateralReplant=true
    const mixed=kind==='pair'||kind==='mesh'
    let foot
    const lease=pool.attach({id:1,rig,recipe,
      velocity:mixed?{x:2,y:1,z:0}:{x:0,y:-.5,z:0},
      observeBody(_,parts){foot=parts.find(p=>p.s.id==='foot_l').collider}})
    assert.equal(pool.joints,14)
    assert.equal(lease.loadedFloor(),false)
    const {x,y,z}=foot.halfExtents(),q=new Quaternion().copy(foot.rotation())
    const at=new Vector3().copy(foot.translation())
    const points=[],indices=[]
    function face(rad,gap,height=.1){
      const rot=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),rad)
      const n=new Vector3(0,1,0).applyQuaternion(rot)
      const local=n.clone().applyQuaternion(q.clone().invert())
      const r=x*Math.abs(local.x)+y*Math.abs(local.y)+z*Math.abs(local.z)
      const o=at.clone().addScaledVector(n,-r-gap)
      if(kind==='mesh'){
        const i=points.length/3
        for(const [a,b] of [[-1,-1],[-1,1],[1,1],[1,-1]])
          points.push(...new Vector3(a*.17,0,b*.19).applyQuaternion(rot).add(o).toArray())
        indices.push(i,i+1,i+2,i,i+2,i+3)
        return
      }
      o.addScaledVector(n,-height/2)
      return world.createCollider(R.ColliderDesc.cuboid(.17,height/2,.19)
        .setRotation(rot).setTranslation(o.x,o.y,o.z).setFriction(0))
    }
    if(mixed)face(0,.001)
    if(kind==='step')face(0,.417)
    let surface=face(mixed?Math.PI/4:kind==='slope'?Math.PI/8:0,0,kind==='step'?.417:.1)
    if(kind==='mesh')surface=world.createCollider(R.ColliderDesc.trimesh(
      Float32Array.from(points),Uint32Array.from(indices)).setFriction(0))
    pool.before(1)
    world.step(undefined,pool.hooks)
    pool.after(1)
    verify(lease,surface,recipe.recovery.slope)
    world.removeCollider(surface,true)
    pool.revise({x:at.x,z:at.z,r:.4})
    assert.equal(lease.loadedFloor(),false)
    assert.equal(lease.handoff(),false)
    assert.equal(solePressure('foot_l',lease.frame.reactions),null)
    assert.equal(pool.joints,14)
  }finally{pool.dispose();world.free();rig.skeleton.dispose()}
}
for(const kind of ['pair','mesh'])test('unloaded flat face cannot borrow a steep impulse on one sole / '+kind,()=>{
  scene(kind,(lease,surface,slope)=>{
    const {contacts,reactions}=lease.frame
    const flat=contacts.find(c=>c.pad&&c.signed<=.002&&c.normal.y>=slope)
    const loaded=reactions.find(row=>row.id===flat?.id&&row.ns>0&&row.patch?.fixed)
    assert.ok(flat&&loaded,'old join returns a false positive on native contacts')
    assert.equal(loaded.patch.handle,surface.handle)
    assert.ok(loaded.patch.normal.y<slope)
    assert.equal(soleReaction(loaded),true)
    assert.equal(loadedSole(loaded,slope),false)
    assert.ok(reactions.every(row=>row.patch.normal.y<slope))
    if(kind==='mesh'){
      assert.equal(flat.handle,surface.handle)
      assert.notEqual(flat.subshape,loaded.patch.subshape)
    }else assert.notEqual(flat.handle,surface.handle)
    assert.equal(lease.loadedFloor(),false)
  })
})
for(const kind of ['step','slope'])test('own loaded face survives the slope check until removal / '+kind,()=>{
  scene(kind,(lease,surface,slope)=>{
    const {patch}=lease.frame.reactions.find(r=>r.id==='foot_l')
    assert.ok(patch.fixed&&patch.normal.y>=slope&&patch.impulse>0)
    assert.equal(patch.handle,surface.handle)
    assert.ok(Number.isFinite(patch.surfaceY))
    const pressure=solePressure('foot_l',lease.frame.reactions)
    assert.ok(Math.abs(pressure.y-patch.surfaceY)<1e-7)
    assert.ok(Math.hypot(pressure.x-patch.point.x,pressure.z-patch.point.z)<1e-7)
    if(kind==='step')assert.ok(Math.abs(patch.surfaceY-surface.translation().y-.417/2)<1e-6)
    assert.ok(patch.signed<=.002&&patch.solverGap<=.002)
    assert.equal(lease.loadedFloor(),true)
  })
})

test('a split tread contributes one pressure location per sole, weighted by vertical impulse',()=>{
  const row=(x,y,ns)=>({id:'shoe',ns,patch:{point:new Vector3(x,y+.001,-x),
    surfaceY:y,pad:true,fixed:true,handle:0,impulse:ns,signed:0,solverGap:0}})
  const a=row(0,0,1), b=row(1,.4,3),unloaded=row(2,10,5),dynamic=row(3,20,2)
  unloaded.patch.impulse=0
  dynamic.patch.fixed=false
  const pressure=solePressure('shoe',[a,b,dynamic,unloaded,{...a,id:'other'}])
  assert.ok(pressure.distanceTo(new Vector3(.75,.3,-.75))<1e-10)
  assert.equal(solePressure('shoe',[unloaded,dynamic]),null)
  assert.equal(b.patch.point.y,.401)
})
