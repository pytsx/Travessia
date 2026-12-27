import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {gameSpec} from '../game.js'
import {swordLunge,swordPoseFor,bladeOrigin} from '../src/sword-lunge.js'
import {beginActionAdvance} from '@travessia/engine/tool-actions'
const dt=1/60
function arena({d=2,x=0,low=false,wall=false,yaw=0,combo=0,variant='diagonal'}={}){
 const g=new Game({...fresh('Sword test',true),seeds:{0:234890},blades:variant==='low'?1:0})
 g.mode='play';g.obstacles=[];g.friends=[];g.mobs=[]
 const p=g.p;Object.assign(p,{x:0,z:43,y:0,vy:0,vx:0,vz:0,yaw,pitch:0,grounded:true,support:0,wait:0,swing:0,combo})
 const m=g.enemy(low?'onça':'guarda',p.x+x+Math.sin(yaw)*d,p.z-Math.cos(yaw)*d,100)
 Object.assign(m,{hp:500,max:500,r:.43,stun:10,wait:10,beast:low,wind:0,y:0,support:0});g.mobs=[m]
 if(wall)g.obstacles=[{x:0,z:42,r:.35,h:2}]
 return {g,p,m}
}
test('generic action advance consumes only bounded monotonic displacement, no catch-up or cancellation replay',()=>{
 const a=beginActionAdvance({distance:.846,duration:.14625},4,0)
 let distance=0
 for(let i=1;i<=30;i++){const d=a.request(4+i*dt);distance-=d.dz;assert(d.dz>=-.846/.14625/60-1e-10)}
 assert(Math.abs(distance-.846)<1e-10)
 assert.throws(()=>a.request(4),/clock reversed/)
 a.cancel();assert.deepEqual(a.request(5),{dx:0,dz:0})
 assert.throws(()=>beginActionAdvance({distance:2.1,duration:.1},0,0),/Invalid/)
})
test('real Game and KCC: near/low contacts, authored center edge, beyond reach and obstruction; original hit window/cost',()=>{
 for(const variant of ['diagonal','low'])for(const [label,options,expected] of [
   ['near',{d:1.2,x:.2},466],['low',{d:1.2,x:.2,low:true},466],['middle',{d:2},466],
   ['far',{d:2.5},466],['edge',{d:3.27},466],['beyond',{d:3.55},500],
   ['wall',{d:3.27,wall:true},500],['wall-near',{d:2,wall:true},500],['combo',{d:2,combo:1},445]
 ]){
   const {g,p,m}=arena({...options,variant}),start={x:p.x,z:p.z,hp:p.hp,spells:g.data.spells,blades:g.data.blades}
   try{
     const hits=[];g.onCombatEffect=e=>{if(e.action==='sword'&&e.type==='effect')hits.push(e)}
     g.action('primary');assert.equal(p.swordAction.variant,variant);assert.equal(p.wait,options.combo===1?.56:.4)
     for(let i=0;i<8;i++)g.tick(dt)
     assert.equal(m.hp,500,label+' before active marker')
     for(let i=8;i<28;i++)g.tick(dt)
     const advance=start.z-p.z
     assert.equal(m.hp,expected,label)
     assert.equal(hits.length,expected===500?0:1,label+' one native accepted contact')
     assert(hits.every(h=>h.time>=gameSpec.combat.actions.sword.window[0]-1e-10&&h.time<=gameSpec.combat.actions.sword.window[1]+1e-10))
     assert.equal(g.data.blades,start.blades+1);assert.equal(g.data.spells,start.spells);assert.equal(p.hp,start.hp)
     assert(advance>=0&&advance<=swordLunge.distance+.001,label+' physical bound')
     if(options.wall)assert(advance<.4,label+' KCC wall')
     else if(options.d>1.5)assert(advance>.82,label+' native lunge')
     else assert(advance<.55,label+' body occupancy prevents overlapping nearby actor')
     assert.equal(p.swordFrame,null);assert.equal(g.pendingStrike,null)
   }finally{g.disposeMotion()}
 }
})
test('cancel before active marker by equip, dash, jump, hurt, failed mode/death; no delayed contact',()=>{
 for(const variant of ['diagonal','low'])for(const cancel of ['equip','dash','jump','hurt','mode','explicit']){
   const {g,p,m}=arena({variant})
   try{
     g.action('primary');for(let i=0;i<4;i++)g.tick(dt)
     if(cancel==='equip')g.equip('fire')
     if(cancel==='dash')g.action('dash')
     if(cancel==='jump')g.action('jump')
     if(cancel==='hurt')g.hurt(m,5)
     if(cancel==='mode'){g.mode='talk';g.swordContact();g.mode='play'}
     if(cancel==='explicit'){g.cancelStrike();p.swing=0}
     for(let i=0;i<24;i++)g.tick(dt)
     assert.equal(m.hp,500,cancel);assert.equal(g.pendingStrike,null);assert.equal(p.swordAction,null)
   }finally{g.disposeMotion()}
 }
})
test('real mounted world blade and camera-local native rig agree with fixed marker sampler; unchanged dimensional gate',async()=>{
 const dir=mkdtempSync('.sword-lunge-');let r
 try{
   const file=join(dir,'sample.mjs')
   await build({stdin:{resolveDir:process.cwd(),contents:`
   import * as T from 'three'
   import {actors} from './games/divina-comedia/src/corpo.js'
   import {Art} from './games/divina-comedia/src/arte.js'
   import {model} from './games/divina-comedia/src/personagens.js'
   import {swordPoseFor,bladeOrigin} from './games/divina-comedia/src/sword-lunge.js'
   import {Game} from './games/divina-comedia/src/jogo.js'
   import {fresh} from './games/divina-comedia/src/memoria.js'
   export async function measure(variant){
    const swordPose=swordPoseFor(variant)
    const tex=new T.Texture(),art=new Art({sky:tex,actors:await actors(),armor:Array(4).fill(tex),tiles:[tex,tex],light:tex})
    const g=new Game({...fresh('Pose',true),seeds:{0:234890},blades:variant==='low'?1:0});g.mode='play';g.friends=[];g.mobs=[];g.obstacles=[]
    const m=g.p;Object.assign(m,{x:0,z:43,y:0,vy:0,vx:0,vz:0,yaw:0,pitch:0,grounded:true,support:0,wait:0,swing:0})
    const group=new T.Group(),run=model(group,art,m,{height:(x,z)=>g.field.height(x,z),get i(){return g.i}})
    run.viewmodel.resize(720/460)
    const blade=group.getObjectByName('Espada do peregrino'),overlay=run.viewmodel.root.getObjectByName('Espada do peregrino'),v=(x,y,z)=>new T.Vector3(x,y,z)
    const points=b=>({base:b.localToWorld(v(0,.02,0)),tip:b.localToWorld(v(0,1.07,0))})
    const max={world:0,overlay:0,blade:0,arm:0,leg:0},samples=[]
    const joints=[['upperarm_r','lowerarm_r',.25112],['lowerarm_r','hand_r',.24359],
      ['thigh_l','calf_l',.4288],['calf_l','foot_l',.45879],['thigh_r','calf_r',.4288],['calf_r','foot_r',.45879]]
    let time=0
    for(let i=0;i<10;i++){time+=1/60;run(time,false,false,true)}
    g.action('primary')
    try{
      for(let i=0;i<24;i++){
        g.tick(1/60);time+=1/60;run(time,false,false,i%2===0);group.updateMatrixWorld(true)
        const f=m.swordFrame;if(!f||f.phase<swordPose.window[0]||f.phase>swordPose.window[1])continue
        const world=points(blade),authoritative=swordPose.toolPose(f.phase,bladeOrigin(g.field,m),f.yaw)
        const fp=points(overlay),local=swordPose.toolPose(f.phase,{x:0,y:0,z:0},Math.PI)
        for(const key of ['base','tip']){
          max.world=Math.max(max.world,world[key].distanceTo(authoritative[key]))
          max.overlay=Math.max(max.overlay,fp[key].distanceTo(local[key]))
        }
        max.blade=Math.max(max.blade,Math.abs(world.base.distanceTo(world.tip)-.924),Math.abs(fp.base.distanceTo(fp.tip)-.924))
        for(const [a,b,length] of joints){
          const x=group.getObjectByName(a).getWorldPosition(v()),y=group.getObjectByName(b).getWorldPosition(v()),key=a.includes('arm')?'arm':'leg'
          max[key]=Math.max(max[key],Math.abs(x.distanceTo(y)-length))
        }
        const projected=Array.from({length:25},(_,i)=>fp.base.clone().lerp(fp.tip,i/24).project(run.viewmodel.camera))
        const visible=projected.filter(p=>Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z>-1&&p.z<1).length/25
        samples.push({phase:f.phase,camera:run.viewmodel.active,tip:world.tip.toArray(),visible})
      }
      return {max,samples}
    }finally{run.viewmodel.dispose();g.disposeMotion()}
   }`},bundle:true,format:'esm',external:['three','three/*','@dimforge/rapier3d-compat'],loader:{'.gz':'binary','.webp':'empty','.mp3':'empty'},outfile:file})
   r=await import(pathToFileURL(file))
 }finally{rmSync(dir,{recursive:true,force:true})}
 for(const variant of ['diagonal','low']){
   const {max,samples}=await r.measure(variant)
   console.log('actual native strict blade parity',variant,max,samples)
   assert(samples.length>=5&&samples.some(s=>s.camera)&&samples.some(s=>!s.camera))
   assert(Object.values(max).every(n=>n<1e-8),JSON.stringify(max))
   if(variant==='diagonal'){
     const first=samples[0].tip,last=samples.at(-1).tip
     assert(first[0]>0&&last[0]<0&&first[1]-last[1]>1.2,'native high-right descending low-left')
     assert(samples.filter(s=>s.visible>=.90).length>=5,'native diagonal blade is visible through its actual active cut')
   }
 }
})

