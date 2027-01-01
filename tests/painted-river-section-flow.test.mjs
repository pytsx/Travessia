
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {blank,validate,makeWorld} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory,validateTerritory,masks,distanceToStroke} from '../engine/src/territorial-intent.js'
import {drainTerritory} from '../engine/src/drainage-corridor.js'

const route=[[-29,-6],[2,-8],[22,-4]],stroke=(points=route)=>({kind:'river',points,radius:4,strength:1,softness:.4,erase:false})
const policy=(apronM=1,maxExcavationM3=800)=>({version:1,mode:'section-flow-v1',apronM,outlet:'boundary-or-confluence-v1',maxExcavationM3,maxWetAreaM2:500,maxWaterCapacityM3:250})
const doc=(seed=2027,amplitude=1,strokes=[stroke()],hydraulics)=>({...blank(),seed,relief:amplitude?'hills':'flat',amplitude,environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},ecology:{...territory(seed),strokes,...(hydraulics===undefined?{}:{hydraulics})}})
const world=d=>makeWorld(validate(d))
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)
const digest=(f,r=f.ecology.river)=>{const h=createHash('sha256');for(const a of [f.heights,r.surface,Uint32Array.from(r.triangles)])h.update(bytes(a));h.update(JSON.stringify(r.courses));return h.digest('hex')}
const same=(a,b)=>assert.deepEqual(bytes(a),bytes(b))

