import test from 'node:test'
import assert from 'node:assert/strict'
import {physicalStimulus} from '@travessia/engine/physical-stimuli'
import {createThermalMaterialState} from '@travessia/engine/thermal-material-state'
import {materialResponse,prototypePhysicalMaterials,prototypeResistance} from '@travessia/engine/physical-materials'
import {createVegetationReaction} from '@travessia/engine/vegetation-reaction'
test('thermal extraction consumes nonnegative energy, never creates cold debt/replay or mobilizes mechanical receivers',()=>{
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<=eps,JSON.stringify({a,b,eps}))
const profile={version:1,heatCapacityJPerK:100,coolingHalfLifeSeconds:1,maxRiseK:10,rainCooling:2,windCooling:1}
const packet=(id,tick,mode,heatJ)=>({version:1,sourceId:'test',eventId:id,tick,positionM:[0,1,0],direction:[0,1,0],shape:'sphere',radiusM:1,durationTicks:0,mode,heatJ})
function balance(r){near(r.inputJ,r.extractedJ+r.rejectedJ);near(r.storedBeforeJ,r.storedAfterJ+r.dissipatedJ+r.extractedJ);assert.ok(r.extractedJ>=0&&r.extractedJ<=r.inputJ&&r.storedAfterJ>=0)}
const s=createThermalMaterialState();s.register('wood',profile);s.register('wood2',profile);s.advance(1)
let cold=s.receive('wood',packet('cold',1,'thermal-extraction',450));assert.equal(cold.reason,'cold');balance(cold);assert.equal(cold.extractedJ,0)
let h=s.receive('wood',packet('heat',1,'thermal',600));assert.equal(h.retainedJ,600)
assert.equal(s.receive('wood',packet('cold',1,'thermal-extraction',450)).reason,'duplicate')
s.advance(2);let r=s.receive('wood',packet('extract1',2,'thermal-extraction',450));balance(r);assert.equal(r.extractedJ,450);assert.ok(r.storedAfterJ>0)
assert.equal(s.receive('wood2',packet('extract1',2,'thermal-extraction',450)).reason,'duplicate')
s.advance(3);r=s.receive('wood',packet('extract2',3,'thermal-extraction',1800));balance(r);assert.equal(r.storedAfterJ,0)
const snap=s.checkpoint();const copy=createThermalMaterialState({checkpoint:structuredClone(snap)});assert.deepEqual(copy.checkpoint(),snap)
copy.advance(4);assert.equal(copy.receive('wood',packet('extract1',4,'thermal-extraction',450)).reason,'duplicate')
for(const bad of [-1,NaN,Infinity])assert.throws(()=>physicalStimulus(packet('bad',4,'thermal-extraction',bad)))
assert.throws(()=>physicalStimulus({...packet('bad',4,'thermal-extraction',1),energyJ:20}))
const sink=physicalStimulus(packet('exclusive',1,'thermal-extraction',450));const stone=materialResponse(sink,prototypePhysicalMaterials['dry-loam'],prototypeResistance['dry-loam'],{availableM3:.01});assert.equal(stone.kind,'none');assert.equal(stone.workJ,0);const vegetation=createVegetationReaction();vegetation.begin(1,false,[]);assert.equal(vegetation.impact(sink,450,[]).reason,'unsupported');vegetation.advance(1);vegetation.dispose();

})
