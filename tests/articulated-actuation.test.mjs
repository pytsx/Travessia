import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import R from '@dimforge/rapier3d-compat'
import {bench,stats} from '../tools/actuation/bench.mjs'
import {recruit} from '../engine/src/articulation/recruitment.js'
import {motorStudy} from '../engine/src/articulation/cooperation.js'
import {loadedPatch} from '../engine/src/articulation/centroidal.js'

await R.init()
for(const kind of ['hinge','ball']){
  test(kind+' / opposed internal torques, release and an external contact',()=>{
    for(const sign of [-1,1]){
      const trial=sign<0?'inverted':'pulse'
      const a=stats(bench(kind,'current',trial)),b=stats(bench(kind,'brake',trial))
      assert.ok(b.initial*sign>0&&Math.abs(b.initial)<Math.abs(a.initial))
      assert.ok(b.drift<2e-5&&b.energy<a.energy&&Math.abs(b.end-sign*.15)<.002)
    }
    const free=bench(kind,'free','release'),released=bench(kind,'brake','release')
    assert.ok(Math.abs(released[9].rate[0]-free[9].rate[0])<1e-4)
    const a=stats(bench(kind,'current','contact')),b=stats(bench(kind,'brake','contact'))
    assert.ok(b.normal>0&&b.depth<a.depth)
    assert.ok(stats(bench(kind,'brake','stop')).peak<1.57)
  })
}

test('losing authority cancels previous spring recruitment',()=>{
  const axis={min:-1,max:1,configureMotor(){}},spec={stiffness:20,damping:3}
  recruit(axis,spec,1,0,1,1,10,.03,1/60)
  assert.ok(axis.k>0)
  assert.ok(recruit(axis,spec,1,0,1,0,10,.03,1/60)<1e-6)
  assert.equal(axis.activation,0)
  assert.equal(axis.k,0)
})

test('a motor can receive only one command per drive, including observation',()=>{
  const study=motorStudy()({},[],null,1/60,9.81,null,{})
  let count=0
  const motor={min:-1,max:1,configureMotor(){count++}}
  const issue=()=>study.issue({},motor,0,{stiffness:10,damping:1},.8,0,1,1,10)
  study.prepare()
  issue()
  assert.throws(issue,/Two commands/)
  study.prepare()
  issue()
  assert.equal(count,2)
})

test('a solver coefficient is not a tangential force, proximity is not load',()=>{
  const points=[],part={s:{id:'left'},role:'sole',
    collider:{rotation:()=>({x:0,y:0,z:0,w:1}),translation:()=>new Vector3(0,.2,0)},
    body:{velocityAtPoint:()=>new Vector3(.5,-1,0)}}
  const manifold={numSolverContacts:()=>2,solverContactFriction:i=>[.8,.35][i],
    numContacts:()=>3,contactDist:i=>[-.002,.01,.001][i],contactImpulse:i=>[0,9,2][i],
    localContactPoint2:i=>new Vector3(i,0,0)}
  loadedPatch(points,part,manifold,true,new Vector3(0,1,0),1/60)
  assert.equal(points.length,1)
  assert.deepEqual(points[0].point.toArray(),[2,.2,0])
  assert.equal(points[0].normalN,120)
  assert.equal(points[0].mu,.35)
  assert.equal(points[0].slip,.5)
})
