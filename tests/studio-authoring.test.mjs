import test from 'node:test'
import assert from 'node:assert/strict'
import {transformGroup} from '../studio/authoring/assemblies.js'
import {stormSession} from '../studio/authoring/storm.js'
import {constructionPlan} from '../studio/authoring/construction.js'
import {actorSpec,blank,validate,makeWorld,simulate} from '../studio/world.js'
import {environmentValues} from '../studio/environment.js'
import {history} from '../studio/history.js'
import {compileLibrary,bindRecipe,saveRecipe} from '../studio/authoring/library.js'
import {observers,postureRecipe} from '../studio/authoring/behavior.js'
import {playback} from '../studio/authoring/playback.js'
import {performanceDraft,playerActions} from '../studio/authoring/performance.js'
import {addLayer,removeLayer} from '../studio/vfx/layers.js'
import {compileStudioVfx,studioVfxPalette,studioVfxUnavailable} from '../studio/vfx/capabilities.js'
import {compileVfx,vfxOperators,vfxCatalog,createVfx} from '@travessia/engine/vfx'
import {Scene,Vector3,Group} from '@travessia/engine/three'
import hands from '../engine/examples/hand-sequence.json' with {type:'json'}
import ember from '../studio/vfx/ember.json' with {type:'json'}
import dust from '../studio/vfx/dust.json' with {type:'json'}

