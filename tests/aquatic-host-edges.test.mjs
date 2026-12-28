import assert from 'node:assert/strict'
import {test} from 'node:test'
import { createAquaticHostEdges } from '../engine/src/articulation/aquatic-host-edges.js'
import {createAquaticRecoveryEligibility} from '../engine/src/articulation/aquatic-recovery.js'
const loaded={mass:70,fluid:[{wetVolume:.02,displacedMass:20}],contacts:[{id:'sole-l',signed:0}],reactions:[{id:'sole-l',ns:5}],supports:['sole-l','sole-r'],phase:'resting',restReady:true,reachableFloor:true,recoverAllowed:true}
const float={...loaded,fluid:[{wetVolume:.071,displacedMass:71}],contacts:[],reactions:[]}
function fixture(){
 const gate=createAquaticRecoveryEligibility(),edges=createAquaticHostEdges()
 let tick=0
 function observe(row){const x=gate.observe({...row,tick:tick++});edges.observe(x);return x}
 const rest=(n=24,row=loaded)=>{let x;for(let i=0;i<n;i++)x=observe(row);return x}
 const recover=()=>edges.recover(()=>gate.reserve(gate.current.generation))
 return {gate,edges,observe,rest,recover}
}
test('first supported controlled permission may be checked repeatedly, actual denied probe executes once',()=>{
 const {edges,observe}=fixture()
 observe({...loaded,phase:'controlled'})
 let calls=0
 for(let i=0;i<5;i++)assert.equal(edges.mayProbe(),true) // no callback yet, native standing clearance may be unavailable
 assert.equal(edges.probe(()=>{calls++;return false}),false)
 for(let i=0;i<200;i++){
  observe({...loaded,phase:'controlled'});assert.equal(edges.mayProbe(),false)
  assert.equal(edges.probe(()=>{calls++;return true}),false)
 }
 assert.equal(calls,1);assert.equal(edges.receipt.denied,1)
})
test('after denial neither changing permissions, wall clearance, transient contact nor time grants a retry',()=>{
 const {edges,observe,rest,recover}=fixture()
 observe({...loaded,phase:'controlled'});assert.equal(edges.probe(()=>false),false)
 rest(60,{...loaded,recoverAllowed:false});rest(60)
 assert.equal(recover(),'defer')
 observe({...float,phase:'falling'})
 observe({...loaded,phase:'controlled'});assert.equal(edges.mayProbe(),false)
 rest(23);assert.equal(recover(),'defer')
 observe({...float,phase:'falling'});rest(23);assert.equal(recover(),'defer')
 observe(loaded);assert.equal(recover(),'assisted');assert.equal(recover(),'defer')
 observe({...loaded,phase:'rising'});assert.equal(edges.mayProbe(),false)
 observe({...loaded,phase:'controlled'});assert.equal(edges.mayProbe(),true)
 assert.equal(edges.probe(()=>true),true);assert.equal(edges.probe(()=>true),false)
 assert.equal(edges.receipt.accepted,true)
})
test('native recovery clearance denial spends that generation; support loss and stable rest permit a new one',()=>{
 const {edges,observe,rest,recover}=fixture()
 observe({...loaded,phase:'controlled'});edges.probe(()=>false)
 observe({...float,phase:'falling'});rest()
 assert.equal(edges.recover(()=>false),'blocked')
 rest(60);assert.equal(recover(),'defer')
 observe({...loaded,phase:'controlled'});assert.equal(edges.mayProbe(),false)
 observe({...float,phase:'falling'});rest()
 assert.equal(recover(),'assisted')
 observe({...loaded,phase:'controlled'});assert.equal(edges.probe(()=>true),true)
})
test('prior legacy denial plus wet entry without actual lost support cannot invent a new edge',()=>{
 const {edges,observe,rest,recover}=fixture()
 observe({...loaded,fluid:[],phase:'controlled'});edges.noteLegacyDenial()
 observe({...loaded,phase:'controlled'});assert.equal(edges.mayProbe(),false)
 rest(90);assert.equal(recover(),'defer')
 observe({...float,phase:'falling'});rest()
 assert.equal(recover(),'assisted');observe({...loaded,phase:'controlled'});assert.equal(edges.probe(()=>true),true)
})
test('never-wet legacy receipt delegates all decisions untouched; even false callbacks cannot be executed in optional policy',()=>{
 const {edges,observe}=fixture()
 for(let i=0;i<1000;i++){
  observe({...loaded,fluid:[],phase:i%2?'resting':'controlled'})
  assert.equal(edges.recover(()=>{throw Error('unexpected duplicate')}),'defer')
  assert.equal(edges.probe(()=>{throw Error('unexpected duplicate')}),false)
 }
 assert.equal(edges.receipt.spentRecovery,0);assert.equal(edges.receipt.spentProbe,0)
})
