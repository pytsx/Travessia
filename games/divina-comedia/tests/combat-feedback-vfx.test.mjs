import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {Group,Scene,Vector3} from 'three'
import {combatFeedbackPresenter} from '../src/vfx-adoption/combat-feedback.js'

test('shared VFX factory: trail real pose sockets, duplicate frames, perspective/reset/rebase and bounded feedback',()=>{
  const scene=new Scene(),overlay=new Scene(),blade=new Group();scene.add(blade)
  const fx=combatFeedbackPresenter(scene,overlay,0),observer=new Vector3(0,1,4)
  const p={hp:100,equipped:'sword',swordAction:{},swingDuration:.39,swing:.39}
  try{
    let peak=0
    for(let i=0;i<24;i++){
      const t=i/60;p.swing=Math.max(0,.39-t)
      blade.position.set(Math.sin(i*.19),1.4,Math.cos(i*.19))
      blade.rotation.z=-i*.1;blade.updateMatrixWorld()
      fx.begin(t,false);fx.sampleBlade(p,blade);fx.end(observer,observer)
      const snapshot=fx.stats
      if(snapshot.trail?.active){
        const a=new Vector3(0,1.04,0).applyMatrix4(blade.matrixWorld)
        assert.deepEqual(snapshot.trail.outer,a.toArray())
      }
      peak=Math.max(peak,fx.segments)
      fx.begin(t,false);fx.sampleBlade(p,blade);fx.end(observer,observer)
      assert.equal(fx.stats.world.emitted,snapshot.world.emitted,'same tick emits nothing')
    }
    assert(peak>10&&peak<=fx.capacity);assert.equal(fx.dropped,0)
    p.swordAction={};p.swing=.22
    fx.begin(.45,false);fx.sampleBlade(p,blade);fx.end(observer,observer)
    const before=fx.stats.trail.outer
    fx.rebaseZ(32)
    assert.equal(fx.stats.trail.outer[2],before[2]+32)
    fx.begin(.47,true);fx.sampleBlade(p,blade);fx.end(observer,observer)
    assert.equal(fx.stats.world.effects,0)
    assert(fx.stats.trail?.first)
    const eye=fx.stats.trail.outer
    fx.rebaseZ(-32);assert.deepEqual(fx.stats.trail.outer,eye,'camera-local coordinates are never rebased')
    p.equipped='fire';fx.begin(.49,true);fx.sampleBlade(p,blade);fx.end(observer,observer)
    assert.equal(fx.stats.eye.effects,0)
    const data={kind:'blood',at:{x:0,y:1,z:0},n:8,strength:.8,direction:{x:0,y:0,z:-1}}
    assert(fx.accept(data));assert(fx.accept(data))
    const contact={action:'sword',actionId:8,target:{id:2},pointKind:'sweep-center',point:{x:0,y:1,z:0}}
    assert(fx.accept({kind:'fire',contact}));assert(fx.accept({kind:'fire',contact:{...contact}}))
    assert.equal(fx.accept({kind:'ice',contact:{action:'freeze'}}),false)
    fx.begin(.51,false);fx.end(observer,observer)
    assert.equal(fx.stats.accepted,2);assert.equal(fx.bloodStats.count,8)
    assert(fx.stats.world.particles<=10)
    fx.begin(.53,false,false);fx.end(observer,observer)
    assert.equal(fx.bloodStats.count,0);assert(fx.accept({...data},false))
    fx.begin(1.1,false,true);fx.end(observer,observer)
    assert.equal(fx.segments,0);assert.equal(fx.dropped,0)
    fx.reset();assert.equal(fx.stats.accepted,0)
  }finally{fx.dispose()}
  assert.equal(scene.children.length,1);assert.equal(overlay.children.length,0)
})