function scene(){
  const doc=blank(),entity={id:1,kind:'actor',x:0,y:0,z:0,yaw:0,scale:1,solid:true}
  doc.entities.push(entity,{...entity,id:2,kind:'block',x:4},{...entity,id:3,kind:'ball',x:2})
  saveRecipe(doc,'hands','gesture',hands)
  saveRecipe(doc,'vfx','ember',ember)
  saveRecipe(doc,'surface','stone',{version:1,preset:'stone',detail:{version:1,micro:1.4}})
  bindRecipe(doc,'gesture',1)
  bindRecipe(doc,'ember',1,'focus')
  bindRecipe(doc,'stone',2)
  doc.studioRecipes.performance={...performanceDraft(),vfx:'ember',hands:'gesture',tool:3,charge:12}
  return doc
}
test('project edits stay atomic across save, reload, undo, and dangling references',()=>{
  const old=blank()
  assert.equal(validate(old).studioRecipes,undefined)
  const doc=scene(),edits=history(doc,{load:validate,validate})
  const round=validate(JSON.parse(JSON.stringify(doc)))
  assert.deepEqual(round,doc)
  edits.edit(d=>{d.studioRecipes.items[1].data.components[0].size=.46})
  const next=edits.document
  for(const i of [0,2])assert.deepEqual(next.studioRecipes.items[i],doc.studioRecipes.items[i])
  for(const mutate of [
    d=>d.entities.shift(),d=>d.studioRecipes.items.shift(),
    d=>d.studioRecipes.items[1].data.components.push({type:'invented'}),
    d=>d.studioRecipes.items[2].data.normal=4,
    d=>d.studioRecipes.links[1].target=2,
    d=>d.studioRecipes.performance.hands='absent',
    d=>d.studioRecipes.performance.charge=0,
    d=>d.studioRecipes.links.push({...d.studioRecipes.links[0]}),
  ]){
    assert.throws(()=>edits.edit(mutate))
    assert.deepEqual(edits.document,next)
  }
  edits.undo();assert.deepEqual(edits.document,doc)
  edits.redo();assert.deepEqual(edits.document,next)
})
test('production factory, v2 palette, seed replay and cleanup',()=>{
  // Account for every public operator: either it is genuinely playable
  // through the Studio host, or explicitly resource-blocked (not silently ignored).
  assert.deepEqual(studioVfxPalette,Object.keys({...vfxCatalog,...vfxOperators}).filter(op=>!(op in studioVfxUnavailable)))
  assert.deepEqual(Object.keys(studioVfxUnavailable),['textureHalo'])
  for(const op of Object.keys(vfxOperators)){
    const doc=structuredClone(dust)
    if(op in studioVfxUnavailable){
      assert.ok(!studioVfxPalette.includes(op))
      assert.throws(()=>addLayer(doc,op),/registro de texturas confiável/)
      assert.deepEqual(doc,dust)
      continue
    }
    assert.ok(studioVfxPalette.includes(op))
    const at=addLayer(doc,op)
    assert.equal(compileStudioVfx(doc).components[at].op,op)
    removeLayer(doc,at)
    assert.equal(compileStudioVfx(doc).components.length,dust.components.length)
  }
  const scene=new Scene(),fx=createVfx(scene,{particles:100,effects:4,segments:192,spheres:8})
  function run(doc){
    fx.reset()
    const plan=compileVfx(doc)
    fx.play(plan)
    for(let i=0;i<24;i++)fx.update(1/60,new Vector3(1,1,2))
    return {...fx.stats}
  }
  const a=run(ember)
  assert.ok(a.emitted>0&&a.particles>0)
  assert.notDeepEqual(a,run(dust))
  assert.deepEqual(a,run(ember))
  fx.dispose()
  assert.equal(scene.children.length,0)
})
test('texture-backed recipes stay valid in the engine but cannot enter a Studio project without a registry',()=>{
  const halo={version:2,id:'halo',components:[{id:'light',type:'textureHalo',texture:'light',size:.5,duration:1}]}
  assert.equal(compileVfx(halo).components[0].texture,'light')
  assert.throws(()=>compileStudioVfx(halo),/registro de texturas confiável/)
  const doc=scene(),edits=history(doc,{load:validate,validate})
  assert.throws(()=>edits.edit(d=>saveRecipe(d,'vfx','halo',halo)),/registro de texturas confiável/)
  assert.deepEqual(edits.document,doc)
  const imported=structuredClone(doc);saveRecipe(imported,'vfx','halo',halo)
  assert.throws(()=>validate(JSON.parse(JSON.stringify(imported))),/registro de texturas confiável/)
  for(const recipe of [dust,ember]){
    const d=structuredClone(doc);saveRecipe(d,'vfx','newfx',recipe);bindRecipe(d,'newfx','floor')
    assert.deepEqual(validate(JSON.parse(JSON.stringify(d))),d)
    assert.deepEqual(compileLibrary(d,actorSpec.actions).byKey.get('newfx').plan,compileVfx(recipe))
  }
})
test('real markers authorize one shot, early release costs nothing, tool boost expires',()=>{
  const doc=scene(),config=compileLibrary(doc,actorSpec.actions).performance
  const shots=[]
  const session=playerActions(config,{canFire:()=>true,fire:v=>shots.push(v),push:id=>id===3})
  const tick=n=>{while(n-->0)session.step()}
  assert.ok(session.start('cast'))
  tick(5);session.release();tick(30)
  assert.equal(session.inspect().resource,100)
  assert.deepEqual(shots,[])
  assert.ok(session.start('tool'));tick(12)
  assert.equal(session.inspect().speed,24)
  assert.equal(session.start('cast'),false)
  tick(90)
  assert.ok(session.start('cast'))
  tick(12);session.release();tick(4)
  assert.deepEqual(shots,[24])
  assert.equal(session.inspect().resource,90)
  tick(300)
  assert.equal(session.inspect().speed,18)
  assert.equal(session.inspect().active,0)
  session.dispose()
})
test('a profile shares a plan and keeps perception separate for each actor',()=>{
  const world=scene()
  const recipe=postureRecipe({range:8,halfAngle:3.14,memory:.2,hold:5,priority:8,rest:'idle',alert:'talk'})
  saveRecipe(world,'behavior','guard',recipe)
  world.entities.push({...world.entities[0],id:4,x:18,model:'woman'})
  for(const id of [1,4])bindRecipe(world,'guard',id)
  validate(world)
  const lib=compileLibrary(world,actorSpec.actions)
  const agents=observers(lib,world,{clearSegment:()=>true},{height:()=>0},actorSpec.actions)
  const step=z=>{for(let i=0;i<120;i++)agents.step({x:0,y:0,z})}
  step(-2)
  assert.equal(agents.intents.get(1).capability,'talk')
  assert.equal(agents.intents.get(4).capability,'idle')
  step(-20)
  assert.equal(agents.intents.get(1).capability,'idle')
  agents.dispose()
})

