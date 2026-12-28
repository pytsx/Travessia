import {test} from 'node:test'
import assert from 'node:assert/strict'
import {canvasBackbuffer} from '../studio/canvas-size.js'
function fake(width,height,ratio){
  let logical=[width,height],dpr=ratio,calls=0
  const domElement={width:Math.floor(width*ratio),height:Math.floor(height*ratio)}
  return {domElement,get calls(){return calls},getPixelRatio:()=>dpr,getSize:v=>v.set(...logical),
    setDrawingBufferSize(w,h,p){calls++;logical=[w,h];dpr=p;domElement.width=Math.floor(w*p);domElement.height=Math.floor(h*p)}}
}
test('same logical and backing dimensions are not reassigned at non-unit DPR',()=>{
  const renderer=fake(421,253,1.25),resize=canvasBackbuffer(renderer)
  for(let i=0;i<100;i++)assert.equal(resize(421,253),false)
  assert.deepEqual(renderer.domElement,{width:526,height:316});assert.equal(renderer.calls,0)
})
test('real resize, effective DPR change and external backing change each update exactly once',()=>{
  const renderer=fake(320,180,1),resize=canvasBackbuffer(renderer)
  assert.equal(resize(400,200,1),true)
  assert.equal(resize(400,200,1),false)
  // Same physical dimensions but different logical extent/DPR needs viewport update.
  assert.equal(resize(320,160,1.25),true)
  assert.equal(resize(320,160),false)
  renderer.domElement.width=1
  assert.equal(resize(320,160),true)
  assert.equal(resize(320,160),false)
  assert.deepEqual(renderer.domElement,{width:400,height:200});assert.equal(renderer.calls,3)
})
