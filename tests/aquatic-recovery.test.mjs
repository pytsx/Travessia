import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {classifyAquaticSupport,createAquaticRecoveryEligibility} from '../engine/src/articulation/aquatic-recovery.js'
const raw=JSON.parse(readFileSync(new URL('./fixtures/actual-wet-support-samples.json',import.meta.url),'utf8'))
const support={mass:70,fluid:[{wetVolume:.02,displacedMass:20}],contacts:[{id:'sole-l',signed:0}],reactions:[{id:'sole-l',ns:5}],supports:['sole-l','sole-r'],phase:'resting',restReady:true,reachableFloor:true,recoverAllowed:true}
const floating={...support,fluid:[{wetVolume:.071,displacedMass:71}],contacts:[{id:'trunk',signed:.001}],reactions:[]}
test('never-wet dry actor stays on existing recovery and handoff policy, even with no floor support',()=>{
 const gate=createAquaticRecoveryEligibility()
 for(let i=0;i<1000;i++){
  const r=gate.observe({...support,tick:i,fluid:[],contacts:[],reactions:[],phase:i%2?'controlled':'resting'})
  assert.equal(r.mode,'dry');assert.equal(r.decision,'legacy');assert.equal(r.adoptionDecision,'legacy');assert.equal(r.generation,null);assert.equal(gate.reserve(1),false)
 }
})
test('measured actual wet support samples distinguish genuine wading, lost support and float',()=>{
 const measured=tick=>{const row=raw.rows.find(r=>r.tick===tick);return classifyAquaticSupport({...row,mass:raw.mass,supports:raw.supports,restReady:tick===886,reachableFloor:row.contacts.length>0,recoverAllowed:true})}
 const initial=measured(52);assert.ok(initial.wet&&initial.groundNs>0);assert.equal(initial.recovery,'defer')
 const supported=measured(886);assert.equal(supported.mode,'wading');assert.equal(supported.recovery,'existing-recover-eligible');assert.equal(supported.adoption,'defer')
 const lost=measured(960);assert.equal(lost.physicalFloorSupport,false);assert.equal(lost.recovery,'defer')
 const last=measured(990);assert.equal(last.mode,'floating');assert.equal(last.groundNs,0);assert.equal(last.recovery,'defer');assert.equal(last.adoption,'defer');assert.ok(last.buoyancyRatio>1.11)
})
test('actual positive loaded floor, not geometric proximity or raw reaction alone, can witness supported wading',()=>{
 const valid=classifyAquaticSupport(support);assert.equal(valid.mode,'wading');assert.equal(valid.recovery,'existing-recover-eligible');assert.deepEqual(valid.loaded,['sole-l']);assert.equal(valid.groundNs,5)
 for(const invalid of [{reactions:[]},{contacts:[{id:'sole-l',signed:.003}]},{reactions:[{id:'other',ns:5}]},{reactions:[{id:'sole-l',ns:0}]}]){
  const x=classifyAquaticSupport({...support,...invalid});assert.equal(x.physicalFloorSupport,false);assert.equal(x.recovery,'defer');assert.equal(x.mode,'submerged-unsupported')
 }
 const prone=classifyAquaticSupport({...support,contacts:[{id:'palm',signed:0}],reactions:[{id:'palm',ns:2}]})
 assert.equal(prone.mode,'wet-floor-supported');assert.equal(prone.supportAdmission,true);assert.equal(prone.supportHandoff,false)
 for(const n of [{phase:'falling'},{restReady:false},{reachableFloor:false},{recoverAllowed:false}])assert.equal(classifyAquaticSupport({...support,...n}).supportAdmission,false)
})
test('buoyancy-dominated unsupported float never authorizes an existing ground handoff, even with transient contact',()=>{
 const gate=createAquaticRecoveryEligibility();let r=gate.observe({...floating,tick:0})
 assert.equal(r.mode,'floating');assert.equal(r.decision,'defer');assert.equal(r.adoptionDecision,'defer')
 r=gate.observe({...floating,tick:1,phase:'controlled',contacts:support.contacts,reactions:support.reactions})
 assert.ok(r.groundNs>0);assert.equal(r.fluidDominant,true);assert.equal(r.physicalFloorSupport,false);assert.equal(r.adoptionDecision,'defer')
})
test('reserve once per stable physically witnessed support re-entry, no permission or one-tick-load retry',()=>{
 const gate=createAquaticRecoveryEligibility();let tick=0;gate.observe({...floating,tick:tick++})
 let r
 for(let i=0;i<23;i++){r=gate.observe({...support,tick:tick++});assert.equal(r.generation,1);assert.equal(r.decision,'defer')}
 r=gate.observe({...support,tick:tick++});assert.equal(r.loadedRestTicks,24);assert.equal(r.generation,1);assert.equal(r.decision,'existing-recover-candidate');assert.equal(gate.reserve(1),true);assert.equal(gate.reserve(1),false)
 assert.equal(gate.observe({...support,tick:tick++,recoverAllowed:false}).decision,'defer');assert.equal(gate.observe({...support,tick:tick++}).decision,'already-requested')
 assert.equal(gate.observe({...support,tick:tick++,phase:'controlled'}).adoptionDecision,'existing-probe-required')
 assert.equal(gate.observe({...floating,tick:tick++}).generation,null)
 r=gate.observe({...support,tick:tick++,fluid:[],contacts:[],reactions:[]});assert.equal(r.decision,'defer');assert.equal(r.generation,null)
 for(let i=0;i<23;i++){r=gate.observe({...support,tick:tick++,fluid:[]});assert.equal(r.mode,'dry');assert.equal(r.generation,2);assert.equal(r.decision,'defer')}
 // A single unsupported interruption clears the rest witness. A later
 // physical generation must prove the same existing 24 loaded rest ticks.
 assert.equal(gate.observe({...floating,tick:tick++}).loadedRestTicks,0)
 for(let i=0;i<23;i++){r=gate.observe({...support,tick:tick++,fluid:[]});assert.equal(r.generation,3);assert.equal(r.decision,'defer')}
 r=gate.observe({...support,tick:tick++,fluid:[]});assert.equal(r.decision,'existing-recover-candidate');assert.equal(gate.reserve(2),false);assert.equal(gate.reserve(3),true);assert.equal(gate.reserve(3),false)
})

test('malformed evidence fails before changing the observed generation or reservation',()=>{
 const gate=createAquaticRecoveryEligibility();const first=gate.observe({...floating,tick:0})
 for(const invalid of [{mass:0},{fluid:[{wetVolume:0,displacedMass:1}]},{contacts:[{id:'sole-l',signed:NaN}]},{reactions:[{id:'sole-l',ns:-1}]},{reachableFloor:'yes'}])assert.throws(()=>gate.observe({...support,...invalid,tick:1}),/Invalid aquatic support witness/)
 assert.equal(gate.current,first);assert.throws(()=>gate.observe({...support,tick:0}),/Invalid aquatic support witness/);assert.equal(gate.current,first);assert.equal(gate.observe({...support,tick:1}).generation,1)
})


test('missing or skipped native ticks cannot manufacture stable loaded rest',()=>{
 const gate=createAquaticRecoveryEligibility();gate.observe({...floating,tick:0})
 for(let i=1;i<24;i++)assert.equal(gate.observe({...support,tick:i}).decision,'defer')
 const r=gate.observe({...support,tick:25});assert.equal(r.loadedRestTicks,1);assert.equal(r.decision,'defer')
 assert.throws(()=>gate.observe({...support,tick:25}),/Invalid aquatic support witness/)
 assert.equal(gate.current,r)
})