test('six legacy native worlds preserve prior geometry and route byte-for-byte',()=>{
 const cases=[[42,3,'fec69a30bfdd4428d973cf50c704f8cdb8e3481f6fd97b66e54b22ff4aa4dc17'],[137,3,'40c3ae05fd5aec8a27be3f90afe2b56ab2c68ccc28f7f2caa45dbacd01b9e481'],[42,1,'683224ffb3ec4a91bd3ac9b912a3bd218e569f178936c4bbc37a94a31cb0edf0'],[137,1,'16c929a30c6c2d8a979da655e2488c82c4321735addbd0eeca924fdba65849f8'],[777,1,'12fbb700cd15f2e0ac3a3c78dbd1dc5d6fb951ff70b887ac4e8af0a78190f6ab'],[2027,1,'8d8ad74f9a6375355b5d1be1d62ae217de8d6949fdcf99c5b626fe629bfb0a3f']]
 for(const [seed,amp,expected] of cases){const f=world(doc(seed,amp)).field,r=f.ecology.river;assert.equal(digest(f),expected);assert.equal(r.certificate,undefined)}
})
test('the explicit recipe is finite, versioned and requires all author budgets; no silent historical migration',()=>{
 const valid=doc(2027,1,[stroke()],policy()).ecology
 assert.equal(validateTerritory(valid,32),valid)
 for(const bad of [null,{}, {...policy(),version:2},{...policy(),mode:'unknown'},{...policy(),outlet:'unknown'},{...policy(),apronM:-1},{...policy(),apronM:Infinity},{...policy(),maxExcavationM3:NaN},{...policy(),maxWetAreaM2:0},{...policy(),maxWaterCapacityM3:undefined},{...policy(),extra:true}]){
  assert.throws(()=>validateTerritory({...valid,hydraulics:bad},32))
 }
 assert.throws(()=>validateTerritory({...valid,genesis:{}},32))
})
test('slope/centre/port admission refuses five of six current hill traces instead of broadening or drawing a wall',()=>{
 const cases=[[42,3,2,519.062],[137,3,2,618.251],[42,1,1,299.335],[137,1,1,359.534],[777,1,1,316.450]]
 for(const [seed,amp,apron,base] of cases){assert.throws(()=>world(doc(seed,amp,[stroke()],policy(apron,1.25*base))),e=>e.code==='RIVER_SLOPE'&&e.details.slope>e.details.limit&&Number.isFinite(e.details.x)&&Number.isFinite(e.details.z))}
 const r=world(doc(2027,1,[stroke()],policy(1,601.530*1.25))).field.ecology.river
 assert.equal(r.certificate.events,216);assert.equal(r.certificate.bad,0);assert.equal(r.certificate.unauthorized,0);assert.equal(r.certificate.internal,0)
 assert.ok(r.certificate.minDepth>.58&&r.certificate.maxSlope<.14&&r.certificate.excavationM3<517)
})
test('each declared budget and actual native protection fails before the one-shot bed commit',()=>{
 const field=world(doc(2027,1,[])).field,before=field.heights.slice(),base=doc(2027,1,[stroke()],policy()).ecology
 for(const hydraulic of [{...policy(),maxExcavationM3:500},{...policy(),maxWetAreaM2:400},{...policy(),maxWaterCapacityM3:170}]){
  const recipe={...base,hydraulics:hydraulic}
  assert.throws(()=>drainTerritory(recipe,masks(recipe,32,32),field,()=>false),e=>e.code==='RIVER_BUDGET'&&e.details.actual>e.details.limit)
  same(field.heights,before)
 }
 assert.throws(()=>drainTerritory(base,masks(base,32,32),field,(x,z,pad)=>Math.hypot(x+29,z+6)<3+pad))
 same(field.heights,before)
 const r=drainTerritory(base,masks(base,32,32),field,()=>false);assert.notDeepEqual(bytes(field.heights),bytes(before));assert.equal(r.certificate.bad,0)
 const lift=r.lift;r.setStage(1);assert.ok(r.lift>lift);assert.throws(()=>r.setStage(NaN),e=>e.code==='RIVER_STAGE');assert.equal(r.lift,.068)
 // Native authoring reserve is used by the real livingEnvironment host.
 const reserve={kind:'reserve',points:[[-29,-6]],radius:4,strength:1,softness:.4,erase:false}
 assert.throws(()=>world(doc(2027,1,[stroke(),reserve],policy())))
})
// Independent positive-depth connectivity oracle, not the planner's DSU.
// Each mesh edge connects its two triangles iff some vertex is strictly wet.
function verifyEvents(r,bed,expected){
 const triangles=[];for(let i=0;i<r.triangles.length;i+=3)triangles.push(r.triangles.slice(i,i+3))
 const edges=new Map(),adj=Array.from(triangles,()=>[])
 for(let i=0;i<triangles.length;i++)for(let j=0;j<3;j++){const a=triangles[i][j],b=triangles[i][(j+1)%3],k=[Math.min(a,b),Math.max(a,b)].join(',');if(!edges.has(k))edges.set(k,{a,b,t:[]});edges.get(k).t.push(i)}
 for(const {a,b,t} of edges.values())if(t.length===2){adj[t[0]].push([t[1],a,b]);adj[t[1]].push([t[0],a,b])}
 const levels=[...new Set(r.triangles.map(q=>bed[q]-r.surface[q]).filter(t=>t>-.068&&t<.068))].sort((a,b)=>a-b),probes=[-.068,.068];let prev=-.068;for(const L of levels){probes.push((prev+L)/2);prev=L}probes.push((prev+.068)/2)
 const xy=q=>[q%r.n*r.step-r.edge,Math.floor(q/r.n)*r.step-r.edge]
 for(const L of probes){
  const wet=q=>r.surface[q]+L>bed[q],seen=new Uint8Array(triangles.length);let components=0
  for(let t=0;t<triangles.length;t++){if(seen[t]||!triangles[t].some(wet))continue;components++;const stack=[t];seen[t]=1;while(stack.length){const i=stack.pop();for(const [j,a,b] of adj[i])if(!seen[j]&&(wet(a)||wet(b))){seen[j]=1;stack.push(j)}}}
  assert.equal(components,expected,'event '+L)
  for(const {a,b,t} of edges.values())if(t.length===1&&(wet(a)||wet(b))){const A=xy(a),B=xy(b);assert.ok(A.some((x,i)=>Math.abs(x)===r.edge&&x===B[i]),'wet unsupported interior edge')}
 }
}
function verifyNative(f,expected){
 const r=f.ecology.river,bed=f.heights,keys=new Set(),xy=q=>[q%r.n*r.step-r.edge,Math.floor(q/r.n)*r.step-r.edge]
 let count=0
 for(let i=0;i<r.triangles.length;i+=3){
  const ids=r.triangles.slice(i,i+3);keys.add(ids.slice().sort((a,b)=>a-b).join(','))
  const [a,b,c]=ids.map(q=>[...xy(q),r.surface[q]]),dx=b[0]-a[0],dz=b[1]-a[1],ex=c[0]-a[0],ez=c[1]-a[1],D=dx*ez-dz*ex,sx=((b[2]-a[2])*ez-dz*(c[2]-a[2]))/D,sz=(dx*(c[2]-a[2])-(b[2]-a[2])*ex)/D
  for(const [wetness,L] of [[0,-.068],[.5,0],[1,.068]]){
   r.setStage(wetness)
   for(const weights of [[.2,.3,.5],[.96,.02,.02],[.02,.96,.02],[.02,.02,.96]]){
    const x=ids.reduce((v,q,i)=>v+xy(q)[0]*weights[i],0),z=ids.reduce((v,q,i)=>v+xy(q)[1]*weights[i],0),depth=Math.max(0,ids.reduce((v,q,i)=>v+(r.surface[q]+L-bed[q])*weights[i],0)),s=r.sample(x,z)
    assert.ok(s);assert.ok(Math.abs(s.depth-depth)<1e-6);if(depth>1e-8){assert.ok(sx*s.dx+sz*s.dz<1e-6);assert.ok(Math.hypot(sx,sz)<=.25001);assert.ok(depth<=.830001)}count++
   }
  }
 }
 for(let j=0;j<r.n-1;j++)for(let i=0;i<r.n-1;i++){const q=j*r.n+i;for(const ids of [[q,q+1,q+r.n],[q+r.n+1,q+r.n,q+1]]){
  const wet=ids.every(p=>Number.isFinite(r.surface[p]))&&ids.some(p=>r.surface[p]+.068>bed[p]),has=keys.has(ids.slice().sort((a,b)=>a-b).join(','))
  if(wet)assert.ok(has,'missing wet native triangle')
 }}
 assert.ok(count>10000)
 verifyEvents(r,bed,expected)
 r.setStage(.5)
}
test('native final mesh, depth/current, all critical events, confluence and two disjoint rivers share authority',()=>{
 const p={...policy(1,2000),maxWetAreaM2:2000,maxWaterCapacityM3:1000}
 const accepted=world(doc(2027,1,[stroke()],policy())).field
 verifyNative(accepted,1)
 const before=world(doc(2027,1,[])).field.heights,r=accepted.ecology.river,c=r.courses[0]
 for(let q=0;q<before.length;q++)if(accepted.heights[q]<before[q]-1e-6){const x=q%r.n*r.step-r.edge,z=Math.floor(q/r.n)*r.step-r.edge;assert.ok(Math.min(distanceToStroke(x,z,c.stroke),distanceToStroke(x,z,c.extension))<=c.radius+policy().apronM-.75+1e-8);assert.equal(accepted.ecology.protectedAt(x,z,r.step*1.45),false)}
 const joined=world(doc(42,0,[stroke(),stroke([[20,20],[14,1],[12,-5]])],p)).field
 assert.equal(joined.ecology.river.certificate.events,299);verifyNative(joined,1)
 const separate=world(doc(42,0,[stroke(),stroke([[-27,22],[-14,16],[24,18]])],p)).field
 assert.equal(separate.ecology.river.certificate.events,422);verifyNative(separate,2)
})
test('authored JSON and actual ecological checkpoint re-open the same bed and section',()=>{
 const d=doc(2027,1,[stroke()],policy()),f=world(d).field,r=f.ecology.river,snapshot=f.ecology.checkpoint()
 const reload=makeWorld(validate(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(snapshot))).field
 assert.equal(reload.ecology.checkpoint().identity,snapshot.identity);assert.equal(digest(reload),digest(f));assert.deepEqual(reload.ecology.river.certificate,r.certificate)
 assert.throws(()=>makeWorld(validate({...d,ecology:{...d.ecology,hydraulics:policy(1,900)}}),snapshot))
})
