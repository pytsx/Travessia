import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {Matrix4,Quaternion,Vector3} from 'three'
import {prepareTrial,reference,validation} from '../tools/body-campaign/conditions.mjs'
const original=()=>JSON.parse(readFileSync(new URL('fixtures/bilateral-stance.json',import.meta.url)))
test('mirror swaps the sampled stance and reflects position, angular axes, motion, hit and ground together',()=>{
  const a=original(),b=original(),floor=(x,z)=>x*.2+z*.05
  const p=prepareTrial(a,{angle:37,percent:3},floor)
  const q=prepareTrial(b,{angle:37,percent:3,mirror:true},floor)
  assert.equal(q(-1,2),p(1,2))
  assert.equal(a.hit[1].x,-b.hit[1].x)
  assert.equal(a.velocity.x,-b.velocity.x)
  const m=new Matrix4().makeScale(-1,1,1)
  function foot(t,id){
    const f=t.frames[0],matrix=new Matrix4().fromArray(f.parent)
    for(const name of ['Humano','root','pelvis','thigh_'+id,'calf_'+id,'foot_'+id]){
      const bone=f.joints[t.bones.indexOf(name)]
      matrix.multiply(new Matrix4().compose(new Vector3().fromArray(bone),
        new Quaternion().fromArray(bone,3),new Vector3(1,1,1)))
    }
    return matrix
  }
  const expected=m.clone().multiply(foot(a,'l')).multiply(m)
  assert.deepEqual(foot(b,'r').elements,expected.elements)
  assert.ok(Math.abs(expected.determinant()-1)<1e-5)
  assert.equal(reference.length,24)
  assert.equal(validation.length,32)
  assert.ok(validation.every(x=>x.phase||x.slope!=null||
    !reference.some(y=>y.percent===x.percent&&y.angle===x.angle)))
})
