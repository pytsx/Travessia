import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createFacialPresentation, facialRecipe, facialCatalog, speechTrack } from '@travessia/engine/facial'
import { speak, voiceMarkers, voiceSampleRate } from '@travessia/engine/procedural-voice'

const {outputFiles:[out]} = await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {actors,humanCharacter,fittedOutfit} from '@travessia/engine/humans'
    export {Group,Color,Vector3} from 'three'`},
  loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm',
})
const {actors,humanCharacter,fittedOutfit,Group,Color,Vector3} =
  await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
const data = await actors()
const recipe = (...layers) => ({version:1,layers})
function mannequin(model, jaw = true, bodyRecipe) {
  const rig = humanCharacter(new Group(),data,{character:{model,motion:'actions'},actions:['guard','talk','attack']},
    bodyRecipe ? {recipe:bodyRecipe} : undefined)
  const skin = new Color(0xc58b66)
  const body = fittedOutfit(rig,rig.source,{coat:skin,shoes:skin,trousers:skin,skin,fullHead:!jaw})
  const face = rig.face({skin:jaw ? skin : undefined})
  return {rig,body,face}
}

test('strict, portable v1 recipes, limits, stable priority, release and channel masks',()=>{
  const raw = recipe({emotion:'anger',duration:3,priority:3,mask:['brow']},{emotion:'surprise',duration:4})
  const frozen = facialRecipe(raw)
  assert.deepEqual(facialRecipe(JSON.parse(JSON.stringify(frozen))),frozen)
  assert.ok(Object.isFrozen(frozen.layers[0].mask) && Object.isFrozen(facialCatalog.poses.focus))
  raw.layers[0].mask.push('jaw')
  for (const bad of [{version:2,layers:[]},recipe(),recipe(...Array(9).fill({emotion:'blink'})),
    ...[{emotion:'toString'},{duration:-1},{mask:['Head']},{fadeIn:0},{priority:1.5},{blend:'replace'},
      {intensity:NaN},{target:{x:0,y:0,z:Infinity}},{target:null},{script:1},{attention:2}].map(x=>recipe({emotion:'focus',...x}))])
    assert.throws(()=>facialRecipe(bad),RangeError)
  const player = createFacialPresentation()
  assert.equal(player.capabilities.eyes,false)
  player.play(frozen)
  let p = player.step(.5)
  assert.ok(p.brow<-.69 && p.jaw>.74 && !p.closure)
  const handle = player.play(recipe({emotion:'raise',priority:4,duration:2,blend:'add'}))
  p = player.step(.4)
  assert.ok(Math.abs(p.brow-.02)<.001)
  player.cancel(handle)
  let previous = p.brow
  for(let i=0;i<45;i++){
    if (i===5) player.cancel(handle)
    p = player.step(1/120)
    assert.ok(Math.abs(previous-p.brow)<.05)
    previous = p.brow
  }
  assert.equal(player.active,2)
  player.neutralize()
  player.step(.6)
  assert.equal(player.active,0)
  assert.ok(Math.abs(p.brow)<1e-5)
  player.dispose()
  assert.throws(()=>player.play(frozen))
})

for (const model of ['man','woman']) test(model+' · exact geometry, ocular space, extremes, actions, LOD and disposal',()=>{
  const {face,rig,body} = mannequin(model)
  const original = face.brows.geometry
  const player = createFacialPresentation(face,{autoBlink:false})
  assert.throws(()=>createFacialPresentation(face))
  assert.deepEqual(player.capabilities,{eyes:true,closure:'legacy-scale',jaw:true,brows:true,morphs:[]})
  const parts = face.detail.children.filter(o=>o.geometry.attributes.position === original.attributes.position)
  assert.equal(parts.length,3)
  const triangles = geometry => {
    const result = [], idx = geometry.index.array
    for(let i=0;i<idx.length;i+=3) result.push(idx.slice(i,i+3).join(','))
    return result
  }
  assert.deepEqual(parts.flatMap(m=>triangles(m.geometry)).sort(),triangles(original).sort())
  assert.equal(body.geometry.index.count+face.jaw.geometry.index.count,rig.source.indices.length)
  const motion = rig.motion({floor:()=>0})
  const sim = {x:0,z:0,yaw:0,moving:0,grounded:true}
  const rotations = () => rig.list.flatMap(b=>[...b.position,...b.quaternion,...b.scale])
  const base = body.geometry.attributes.position.array.slice()
  const eyes = face.eyes
  for (const emotion of Object.keys(facialCatalog.poses)) {
    player.neutralize(true)
    player.express(emotion,undefined,.5)
    for(let i=0;i<40;i++){
      sim.yaw = Math.sin(i/60)
      motion(1/60,sim,{action:['guard','attack','talk'][i%3],progress:i/40,gaze:{yaw:1,pitch:-1}})
      const bones = rotations(), pose = player.step(1/60)
      assert.deepEqual(rotations(),bones)
      assert.ok(Object.values(pose).every(v=>Number.isFinite(v)&&Math.abs(v)<=1))
      assert.ok(eyes.every(e=>e.scale.y>=.00089 && e.scale.y<=.015))
      assert.ok(face.jaw.morphTargetInfluences[0]>=0 && face.jaw.morphTargetInfluences[0]<=1)
    }
  }
  rig.root.rotation.y = 2.9
  const world = face.detail.localToWorld(new Vector3(30,34,1))
  player.express('focus',{x:world.x,y:world.y,z:world.z},3)
  let p = player.step(.6)
  assert.ok(p.yaw>.37 && p.yaw<=.38 && p.pitch>.23 && p.pitch<=.24)
  assert.ok(eyes.every(eye=>eye.children[0].position.x>0))
  player.step(.7,{lod:'far'})
  assert.deepEqual(eyes[0].children[0].position.toArray(),[0,0,.91])
  player.step(.3,{lod:'hidden'})
  assert.equal(eyes[0].scale.y,.015)
  assert.equal(face.jaw.morphTargetInfluences[0],0)
  player.step(.4,{reducedMotion:true,speech:{level:1}})
  assert.equal(face.jaw.morphTargetInfluences[0],0)
  player.step(1.1,{lod:'hidden'})
  assert.equal(player.active,0)
  player.step(.1)
  assert.equal(p.yaw,0)
  assert.deepEqual(base,body.geometry.attributes.position.array)
  player.dispose()
  player.dispose()
  assert.equal(face.brows.geometry,original)
  assert.equal(face.detail.children.length,3)
  const plain = mannequin(model,false).face
  const staticFace = createFacialPresentation(plain,{brows:false})
  assert.equal(staticFace.capabilities.jaw,false)
  staticFace.express('surprise')
  staticFace.step(.3,{speech:{level:1}})
  assert.equal(plain.jaw,undefined)
  staticFace.dispose()
})

test('audio clock seeks, silence, marker priority, visemes, missing morph and legacy neutral',()=>{
  const pcm = new Float32Array(48000)
  pcm.fill(.125,12000,36000)
  const buffer = {duration:1,sampleRate:48000,getChannelData:()=>pcm}
  const track = speechTrack(buffer,{offset:.1,duration:.8,markers:[[.2,'AA'],[.4,'MBP'],[.55,'O']]})
  assert.throws(()=>speechTrack(buffer,{markers:[[.2,'AA'],[.1,'E']]}))
  assert.throws(()=>speechTrack(buffer,{markers:[[.1,'fake']]}))
  assert.equal(track(-1),null)
  assert.equal(track(.8),null)
  assert.equal(track(.05).level,0)
  const {face} = mannequin('man')
  const player = createFacialPresentation(face)
  player.express('surprise')
  for (const [t,expected] of [[.3,.96],[.5,0],[.58,.64],[.25,.96],[.72,0]]) {
    player.step(.4,{speech:track(t)})
    assert.ok(Math.abs(face.jaw.morphTargetInfluences[0]-expected)<.001)
  }
  player.neutralize(true)
  player.step(.4,{speech:{level:1}})
  assert.equal(face.jaw.morphTargetInfluences[0]> .99,true)
  player.step(.5,{speech:null})
  assert.equal(face.jaw.morphTargetInfluences[0],0)
  player.dispose()
  face.animate(.9,.34)
  assert.equal(face.jaw.morphTargetInfluences[0],.34)
  const mesh = {morphTargetDictionary:{smile:0},morphTargetInfluences:[.2],geometry:{morphAttributes:{position:[{}]}}}
  const b = createFacialPresentation({}, {morphs:{smile:{mesh,name:'smile'},cheek:{mesh,name:'missing'}}})
  assert.deepEqual(b.capabilities.morphs,['smile'])
  b.express('smile')
  b.step(.5)
  assert.ok(mesh.morphTargetInfluences[0]>.8)
  b.dispose()
  assert.equal(mesh.morphTargetInfluences[0],.2)
})

test('the same Portuguese phrase closes MBP while smiling on three procedural heads',t=>{
  const phrase = 'Mapa, bolo, pipa.'
  const duration = 2
  const pcm = speak(phrase,1,duration)
  const markers = voiceMarkers(phrase,duration)
  const track = speechTrack({duration:pcm.length/voiceSampleRate,sampleRate:voiceSampleRate,
    getChannelData:()=>pcm},{duration,markers})
  const recipes = [
    {model:'man',body:{jaw:-.65}},
    {model:'woman',body:{jaw:.65}},
    {model:'woman',seed:37,body:{jaw:-.45}},
  ]
  for (const [index,bodyRecipe] of recipes.entries()) {
    const {face,rig} = mannequin(bodyRecipe.model,true,bodyRecipe)
    const player = createFacialPresentation(face,{autoBlink:false})
    const mesh = face.jaw, targets = mesh.morphTargetDictionary
    const positions = mesh.geometry.attributes.position
    const jaw = mesh.geometry.morphAttributes.position[0]
    assert.ok(jaw.array.some(value=>value<-.004))
    for (let i=0;i<positions.count;i++) {
      if (positions.getY(i) < rig.source.eyes[0][1]-.14)
        assert.equal(Math.abs(jaw.getY(i)),0)
    }
    const utterance = [...markers.entries()].filter(([,cue])=>cue[1]==='MBP')
    assert.ok(utterance.length>=3)
    for (const [cue,[start]] of utterance) {
      const lead=Math.min(.018,(start-(markers[cue-1]?.[0]??0))*.5)
      assert.equal(track(start).articulation.press,1)
      if (lead>0) {
        assert.equal(track(start-lead-.00001).articulation.press,0)
        assert.ok(Math.abs(track(start-lead*.5).articulation.press-.5)<1e-8)
      }
    }
    for (const smiling of [false,true]) {
      player.neutralize(true)
      if (smiling) player.express('smile',undefined,4)
      player.step(.3)
      for (const [cue,[start]] of utterance) {
        const end = markers[cue+1][0]
        const seconds = (start+end)/2
        const at = track(seconds)
        player.step(1/30,{speech:at})
        assert.equal(mesh.morphTargetInfluences[0],0)
        assert.equal(mesh.morphTargetInfluences[targets.expression_press],1)
        assert.ok(smiling ? mesh.morphTargetInfluences[targets.expression_smile]>.7 :
          mesh.morphTargetInfluences[targets.expression_smile]===0)
        for (const dt of [1/144,1/60,1/30]) {
          player.step(dt,{speech:track(seconds)})
          assert.equal(mesh.morphTargetInfluences[0],0)
          assert.equal(mesh.morphTargetInfluences[targets.expression_press],1)
        }
      }
    }
    const opened = markers.findIndex(([,name])=>name==='AA')
    const time = (markers[opened][0]+markers[opened+1][0])/2
    player.step(1/60,{speech:track(time)})
    assert.ok(mesh.morphTargetInfluences[0]>.1)
    player.neutralize(true)
    assert.ok(mesh.morphTargetInfluences.every(value=>value===0))
    player.dispose()
    t.diagnostic('Receita '+(index+1)+' · '+utterance.length+' intervalos MBP · neutro e sorriso · 30/60/144 Hz')
  }
})

test('CPU · warm 8-layer near face, audio, world target and hidden LOD',t=>{
  const player = createFacialPresentation(mannequin('woman').face)
  const frame = {speech:{level:.6,viseme:'E'},lod:'near'}
  player.play(recipe(...Array(8).fill({emotion:'fear',duration:120,target:{x:1,y:2,z:5}})))
  for (const lod of ['near','hidden']) {
    frame.lod = lod
    const samples = []
    for(let i=0;i<32;i++){
      const start = performance.now()
      for(let j=0;j<100;j++) player.step(.01,frame)
      if(i>=4) samples.push((performance.now()-start)/100)
    }
    samples.sort((a,b)=>a-b)
    t.diagnostic(lod+' ms/actor median '+samples[14].toFixed(5)+' p95 '+samples[26].toFixed(5))
    assert.ok(samples[14]<(lod==='near'?.25:.05))
  }
})