test('actual two authored Game sword arcs use the exact native sweep point and same rig; presentation does not alter authority',async()=>{
 const {outputFiles}=await build({stdin:{resolveDir:'games/divina-comedia/src',contents:`
   import {Game} from './jogo.js'
   import {Cast} from './elenco.js'
   import {Art} from './arte.js'
   import {fresh} from './memoria.js'
   import {actors} from './corpo.js'
   import {prepareContactArena} from '../tests/sword-contact-browser.mjs'
   import {combatFeedbackPresenter} from './vfx-adoption/combat-feedback.js'
   import * as T from '@travessia/engine/three'
   export async function check(){
     const artData=await actors(),traces=[]
     for(const variantRequested of ['diagonal','low'])for(const third of [false,true])for(const walled of [false,true]){
       const dispatch=[],g=new Game({...fresh('Teste',true),chapter:6,seeds:{6:2526027686},blades:variantRequested==='diagonal'?0:1},(type,data)=>dispatch.push({type,data}))
       g.mode='play'
       const tiles=Array.from({length:7},()=>new T.Texture())
       const art=new Art({tiles,actors:artData,armor:tiles,light:tiles[0],cast:tiles})
       const scene=new T.Scene(),cast=new Cast(scene,art,g)
       for(const job of cast.preparation())job()
       const camera=new T.PerspectiveCamera(73,1,.1,100)
       const overlay=cast.hero.run.viewmodel
       const feedback=combatFeedbackPresenter(scene,overlay.scene,0)
       globalThis.lab={game:g}
       try{
         await g.prepareMotion()
         prepareContactArena({walled})
         Object.assign(g.p,{grounded:true,fall:0,deck:0});g.hitFocus.reset()
         const target=g.mobs[0];Object.assign(target,{grounded:true,deck:0})
         const start=g.time,blades=g.data.blades,events=[]
         camera.position.set(g.p.x,g.eye(g.p),g.p.z+3);camera.lookAt(g.p.x,g.eye(g.p),g.p.z-4);camera.updateMatrixWorld()
         g.onCombatEffect=e=>{if(e.action==='sword'&&e.target===target&&e.type==='effect')events.push(e)}
         g.action('primary')
         const action=g.p.swordAction,variant=action.variant,sweep=g.pendingStrike.sweep,original=sweep.sample
         let point,pointAt,peak=0,maxDifference=0,seen=0
         sweep.sample=function(now,callback){
           return original.call(this,now,(actor,at,crate,physical)=>{
             if(actor===target&&!crate){point=physical.point;pointAt=at}
             callback(actor,at,crate,physical)
           })
         }
         for(let i=0;i<29;i++){
           g.tick(1/60)
           cast.draw(2+g.time,camera,third,-1,0)
           const blade=(third?cast.hero.group:overlay.root).getObjectByName('Espada do peregrino')
           const authority=[g.p.x,g.p.y,g.p.z,g.p.hp,target.hp,g.data.blades,g.time]
           feedback.begin(g.time,!third)
           feedback.sampleBlade(g.p,blade)
           for(const e of dispatch.splice(0)){
             if(e.type==='sparks'&&e.data.contact?.action==='sword'){
               if(!point)throw Error('missing physical sweep center')
               // The same immutable semantic envelope is now received from
               // the real authority, not a reconstructed contact object.
               if(e.data.contact!==events.at(-1).contact||e.data.contact.pointKind!=='sweep-center'||
                 JSON.stringify(e.data.contact.point)!==JSON.stringify(point)||!Object.isFrozen(e.data.contact.point))throw Error('contact envelope changed')
               if(!feedback.accept(e.data))throw Error('feedback rejected')
               seen++
             }
           }
           feedback.end(camera.position,overlay.camera.position)
           const after=[g.p.x,g.p.y,g.p.z,g.p.hp,target.hp,g.data.blades,g.time]
           if(authority.some((v,j)=>v!==after[j]))throw Error('presentation mutated authority')
           peak=Math.max(peak,feedback.segments)
           if(feedback.stats.trail?.active){
             const expected=new T.Vector3(0,1.04,0).applyMatrix4(blade.matrixWorld)
             maxDifference=Math.max(maxDifference,expected.distanceTo(new T.Vector3().fromArray(feedback.stats.trail.outer)))
           }
         }
         traces.push({third,walled,variant,damage:500-target.hp,blades:g.data.blades-blades,events:events.map(e=>e.time-start),point,pointAt,seen,peak,maxDifference,dropped:feedback.dropped})
       }finally{delete globalThis.lab;feedback.dispose();g.disposeMotion();cast.restore()}
     }
     return traces
   }`},loader:{'.gz':'binary','.webp':'dataurl','.mp3':'dataurl'},bundle:true,write:false,platform:'node',format:'esm'})
 const mod=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
 let traces;try{traces=await mod.check()}catch(e){throw Error(e.message)}
 console.log('native mounted attack and exact feedback',JSON.stringify(traces))
 assert.equal(traces.length,8)
 for(const r of traces){
   assert.equal(r.blades,1);assert.equal(r.dropped,0);assert(r.peak>0);assert(r.maxDifference<1e-9)
   if(r.walled){assert.equal(r.damage,0);assert.equal(r.seen,0);assert.equal(r.events.length,0)}
   else{assert.equal(r.damage,34);assert.equal(r.seen,1);assert.equal(r.events.length,1);assert(r.point&&[r.point.x,r.point.y,r.point.z].every(Number.isFinite))}
 }
 for(const variant of ['diagonal','low']){
   const both=traces.filter(t=>t.variant===variant&&!t.walled)
   assert.equal(both.length,2);assert.equal(both[0].events[0],both[1].events[0]);assert.deepEqual(both[0].point,both[1].point)
 }
})
test('optional native witness is the same frozen accepted envelope; invalid visual metadata cannot alter damage',async()=>{
  const {combatEffects}=await import('../../../engine/src/combat-effects.js')
  const spec={statuses:[],resources:[],combinations:{},actions:{sword:{window:[0,.5],commands:[{op:'damage',amount:8,channel:'sword'}]}}}
  const events=[],contacts=[],ports=[]
  const effects=combatEffects(spec,{damage:(target,amount,channel,context,source,contact)=>{target.hp-=amount;ports.push(contact)},event:e=>events.push(e),onContact:c=>contacts.push(c)})
  const point={x:1,y:2,z:3},a={hp:20},b={hp:20}
  const action=effects.begin('sword',0,{id:'owner'})
  assert(action.hit(a,.2,{}, {contactPoint:point,pointKind:'sweep-center'}))
  assert(action.hit(b,.2,{}, {contactPoint:{x:NaN,y:2,z:3},pointKind:'sweep-center'}))
  assert.equal(a.hp,12);assert.equal(b.hp,12)
  assert.equal(ports[0],events[0].contact);assert.equal(ports[0],contacts[0])
  assert(Object.isFrozen(contacts[0])&&Object.isFrozen(contacts[0].point))
  point.x=99;assert.deepEqual(contacts[0].point,{x:1,y:2,z:3})
  assert.equal(contacts[1].point,undefined);assert.equal(contacts[1].pointKind,undefined)
  assert.equal(action.hit(a,.3,{}, {contactPoint:point,pointKind:'sweep-center'}),false);assert.equal(a.hp,12)
})
