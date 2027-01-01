import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,studioSpec,validate,defaultBasin} from '../studio/world.js'
import {territory} from '@travessia/engine/living-environment'
import {environmentDefaults} from '../studio/environment.js'
import {resolvePlayerSpawn,resolveCampaignTarget,resolveCampaignCheckpoint} from '../studio/player-spawn.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {landscape} from '../studio/authoring/landscape.js'
import {campaignData,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {authorChapter} from '../studio/authoring/chapters.js'

const spawn=(x,z)=>({version:1,x,z,yaw:0})
const authored=()=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
 ecology:{...territory(42),strokes:[{kind:'river',points:[[-29,-6],[2,-8],[22,-4]],radius:2.5,strength:1,softness:.4,erase:false}]}})

test('new Studio spawn reads the real painted river, not just shallow basin or native valley',()=>{
 const doc=authored(),before=JSON.stringify(doc),{field}=makeWorld(validate(doc))
 assert.ok(field.riverWater);assert.equal(field.submerged,undefined);assert.equal(field.shallowWater,undefined)
 const point=spawn(11.5,-6),body={...point,y:0}
 const depth=field.riverWater.submerged(body,0,1)
 assert.ok(depth>.6)
 // Existing slope and obstacle guards would permit this real field point.
 const dryField={...field,riverWater:undefined}
 assert.equal(resolvePlayerSpawn(point,{field:dryField}).ground,field.height(point.x,point.z))
 assert.throws(()=>resolvePlayerSpawn(point,{field}),/Ponto inicial submerso/)
 let wet=0,dry=0
 for(let x=-25;x<=20;x+=.5)for(let z=-11;z<=-1;z+=.25){
  const pos=spawn(x,z),d=field.riverWater.submerged({...pos,y:0},0,1)
  let former;try{former=resolvePlayerSpawn(pos,{field:dryField})}catch{continue}
  if(d>.01){assert.throws(()=>resolvePlayerSpawn(pos,{field}),/Ponto inicial submerso/);wet++}
  else{assert.deepEqual(resolvePlayerSpawn(pos,{field}),former);dry++}
 }
 assert.ok(wet>1000&&dry>0)
 const safe=spawn(0,7)
 assert.deepEqual(resolvePlayerSpawn(safe,{field}),resolvePlayerSpawn(safe,{field:dryField}))
 assert.deepEqual(resolvePlayerSpawn(undefined,{field}),{position:{x:0,z:7,yaw:0},legacy:true})
 assert.equal(JSON.stringify(doc),before)
 console.log({depth,wet,dry})
})

test('previously admitted live painted-river checkpoint remains exact across JSON and rebuilt native physics',()=>{
 const d=authored(),world=makeWorld(validate(d)),{field}=world
 const physics=characterController(studioSpec,field,{resolution:64})
 let reopened
 try{
  const body=spawnCharacter(studioSpec,{x:11.5,z:-6,y:0})
  for(let i=0;i<60;i++)physics.step(body,1/60,{dx:0,dz:0})
  assert.ok(body.grounded&&field.riverWater.submerged(body,0,1)>.6)
  const stored={x:body.x,y:body.y,z:body.z,yaw:body.yaw,pitch:0}
  assert.throws(()=>resolvePlayerSpawn(spawn(body.x,body.z),{field}),/submerso/)
  assert.deepEqual(resolveCampaignCheckpoint(stored,{field,physics}),stored)
  assert.deepEqual(resolveCampaignCheckpoint(stored,{field,physics,resident:false}),stored)
  const restore=JSON.parse(JSON.stringify({doc:d,pose:stored})),newWorld=makeWorld(validate(restore.doc))
  reopened=characterController(studioSpec,newWorld.field,{resolution:64})
  assert.deepEqual(resolveCampaignCheckpoint(restore.pose,{field:newWorld.field,physics:reopened}),stored)
  console.log({stored,wet:field.riverWater.submerged(body,0,1)})
 }finally{physics.dispose();reopened?.dispose()}
})

test('ordinary, shallow, native valley and dry authored contracts retain their original results',()=>{
 const clean=makeWorld(validate(blank())).field,safe=spawn(0,7)
 assert.equal(resolvePlayerSpawn(safe,{field:clean}).ground,0)
 const shallow=makeWorld(validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},water:{...defaultBasin}})).field
 const s=spawn(shallow.shallowWater.minX+shallow.shallowWater.width/2,shallow.shallowWater.minZ+shallow.shallowWater.length/2)
 assert.ok(shallow.shallowWater.submerged({...s,y:0},0,1)>.1)
 assert.throws(()=>resolvePlayerSpawn(s,{field:shallow}),/submerso/)
 assert.deepEqual(resolvePlayerSpawn(safe,{field:shallow}),resolvePlayerSpawn(safe,{field:clean}))
 const native=blank()
 landscape(native,'terrain',{width:6,amplitude:6,biome:'dark-forest'})
 landscape(native,'river',{width:6,amplitude:6,biome:'dark-forest'})
 const {field}=makeWorld(validate(native))
 assert.equal(typeof field.submerged,'function')
 assert.ok(resolvePlayerSpawn(native.playerSpawn,{field}))
 let wet=0
 for(let x=-20;x<=20;x+=.5){const z=field.river(x),p=spawn(x,z)
  if(field.submerged({...p,y:0},0,1)>.1){
   try{resolvePlayerSpawn(p,{field:{...field,submerged:undefined,riverWater:undefined}})}catch{continue}
   assert.throws(()=>resolvePlayerSpawn(p,{field}),/submerso/);wet++
  }
 }
 assert.ok(wet>0)
})


test('existing authored campaign visit and mission targets in painted water remain valid, unlike a new player spawn',()=>{
 const d=authored()
 const edit=(type,extra={})=>authorChapter(d,{type,id:'river-legacy',title:'Rio',chapter:'Margens',...extra})
 edit('start')
 const mission={title:'Travessia',when:'reach',x:11.5,z:-6,radius:1,reward:'Sinal',
   beats:[{id:'beat-wet',title:'Margem',kind:'visit',on:'both',x:-22,z:-6,radius:1}]}
 edit('mission',{mission})
 const data=campaignData(d),world=sceneDoc(data.document,data.document.entry).world
 const {field}=makeWorld(world,null,null,{collection:data.document})
 for(const {x,z} of [mission,...mission.beats]){
  const p=spawn(x,z)
  assert.ok(field.riverWater.submerged({...p,y:0},0,1)>.6)
  assert.ok(resolveCampaignTarget(p,{field}))
  assert.throws(()=>resolvePlayerSpawn(p,{field}),/submerso/)
 }
 const original=JSON.stringify(d)
 assert.doesNotThrow(()=>checkCampaign(data))
 assert.doesNotThrow(()=>checkCampaign(campaignData(JSON.parse(original))))
 assert.equal(JSON.stringify(d),original)
 // Existing safety guards still apply to mission targets.
 for(const resolve of [resolveCampaignTarget,resolvePlayerSpawn]){
  assert.throws(()=>resolve(spawn(32,0),{field}),/fora/)
  assert.throws(()=>resolve(spawn(0,7),{field,obstacles:[{x:0,z:7,r:1,bottom:0,top:2}]}),/bloqueado/)
  const shallow=makeWorld(validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},water:{...defaultBasin}})).field
  assert.throws(()=>resolve(spawn(0,2),{field:shallow}),/submerso/)
 }
})
