import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,validate,worldExtent} from '../studio/world.js'
import {landscape} from '../studio/authoring/landscape.js'
import {territory,regionalOrigin,livingEnvironment} from '@travessia/engine/living-environment'
import {genesisRecipe} from '@travessia/engine/world-genesis'

function project(){
 const d=blank()
 landscape(d,'river',{biome:'dark-forest',width:5.5,amplitude:5})
 d.environment.surface='procedural'
 d.ecology={...territory(42),genesis:genesisRecipe(),strokes:[
  {kind:'forest',points:[[-20,-14],[-15,14],[15,14],[21,-14]],radius:9,strength:1,softness:.4,erase:false},
  {kind:'stone',points:[[19,12],[19,-12]],radius:5,strength:1,softness:.4,erase:false}
 ]}
 return validate(d)
}
// Same native pre-corridor authority as studio-bridge-ecology-corridor:
// no new terrain, just the old protection list over the actual authored valley.
function former(doc,snapshot=null){
 const {ecology,...bare}=doc,field=makeWorld(bare).field
 const sites=[{...(doc.playerSpawn??{x:0,z:7}),radius:1.55}]
 const env=livingEnvironment({field,extent:worldExtent(doc),recipe:ecology,climatology:regionalOrigin(ecology),
  protectedSites:sites,paths:field.spec.paths??[],readOnlyBed:true,snapshot})
 field.ecology=env
 return field
}
test('compatible native Gênese crossing checkpoint retains real historical terrain, carried rock, ecological clocks and exact continuation',()=>{
 const doc=project(),old=former(doc),e=old.ecology,newField=makeWorld(doc).field
 const newIdentity=newField.ecology.checkpoint().identity
 assert.notEqual(e.checkpoint().identity,newIdentity)
 // This native corridor already lies in the physically protected approach.
 // All 29 actual history channels and occupants are identical; only the
 // authored protection identity changed, so migration must be possible.
 assert.deepEqual(old.heights,newField.heights)
 assert.deepEqual(old.genesis.grid,newField.genesis.grid)
 assert.deepEqual(e.points,newField.ecology.points)
 const first=e.checkpoint()
 const rock=e.points.find(p=>p.kind==='boulder'&&Math.abs(p.x)>8)
 assert(rock)
 assert.equal(e.interact({x:rock.x,z:rock.z,y:rock.y,yaw:0},'take'),true)
 e.advanceDays(3,'rain');e.advanceDays(2,'dry')
 for(let i=0;i<37;i++)e.step()
 const saved=e.checkpoint(),original=JSON.stringify(saved)
 assert.deepEqual(saved.removed,[rock.id])
 assert.equal(saved.slots,80);assert.equal(saved.frames,37);assert.notEqual(saved.values,first.values)
 assert.deepEqual(former(doc,saved).ecology.checkpoint(),saved,'original admitted world is valid')
 const expected=makeWorld(doc,{...saved,identity:newIdentity}).field
 const resumed=makeWorld(doc,saved).field
 assert.equal(JSON.stringify(saved),original)
 assert.deepEqual(resumed.heights,expected.heights)
 assert.deepEqual(resumed.genesis.grid,expected.genesis.grid)
 assert.deepEqual(resumed.ecology.points,expected.ecology.points)
 assert.deepEqual(resumed.ecology.checkpoint(),expected.ecology.checkpoint())
 assert.deepEqual(resumed.ecology.checkpoint().removed,[rock.id])
 resumed.ecology.advanceDays(1,'rain');expected.ecology.advanceDays(1,'rain')
 assert.deepEqual(resumed.ecology.checkpoint(),expected.ecology.checkpoint())
})
test('foreign native Gênese crossing memory still rejects without changing retained bytes',()=>{
 const doc=project(),old=former(doc),saved=old.ecology.checkpoint(),foreign=structuredClone(doc)
 foreign.ecology.genesis.age++
 const original=JSON.stringify(saved)
 assert.throws(()=>makeWorld(foreign,saved),/Memória ecológica incompatível/)
 assert.equal(JSON.stringify(saved),original)
 const clean=makeWorld(doc).field,good=clean.ecology.checkpoint(),bad={...good,values:good.values.slice(8)}
 const invalid=JSON.stringify(bad)
 assert.throws(()=>makeWorld(doc,bad),/Memória ecológica incompatível/)
 assert.equal(JSON.stringify(bad),invalid)
 assert.deepEqual(makeWorld(doc,good).field.ecology.checkpoint(),good)
})

test('actual formerly admitted single-margin Gênese history rejects a different two-margin formation, preserving old bytes',async()=>{
 const {authorChapter}=await import('../studio/authoring/chapters.js')
 const {campaignData,sceneDoc}=await import('../studio/campaign.js')
 const d=blank(),mission={when:'reach',title:'Cruzar',x:0,z:1,radius:1.5,reward:'Ponte'}
 const edit=(type,extra={})=>authorChapter(d,{type,id:'genesis-corridor-native',title:'Vale vivo',chapter:'Vale',mission,...extra})
 landscape(d,'river',{width:5.5,biome:'dark-forest',amplitude:5})
 d.environment.surface='procedural'
 d.ecology={...territory(42),genesis:genesisRecipe(),strokes:[
  {kind:'forest',points:[[-20,-14],[-15,14],[15,14],[21,-14]],radius:9,strength:1,softness:.4,erase:false}
 ]}
 edit('start');edit('mission');const from=d.campaign.active
 edit('append',{chapter:'Margem',location:'bridge',course:{targetX:6}});const to=d.campaign.active
 edit('mission',{chapter:'Margem',mission:{...mission,z:-24,reward:'Margem'}})
 edit('open',{scene:from});validate(d)
 const data=campaignData(d),world=sceneDoc(data.document,from).world,other=sceneDoc(data.document,to).world
 assert.equal(other.playerSpawn.x,6)
 // Exact former single-entry authority, not a fabricated identity or grid.
 const {ecology,...bare}=world,sites=[{...world.playerSpawn,radius:1.55}]
 const oldWorld=(snapshot=null)=>{
  const f=makeWorld(bare).field
  f.ecology=livingEnvironment({field:f,extent:worldExtent(world),recipe:ecology,climatology:regionalOrigin(ecology),
   protectedSites:sites,paths:f.spec.paths??[],readOnlyBed:true,snapshot})
  return f
 }
 const old=oldWorld();old.ecology.advanceDays(2,'rain')
 const saved=old.ecology.checkpoint(),raw=JSON.stringify(saved)
 assert.deepEqual(oldWorld(saved).ecology.checkpoint(),saved)
 const current=makeWorld(world,null,null,{collection:data.document}).field
 assert(old.heights.some((v,i)=>v!==current.heights[i]),'actual reserved destination changes the physical formation')
 for(const channel of ['delta','moisture','moss'])
  assert(old.genesis.grid[channel].some((v,i)=>v!==current.genesis.grid[channel][i]))
 assert.throws(()=>makeWorld(world,saved,null,{collection:data.document}),/formação reservada da ponte/)
 assert.equal(JSON.stringify(saved),raw)
 assert.deepEqual(oldWorld(saved).ecology.checkpoint(),saved)
})