test('accepted strike sequence alternates both authored motions independently of combo damage and cooldown',()=>{
 const {g,p}=arena()
 g.mobs=[]
 try{
   const names=[]
   for(let i=0;i<4;i++){
     const prior=g.data.blades;g.action('primary')
     names.push(p.swordAction.variant)
     assert.equal(g.data.blades,prior+1)
     assert.equal(p.wait,p.combo===2?.56:.4)
     assert.equal(p.swing,.39)
     for(let k=0;k<40;k++)g.tick(dt)
   }
   assert.deepEqual(names,['diagonal','low','diagonal','low'])
   assert(!Object.hasOwn(g.data,'swordAction')&&!Object.hasOwn(g.data,'swordFrame'))
 }finally{g.disposeMotion()}
})

test('walking/sprint controls, aim and saved statistics remain native with the physical action',()=>{
 for(const variant of ['diagonal','low']){
  const a=arena({variant}),b=arena({variant})
  a.g.mobs=[];b.g.mobs=[]
  try{
   a.g.action('primary')
   const start=a.p.z
   for(let i=0;i<26;i++){
    const input={z:1,x:0,run:true,look:.15,tilt:.1}
    a.g.tick(dt,input);b.g.tick(dt,input)
    assert(Math.abs(a.p.yaw-b.p.yaw)<1e-10&&Math.abs(a.p.pitch-b.p.pitch)<1e-10,'same native aim')
    assert(Math.abs(a.p.energy-b.p.energy)<1e-10&&Math.abs(a.p.mana-b.p.mana)<1e-10,'no additional action resource cost')
    assert(a.p.z<=start+.005)
   }
   const delta=Math.hypot(a.p.x-b.p.x,a.p.z-b.p.z)
   assert(delta>.50&&delta<.86,'extra physical advance composes, not a replacement movement path '+delta)
   assert.equal(a.p.swordFrame,null)
   assert.equal(a.g.data.blades,b.g.data.blades+1)
   assert(!('swordAction' in a.g.data)&&!('swordFrame' in a.g.data))
  }finally{a.g.disposeMotion();b.g.disposeMotion()}
 }
})
