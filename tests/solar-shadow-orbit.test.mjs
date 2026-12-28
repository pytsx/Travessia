import {test} from 'node:test'
import assert from 'node:assert/strict'
import {climate} from '@travessia/engine'
import {atmosphereDome,sceneLighting,daylight,dispose} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

const span=46
function fixture(quality,tolerance,duration){
  const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),starDir:[-.35,.55,-1]})
  const profile={
    quality,span,range:32,shadowOrbitTolerance:tolerance,
    fog:{color:0x728898,density:.024},
    sunlight:{color:0xfff8ef,intensity:3.12,fill:0xc8e5ff,ground:0x2c211b,ambient:1.12},
    rim:{color:0xffca9d,intensity:.55,position:[5,4,16]}
  }
  const {rig,applyWeather}=sceneLighting(scene,profile,{sky,quality})
  const tree=new T.Mesh(new T.BoxGeometry(.5,3,.5),new T.MeshPhongMaterial())
  tree.position.y=1.5;tree.castShadow=tree.receiveShadow=tree.userData.staticShadow=true
  let staticCaptures=0
  tree.userData.shadowCull=()=>staticCaptures++
  scene.add(tree)
  const eye=new T.PerspectiveCamera(73,16/9,.045,300)
  eye.position.set(0,2.5,7);eye.lookAt(0,0,0);eye.updateMatrixWorld()
  // Exercise the actual depth cache control path, with an instrumented GL
  // stand-in. Native raster proof is separate; no GPU performance inference.
  let target=null,staticDraws=0
  const gl={domElement:{width:384,height:216},getRenderTarget:()=>target,
    setRenderTarget:t=>target=t,clear(){},
    render(s,c){if(s===scene&&c===rig.camera&&target!==rig.map)staticDraws++}}
  const clock=climate({hour:6,seed:1912,daySeconds:duration})
  clock.set('clear')
  return {scene,sky,rig,eye,clock,applyWeather,
    draw(t){rig.update(t);rig.prepare(gl,eye)},
    get bakes(){return staticCaptures},get draws(){return staticDraws},
    dispose(){dispose(scene)}
  }
}
const tip=d=>new T.Vector2(-3*d.x/d.y,-3*d.z/d.y)
const percentile=(a,p)=>a.sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]
function measure(quality,tolerance,duration){
  const f=fixture(quality,tolerance,duration),steps=[]
  const current=new T.Vector3(),old=new T.Vector3()
  try {
    let lastBake=0,lastIntensity=0
    const texel=span/f.rig.map.width
    // 15 Hz render opportunity across the entire authored day. The actual
    // shadow control and matrix path are exercised, not a duplicate solver.
    for(let tick=0;tick<=duration*15;tick++){
      const t=tick/15,s=f.clock.update(t)
      f.applyWeather(s);f.draw(t)
      const dir=f.sky.uniforms.starDir.value
      assert.ok(f.rig.sun.position.equals(dir),'visible light stays continuous')
      if(f.bakes!==lastBake){
        assert.equal(f.bakes,lastBake+1)
        current.copy(f.rig.camera.position).sub(f.rig.camera.userData.snap).normalize()
        assert.ok(current.distanceTo(dir)<1e-10,'actual capture used current solar direction')
        if(lastBake&&lastIntensity>.3&&f.rig.sun.intensity>.3&&old.y>.25&&current.y>.25)
          steps.push(tip(old).distanceTo(tip(current))/texel)
        old.copy(current);lastIntensity=f.rig.sun.intensity;lastBake=f.bakes
      }else{
        current.copy(f.rig.camera.position).sub(f.rig.camera.userData.snap).normalize()
        assert.ok(current.distanceTo(old)<1e-10,'cached shadow camera remains stable')
      }
    }
    assert.equal(f.draws,f.bakes,'one static draw per real capture')
    return {bakes:f.bakes,rate:f.bakes/duration,p95:percentile(steps,.95),samples:steps.length}
  }finally{f.dispose()}
}
for(const quality of [0,1,2])test('smaller solar shadow steps at slower authored pace Q'+quality,t=>{
  const old=measure(quality,1,360),slow=measure(quality,undefined,1800),smooth=measure(quality,.4,1800)
  assert.ok(old.samples>100&&slow.samples>100&&smooth.samples>100)
  assert.ok(smooth.rate<old.rate*.65,JSON.stringify({old,slow,smooth}))
  assert.ok(smooth.rate>slow.rate*1.9,JSON.stringify({old,slow,smooth}))
  assert.ok(smooth.p95<slow.p95*.60,JSON.stringify({old,slow,smooth}))
  assert.ok(smooth.p95<1.05,JSON.stringify({old,slow,smooth}))
  t.diagnostic(JSON.stringify({old,slow,smooth}))
})

test('explicit invalidation, camera anchor and dynamic captures are independent of solar tolerance',()=>{
  for(const tolerance of [undefined,1,.4]){
    const f=fixture(1,tolerance,1800)
    try{
      f.applyWeather(f.clock.update(200))
      f.draw(0);assert.equal(f.bakes,1)
      f.draw(.2);assert.equal(f.bakes,1);assert.equal(f.rig.captures,1)
      f.rig.invalidate();f.draw(.201);assert.equal(f.bakes,2)
      f.eye.position.x+=20;f.eye.updateMatrixWorld();f.draw(.202);assert.equal(f.bakes,3)
      const actor=new T.Mesh(new T.BoxGeometry(),new T.MeshPhongMaterial())
      actor.castShadow=true;f.scene.add(actor)
      f.draw(.3);assert.equal(f.bakes,3);assert.equal(f.rig.captures,4)
      f.draw(.31);assert.equal(f.rig.captures,4)
      f.draw(.4);assert.equal(f.rig.captures,5)
      assert.equal(f.bakes,3)
    }finally{f.dispose()}
  }
})

test('solar tolerance refuses unbounded or invalid settings before allocating a rig',()=>{
  for(const tolerance of [0,.24,1.01,Infinity,NaN,null,'0.4']){
    const scene=new T.Scene()
    assert.throws(()=>daylight(scene,{sky:{starDir:{value:new T.Vector3(0,1,0)}},shadowOrbitTolerance:tolerance}),RangeError)
    assert.equal(scene.children.length,0)
  }
})
