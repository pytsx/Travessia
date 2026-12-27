import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import * as T from 'three'
const tmp=mkdtempSync('.directional-test-');let runtime
try{const out=join(tmp,'test.mjs');await build({stdin:{resolveDir:process.cwd(),contents:"export {actors,humanCharacter,fittedOutfit,MotionMatcher,upperBody} from './engine/src/humans.js';export {stridePhase} from './engine/src/motion-matching.js';export {studioSpec} from './studio/world.js';export {model} from './games/divina-comedia/src/personagens.js';export {Art} from './games/divina-comedia/src/arte.js'"},loader:{'.gz':'binary','.webp':'empty'},external:['three','three/*'],bundle:true,format:'esm',outfile:out});runtime=await import(pathToFileURL(out))}finally{rmSync(tmp,{recursive:true,force:true})}
const data=await runtime.actors(),dt=1/60,tex=new T.Texture()
const fixture=()=>({kind:'player',x:0,z:0,y:0,yaw:0,pitch:0,moving:0,travel:0,grounded:true,face:0,hp:100,wind:0,swing:0,cast:0,castRank:1,castKind:'fire',castAbility:'fire',castVariant:'tap',equipped:'fire',charge:0,fall:0,hurt:0,support:0,deck:0,shield:false,stun:0,cycle:0,aim:false})
function actor(type){
 const scene=new T.Group(),m=fixture();let run,rig
 if(type==='studio'){
   const root=new T.Group();scene.add(root);const native=runtime.humanCharacter(root,data,runtime.studioSpec,{model:'woman'}),outfit=runtime.studioSpec.assets[runtime.studioSpec.character.outfit]
   runtime.fittedOutfit(native,native.source,Object.fromEntries(['coat','trousers','skin','shoes'].map(k=>[k,new T.Color(outfit[k])])));native.face({});const motion=native.motion({floor:()=>0});rig=native.root
   run=t=>{root.position.set(m.x,0,m.z);m.facing=m.yaw;root.rotation.y=Math.PI-m.yaw;motion.pose(dt,t,m)}
 }else{
   const art=new runtime.Art({tiles:Array(7).fill(tex),actors:data,armor:Array(4).fill(tex),light:tex,cast:tex}),draw=runtime.model(scene,art,m,{i:0,height:()=>0,time:0});rig=scene.getObjectByName('Humano');run=t=>draw(t,0,false,true)
 }
 scene.updateMatrixWorld(true);const bones=Object.fromEntries(['Head','thigh_l','thigh_r','calf_l','calf_r','foot_l','foot_r'].map(k=>[k,rig.getObjectByName(k)]));const forward=new T.Vector3(0,0,1).applyQuaternion(rig.getWorldQuaternion(new T.Quaternion())).applyQuaternion(bones.Head.getWorldQuaternion(new T.Quaternion()).invert())
 const lengths=['l','r'].flatMap(side=>[[bones['thigh_'+side],bones['calf_'+side]],[bones['calf_'+side],bones['foot_'+side]]].map(([a,b])=>a.getWorldPosition(new T.Vector3()).distanceTo(b.getWorldPosition(new T.Vector3()))))
 return {scene,m,rig,run,bones,forward,lengths}
}
function sample(type,travel,speed){
 const {scene,m,rig,run,bones,forward,lengths}=actor(type);const result={minSep:Infinity,maxHead:0,range:[[],[]],maxBoneError:0}
 for(let i=0;i<180;i++){
   m.travel=travel;m.moving=speed;m.x+=Math.sin(travel)*speed*dt;m.z-=Math.cos(travel)*speed*dt;m.cycle+=speed*dt
   const authority=[m.x,m.y,m.z,m.yaw,m.travel,m.moving,m.hp,m.grounded];run(i*dt);scene.updateMatrixWorld(true);assert.deepEqual([m.x,m.y,m.z,m.yaw,m.travel,m.moving,m.hp,m.grounded],authority)
   if(i<60)continue
   const head=forward.clone().applyQuaternion(bones.Head.getWorldQuaternion(new T.Quaternion())),yaw=Math.abs(Math.atan2(head.x,-head.z));result.maxHead=Math.max(result.maxHead,yaw)
   const feet=['l','r'].map(side=>rig.worldToLocal(bones['foot_'+side].getWorldPosition(new T.Vector3())));result.minSep=Math.min(result.minSep,feet[0].x-feet[1].x)
   for(let j=0;j<2;j++)result.range[j].push(feet[j].x*Math.sin(travel)-feet[j].z*Math.cos(travel))
   const now=['l','r'].flatMap(side=>[[bones['thigh_'+side],bones['calf_'+side]],[bones['calf_'+side],bones['foot_'+side]]].map(([a,b])=>a.getWorldPosition(new T.Vector3()).distanceTo(b.getWorldPosition(new T.Vector3()))));for(let j=0;j<now.length;j++)result.maxBoneError=Math.max(result.maxBoneError,Math.abs(now[j]-lengths[j]))
 }
 return {...result,range:result.range.map(a=>Math.max(...a)-Math.min(...a)),path:[m.x,m.z]}
}

