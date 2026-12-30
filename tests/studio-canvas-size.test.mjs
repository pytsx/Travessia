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

import {Display} from '@travessia/engine/graphics'
import {resolution} from '../engine/src/resolution.js'

test('actual adaptive controller sizes a docked surface, not the window, at 75%',()=>{
  const adapt=resolution();let scale=1
  for(let time=0;time<=1400;time+=40)scale=adapt(time)
  assert.equal(scale,.75)
  const renderer=fake(634,399,1.25),cam={aspect:0,updates:0,updateProjectionMatrix(){this.updates++}}
  let surface={width:634,height:399,pixelRatio:1.25}
  const display={gl:renderer,cam,quality:1,scale:1,surfaceSize:()=>surface,resizeBackbuffer:canvasBackbuffer(renderer)}
  Display.prototype.resize.call(display)
  assert.equal(cam.aspect,634/399);assert.deepEqual(renderer.domElement,{width:792,height:498});assert.equal(renderer.calls,0)
  display.scale=scale;Display.prototype.resize.call(display)
  assert.deepEqual(renderer.domElement,{width:594,height:374});assert.equal(cam.aspect,634/399);assert.equal(renderer.calls,1)
  // Repeated observer, activation or adaptation at unchanged size is a no-op.
  Display.prototype.resize.call(display);assert.equal(renderer.calls,1)
  surface=null;Display.prototype.resize.call(display);assert.equal(renderer.calls,1)
  surface={width:700,height:410,pixelRatio:1.25};Display.prototype.resize.call(display)
  assert.deepEqual(renderer.domElement,{width:656,height:384});assert.equal(cam.aspect,700/410);assert.equal(renderer.calls,2)
  // HDR keeps its output at the unscaled surface size; history/internal world
  // scale belongs to the existing PostProcess renderer, not this backing store.
  display.post={};Display.prototype.resize.call(display)
  assert.deepEqual(renderer.domElement,{width:875,height:512});assert.equal(renderer.calls,3)
})
test('fullscreen Display retains legacy window/budget semantics at adaptive 75%',()=>{
  const prior=Object.fromEntries(['innerWidth','innerHeight','devicePixelRatio'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]))
  try{
    Object.assign(globalThis,{innerWidth:1120,innerHeight:760,devicePixelRatio:1.25})
    const renderer=fake(1120,760,1.25),cam={aspect:0,updateProjectionMatrix(){}}
    const display={gl:renderer,cam,quality:1,scale:.75,resizeBackbuffer:canvasBackbuffer(renderer)}
    Display.prototype.resize.call(display)
    assert.deepEqual(renderer.domElement,{width:1050,height:712});assert.equal(cam.aspect,1120/760)
    for(let i=0;i<10;i++)Display.prototype.resize.call(display)
    assert.deepEqual(renderer.domElement,{width:1050,height:712});assert.equal(renderer.calls,1)
    display.post={};Display.prototype.resize.call(display)
    assert.deepEqual(renderer.domElement,{width:1400,height:950});assert.equal(renderer.calls,2)
    // Same-size scene visits while HDR is active do not recreate the native
    // antialiased output. A real DPR, logical extent or scale change still does.
    for(let i=0;i<10;i++)Display.prototype.resize.call(display)
    assert.equal(renderer.calls,2)
    globalThis.innerWidth=1140;Display.prototype.resize.call(display)
    assert.deepEqual(renderer.domElement,{width:1423,height:948});assert.equal(renderer.calls,3)
    globalThis.devicePixelRatio=1;Display.prototype.resize.call(display)
    assert.deepEqual(renderer.domElement,{width:1140,height:760});assert.equal(renderer.calls,4)
    display.post=null;Display.prototype.resize.call(display)
    assert.deepEqual(renderer.domElement,{width:855,height:570});assert.equal(renderer.calls,5)
    renderer.domElement.width=1;Display.prototype.resize.call(display)
    assert.deepEqual(renderer.domElement,{width:855,height:570});assert.equal(renderer.calls,6)
  }finally{for(const [key,value] of Object.entries(prior)){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key]}}
})