test('native building joins, bodies and prefab copies preserve source references',()=>{
  const doc=scene()
  doc.building={materials:{wall:'stone'},recipe:{version:1,seed:42,elements:[
    {id:'base',kind:'floor',size:[4,.2,2],at:[-5,0,-4]},
    {id:'wall',kind:'wall',size:[4,2,.2],join:{to:'base',face:'top',via:'bottom'}},
  ]}}
  doc.prefabs=[{name:'group',ids:[1,2]}]
  transformGroup(doc,doc.prefabs[0].ids,[1.92,0,2],true,true)
  validate(doc)
  assert.equal(doc.entities.at(-1).x,6)
  assert.equal(doc.studioRecipes.links.at(-1).key,'stone')
  const plan=constructionPlan(doc,32)
  assert.equal(plan.elements[1].at[1],.2)
  const sim=simulate(doc,makeWorld(doc))
  try{
    assert.equal(sim.colliders().length,doc.entities.length+plan.colliders.length)
    assert.equal(sim.clearSegment({x:-5,y:1,z:-2},{x:-5,y:1,z:-6}),false)
    sim.step(1/60)
    assert.equal(sim.positions().length,doc.entities.length)
  }finally{sim.dispose()}
  const broken=structuredClone(doc)
  broken.building.recipe.elements.shift()
  assert.throws(()=>validate(broken))
  doc.entities.shift()
  assert.throws(()=>validate(doc))
})
test('native storm admission checks actual cover and debits only the authorized resource',()=>{
  const doc=scene()
  doc.stormEvent={warning:'ember',impact:'ember',cost:8,recipe:{version:1,id:'storm',effect:'exposure',threshold:.5,
    interval:[60,60],warningTicks:12,radius:2,maxTargets:1,bounds:{minX:-.1,maxX:.1,minZ:-.1,maxZ:.1}}}
  validate(doc)
  for(const covered of [true,false]){
    const world=structuredClone(doc)
    if(covered)world.building={materials:{},recipe:{version:1,seed:42,elements:[
      {id:'cover',kind:'floor',size:[4,.2,4],at:[0,3,0]},
    ]}}
    world.entities[0].x=8
    const terrain=makeWorld(world),sim=simulate(world,terrain)
    const actions=playerActions(compileLibrary(world,actorSpec.actions).performance,{})
    const notices=[]
    const storm=stormSession(world,{field:terrain.field,sim,actions,signal:key=>notices.push(key)})
    try{
      for(let i=0;i<75;i++){
        sim.step(1/60);storm.step({x:0,y:0,z:0},1);actions.step()
      }
      assert.deepEqual(notices,['ember','ember'])
      assert.equal(actions.inspect().resource,covered?100:92)
    }finally{storm.dispose();actions.dispose();sim.dispose()}
  }
})

test('weather remains opt-in and invalid edits cannot remove linked content',()=>{
  const doc=scene()
  assert.equal(environmentValues(doc).cloudProfile,undefined)
  const formation={coverage:.85,densityBias:-.03,formationScale:1.1}
  doc.environment={...environmentValues(doc),mode:'outdoor',weather:'storm',rainFogDensity:.8,
    stormAppearance:{skyLight:.9,fogLight:.75,fogDensity:.8,ambientLight:.6},
    cloudProfile:Object.fromEntries(['clear','rain','storm','fog'].map(k=>[k,{...formation}]))}
  validate(doc)
  const bad=structuredClone(doc)
  bad.environment.cloudProfile.storm.coverage=2
  assert.throws(()=>validate(bad),/nuvens/)
  assert.equal(doc.studioRecipes.links.length,3)
})

test('the charge keeps its original native VFX instance until projectile contact, even after recovery',()=>{
  const scene=new Scene(),root=new Group(),sim={shots:[],impacts:[]}
  for(const name of ['hand_l','hand_r']){
    const hand=new Group()
    hand.name=name
    hand.position.x=name==='hand_l'?-.2:.2
    root.add(hand)
  }
  scene.add(root)
  const recipe=structuredClone(ember)
  recipe.components.push({id:'arc',type:'filament',socket:'hand_l',to:'focus',duration:1})
  const library={bindings:[],performance:{hands:{plan:{bind:()=>({sample(){}}),duration:1}},vfx:{plan:compileVfx(recipe)}}}
  const player={root,poseRig:{bones:{}}}
  const run=playback(library,{scene,cam:{position:new Vector3(0,1,2)},height:()=>0,player,particles:100})
  const frame={id:'a',time:0}
  run.draw(sim,0,frame)
  const handle=run.inspect().handle
  assert.ok(handle)
  const shot={x:0,y:1,z:0,vx:0,vy:0,vz:12,age:.02}
  sim.shots.push(shot)
  run.draw(sim,.02,{...frame,shot})
  assert.equal(run.inspect().handle,handle)
  shot.z=1;shot.age=.1
  run.draw(sim,.1)
  assert.equal(run.inspect().handle,handle)
  assert.equal(run.inspect().flights,1)
  assert.equal(run.inspect().missing,0)
  sim.shots.length=0
  run.draw(sim,.12)
  assert.equal(run.inspect().effects,0)
  run.dispose()
  assert.deepEqual(scene.children,[root])
})