test('directional capture phases align mirrored support, adjacent diagonals blend and forward/back cardinal remain distinct',()=>{
 assert.equal(runtime.stridePhase('right',0),.125);assert.equal(runtime.stridePhase('left',0),.625);assert.equal(runtime.stridePhase('walk',.2),.2)
 const matcher=new runtime.MotionMatcher(data.clips),g={delta:Math.PI/4,phase:.25,run:0,move:1,speed:2}
 for(let i=0;i<60;i++)matcher.update(g,dt,false,false,1)
 assert.ok(Math.abs(matcher.weights.walk-.5)<.005&&Math.abs(matcher.weights.right-.5)<.005)
 assert.ok(matcher.weights.back+matcher.weights.left+matcher.weights.run<.005)
 g.delta=-3*Math.PI/4;for(let i=0;i<60;i++)matcher.update(g,dt,false,false,1)
 assert.ok(Math.abs(matcher.weights.back-.5)<.005&&Math.abs(matcher.weights.left-.5)<.005)
 assert.ok(g.matchedLength>=g.sourceLength)
})

test('actual Studio female and Divina rig keep forward gaze, non-crossing feet and anatomy on 36 directional paths',()=>{
 const directions=[0,Math.PI,-Math.PI/2,Math.PI/2,Math.PI/4,-3*Math.PI/4]
 for(const type of ['studio','divina'])for(const travel of directions)for(const speed of [2,4.7,7]){
   const r=sample(type,travel,speed)
   assert.ok(r.minSep>.06,`${type} ${travel} ${speed}: crossed ankles ${r.minSep}`)
   assert.ok(r.maxBoneError<.0001,`${type}: leg length ${r.maxBoneError}`)
   assert.ok(r.maxHead<.5,`${type} ${travel}: camera-intent yaw ${r.maxHead}`)
   if(type==='studio'&&Math.abs(Math.abs(travel)-Math.PI/2)<1e-6&&speed===4.7)assert.ok(r.range.every(v=>v>.34),'actual wider lateral excursion')
   if(type==='studio'&&travel===Math.PI&&speed===4.7)assert.ok(r.range.every(v=>v>.65),'actual wider rear excursion')
 }
})

test('directional neutralization runs before the explicit gaze overlay, keeping requested look',()=>{
 const scene=new T.Group(),r=runtime.humanCharacter(scene,data,runtime.studioSpec,{model:'man'}),upper=runtime.upperBody(r.bones),head=r.bones.Head
 const forward=new T.Vector3(0,0,1).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()).invert());upper.save()
 for(let i=0;i<40;i++){
   upper.restore();head.rotateY(.9);upper.centerLocomotion(1);upper.look(dt,.62,.1,1);scene.updateMatrixWorld(true)
 }
 const dir=forward.applyQuaternion(head.getWorldQuaternion(new T.Quaternion()));const yaw=Math.atan2(dir.x,dir.z)
 assert.ok(Math.abs(yaw-.62)<.22,`explicit gaze lost ${yaw}`)
})
