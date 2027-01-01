import test from 'node:test'
import assert from 'node:assert/strict'
import {createSurfaceWaterBed,createSurfaceBasin,validateSurfaceBasinLedger,triangleVolumeAt,triangleLevelAt} from '@travessia/engine/surface-basin'
const flowMode='hydrostatic-spill-v1',near=(a,b,e=1e-8)=>assert(Math.abs(a-b)<=e,JSON.stringify({a,b,e}))
const sum=a=>a.reduce((s,v)=>s+v,0)
function grid(nx,nz,step,height,revision=0){
 const tris=[]
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const p=(a,b)=>[a*step,height(a*step,b*step),b*step],a=p(i,j),c=p(i,j+1),d=p(i+1,j+1),e=p(i+1,j);tris.push([a,c,e],[e,c,d])
 }
 return createSurfaceWaterBed({bounds:[0,nx*step,0,nz*step],revision,meshes:[{vertices:Float64Array.from(tris.flat(2)),indices:Uint32Array.from({length:tris.length*3},(_,i)=>i)}]})
}
const bowl=(revision=0,base=0,rim=1.2)=>grid(8,8,.5,(x,z)=>base+Math.max(0,Math.max(Math.abs(x-2),Math.abs(z-2))-1)*rim,revision)
const center=c=>c.points.reduce((s,p)=>p.map((v,j)=>s[j]+v/3),[0,0,0])
function put(b,id,x,z,volumeM3){return b.pour({id,revision:b.stats.revision,atTick:b.tick,x,z,volumeM3})}
function meshWitness(b,terrain){
 const pos=new Float32Array(terrain.cells.length*18),ds=new Float32Array(terrain.cells.length*6),r=b.surfaceInto(pos,ds);let mass=0,maxQuery=0
 for(let i=0;i<r.count;i+=3){
  const a=Array.from(pos.slice(i*3,i*3+3)),c=Array.from(pos.slice((i+1)*3,(i+1)*3+3)),d=Array.from(pos.slice((i+2)*3,(i+2)*3+3))
  const area=Math.abs((c[0]-a[0])*(d[2]-a[2])-(c[2]-a[2])*(d[0]-a[0]))/2,h=(ds[i]+ds[i+1]+ds[i+2])/3;mass+=area*h
  if(area>1e-10){const s=b.sample((a[0]+c[0]+d[0])/3,(a[2]+c[2]+d[2])/3);maxQuery=Math.max(maxQuery,Math.abs(s.surface-(a[1]+c[1]+d[1])/3),Math.abs(s.depth-h))}
 }
 near(mass,b.stats.volumeM3,1e-6);assert(maxQuery<1e-6)
 return {mass,maxQuery}
}
test('explicit hydrostatic basin levels immediately, one native sample/mesh, dry rims and exact idle/reopen; legacy remains diffusive',()=>{
 const terrain=bowl(),legacy=createSurfaceBasin({bed:terrain}),b=createSurfaceBasin({bed:terrain,flowMode})
 assert.equal(put(legacy,'p',2.1,2.1,.05).status,'committed')
 const receipt=put(b,'p',2.1,2.1,.05);assert.equal(receipt.status,'committed');assert(receipt.hydrostatic.merges>0)
 const cp=b.checkpoint(),old=legacy.checkpoint();assert.equal(cp.version,5);assert.equal(cp.flowMode,flowMode);assert.equal(old.version,1);assert.equal(old.flowMode,undefined)
 assert.equal(old.volumes.filter(v=>v>0).length,1);assert(cp.volumes.filter(v=>v>0).length>1);near(sum(cp.volumes),.05,1e-9)
 const path=Array.from({length:81},(_,i)=>b.sample(.05+i*3.9/80,2)),wet=path.filter(v=>v.depth>1e-9).map(v=>v.surface)
 assert(path[0].depth===0&&path.at(-1).depth===0&&wet.length>1);assert(Math.max(...wet)-Math.min(...wet)<1e-8)
 meshWitness(b,terrain)
 assert(validateSurfaceBasinLedger(cp,{flowMode}))
 assert.throws(()=>validateSurfaceBasinLedger(cp),/checkpoint/)
 assert.throws(()=>createSurfaceBasin({bed:terrain,checkpoint:cp}),/checkpoint/)
 assert.throws(()=>createSurfaceBasin({bed:terrain,flowMode,checkpoint:old}),/checkpoint/)
 assert.throws(()=>createSurfaceBasin({bed:terrain,flowMode,cargoCapacityM3:.001}),/flow mode/)
 assert.throws(()=>createSurfaceBasin({bed:terrain,flowMode,soilEnabled:true,cargoCapacityM3:.001}),/flow mode/)
 assert.deepEqual(createSurfaceBasin({bed:terrain,flowMode,checkpoint:cp}).checkpoint(),cp)
 const disturbed=structuredClone(cp);disturbed.volumes=old.volumes
 assert.throws(()=>createSurfaceBasin({bed:terrain,flowMode,checkpoint:disturbed}),/equilibrium/)
 for(let i=6;i<=300;i+=6){const r=b.step(i);near(r.movedM3,0);assert.deepEqual(b.checkpoint().volumes,cp.volumes)}
 assert.deepEqual(b.checkpoint().receipts,cp.receipts)
 assert.equal(put(b,'p',2.1,2.1,.05).status,'duplicate')
})
test('native soleira controls overflow and no step invents extra head or water behind the higher ridge',()=>{
 const H=(x,z)=>x===0||x===6||z===0||z===2?.9:x===2?.4:x===4?.75:x<2?0:x<4?-.2:-.35
 const terrain=grid(12,4,.5,H),left=c=>center(c)[0]<2,mid=c=>{const x=center(c)[0];return x>2&&x<4}
 // Fill the left depression with individually measured native pours,
 // progressively releveling after each one, below the actual sill.
 const leftCap=sum(terrain.cells.filter(left).map(c=>triangleVolumeAt(c,.4))),b=createSurfaceBasin({bed:terrain,flowMode,maxDepth:2})
 let total=0,idx=0
 const target=leftCap-.05
 while(total<target-1e-10){const v=Math.min(.04,target-total);const r=put(b,'left-'+(++idx),1,1,v);assert.equal(r.status,'committed');total+=v}
 assert(b.sample(1,1).surface<.4);assert.equal(b.sample(3,1).depth,0);assert.equal(b.sample(5,1).depth,0)
 const added=.15,over=put(b,'overflow',1,1,added);assert.equal(over.status,'committed')
 assert(over.hydrostatic.spills>0);for(const w of over.hydrostatic.witness){assert(w.crest<.75);assert(Math.max(...w.heads)<=w.donorHead+1e-8)}
 const cp=b.checkpoint(),per={left:0,mid:0,right:0};for(let i=0;i<terrain.cells.length;i++){const c=terrain.cells[i];per[left(c)?'left':mid(c)?'mid':'right']+=cp.volumes[i]}
 near(per.left,leftCap);near(per.mid,.1);near(per.right,0)
 near(b.sample(1,1).surface,.4);assert(b.sample(3,1).surface<.4&&b.sample(3,1).depth>0);assert.equal(b.sample(5,1).depth,0)
 near(sum(cp.volumes),total+added,1e-9);meshWitness(b,terrain)
 assert.deepEqual(createSurfaceBasin({bed:terrain,flowMode,maxDepth:2,checkpoint:cp}).checkpoint(),cp)
})
test('open boundary refuses an invisible dam, source receipt stays unused, rebase commit/rollback and stale checks stay atomic',()=>{
 const terrain=bowl(),b=createSurfaceBasin({bed:terrain,flowMode})
 const open=grid(4,4,.5,()=>0),bad=createSurfaceBasin({bed:open,flowMode})
 const before=bad.checkpoint();assert.deepEqual(put(bad,'x',.25,.25,.02),{status:'hydrostatic-review',reason:'open-boundary-needs-outlet',admittedM3:0});assert.deepEqual(bad.checkpoint(),before)
 assert.deepEqual(put(bad,'x',.25,.25,.02),{status:'hydrostatic-review',reason:'open-boundary-needs-outlet',admittedM3:0})
 assert.equal(put(b,'p',2.1,2.1,.05).status,'committed')
 const cp=b.checkpoint(),next=bowl(1,.03)
 const stage=b.stageRebase(next,{revision:0});assert.deepEqual(b.checkpoint(),cp);stage.commit();near(b.stats.volumeM3,.05,1e-9);meshWitness(b,next)
 assert(stage.rollback());assert.deepEqual(b.checkpoint(),cp)
 const impossible=grid(8,8,.5,()=>0,1);assert.throws(()=>b.stageRebase(impossible,{revision:0}),/hydrostatic terrain review/);assert.deepEqual(b.checkpoint(),cp)
 const stale=b.stageRebase(next,{revision:0});b.step(6);assert.throws(()=>stale.commit(),/stale/)
})
test('certified vertical barrier inside a real rim remains dry until crest, and overtopping has one level',()=>{
 const tris=[],step=.5
 // Two native surfaces meet along x=1.5, with a physical vertical
 // face between different heights. A high outer rim is actual terrain.
 const h=(x,z,right)=>x===0||x===3||z===0||z===2?.9:right?.2:0
 for(let side=0;side<2;side++)for(let i=0;i<3;i++)for(let j=0;j<4;j++){
  const p=(a,b)=>[(a+3*side)*step,h((a+3*side)*step,b*step,!!side),b*step],a=p(i,j),c=p(i,j+1),d=p(i+1,j+1),e=p(i+1,j);tris.push([a,c,e],[e,c,d])
 }
 const wall=[]
 for(let j=0;j<4;j++){const z=j*step,w=z+step,a=[1.5,h(1.5,z,false),z],b=[1.5,h(1.5,z,true),z],c=[1.5,h(1.5,w,false),w],d=[1.5,h(1.5,w,true),w];wall.push([a,b,c],[b,d,c])}
 const build=items=>createSurfaceWaterBed({bounds:[0,3,0,2],revision:0,meshes:[{vertices:Float64Array.from(items.flat(2)),indices:Uint32Array.from({length:items.length*3},(_,i)=>i)}]})
 assert.throws(()=>build(tris),/uncertified vertical wall/)
 const terrain=build([...tris,...wall]);assert(terrain.wallSegments>0)
 const b=createSurfaceBasin({bed:terrain,flowMode,maxDepth:2}),cap=sum(terrain.cells.filter(c=>center(c)[0]<1.5).map(c=>triangleVolumeAt(c,.2)))
 let total=0,i=0
 while(total<cap-.02-1e-10){const v=Math.min(.03,cap-.02-total);assert.equal(put(b,'q'+(++i),.75,1,v).status,'committed');total+=v}
 assert(b.sample(.75,1).surface<.2);assert.equal(b.sample(2.25,1).depth,0)
 assert.equal(put(b,'over',.75,1,.08).status,'committed')
 const a=b.sample(.75,1),c=b.sample(2.25,1)
 assert(c.depth>0);near(a.surface,c.surface,1e-8);near(sum(b.checkpoint().volumes),total+.08,1e-9);meshWitness(b,terrain)
})
test('irregular native terrain multi-source stress conserves receipts, no high rim leaks, checkpoint exact',()=>{
 let maxMs=0
 for(let k=0;k<64;k++){
  const n=12,seed=k*731+41,terrain=grid(n,n,.5,(x,z)=>.17*Math.sin(x*2.1+seed*.01)*Math.cos(z*2.3-seed*.017)+.08*Math.sin(x*4.1-z*3.4+seed*.03)+Math.max(0,Math.max(Math.abs(x-3),Math.abs(z-3))-1.5)*.9)
  const b=createSurfaceBasin({bed:terrain,flowMode}),picks=[[2.1+k%4*.5,2.1+Math.floor(k/4)%4*.5],[3.7-k%3*.45,3.6-Math.floor(k/5)%3*.45]]
  for(let j=0;j<picks.length;j++){const [x,z]=picks[j],t=performance.now(),r=put(b,'q'+j,x,z,.01+j*.015);maxMs=Math.max(maxMs,performance.now()-t);assert.equal(r.status,'committed',JSON.stringify({k,j,r}));for(const w of r.hydrostatic.witness)assert(Math.max(...w.heads)<=w.donorHead+1e-8)}
  const cp=b.checkpoint();near(sum(cp.volumes),.035,1e-9);assert.deepEqual(cp.receipts,[['q0',.01],['q1',.025]])
  for(const x of [.01,5.99])for(const z of [.01,1,3,5.99])assert.equal(b.sample(x,z).depth,0)
  assert.deepEqual(createSurfaceBasin({bed:terrain,flowMode,checkpoint:cp}).checkpoint(),cp)
  b.step(6);assert.deepEqual(b.checkpoint().volumes,cp.volumes)
  meshWitness(b,terrain)
 }
 console.log(JSON.stringify({hydrostaticMultiSourceCases:64,maxPourMs:maxMs}))
})
test('v5 ledger admission requires own dense volume and receipt vectors before a bed is resident',()=>{
 const terrain=bowl(),b=createSurfaceBasin({bed:terrain,flowMode})
 assert.equal(put(b,'source-a',2.1,2.1,.05).status,'committed')
 assert.equal(put(b,'source-b',1.8,2.1,.015).status,'committed')
 const save=b.checkpoint(),dry=save.volumes.findIndex(v=>v===0),wet=save.volumes.findIndex(v=>v>0)
 assert(dry>=0&&wet>=0);assert(validateSurfaceBasinLedger(save,{flowMode}))
 const changes=[
  s=>delete s.volumes[dry],s=>delete s.volumes[wet],s=>s.volumes[dry]=NaN,
  s=>s.volumes[dry]=undefined,s=>s.volumes[dry]=Infinity,
  s=>{const proto=Object.create(Array.prototype);proto[dry]=0;delete s.volumes[dry];Object.setPrototypeOf(s.volumes,proto)},
  s=>delete s.receipts[0],s=>delete s.receipts[0][0],s=>delete s.receipts[0][1],
  s=>{const proto=Object.create(Array.prototype);proto[0]=s.receipts[0];delete s.receipts[0];Object.setPrototypeOf(s.receipts,proto)},
  s=>delete s.revision,s=>s.revision=NaN,s=>delete s.tick,s=>s.tick=NaN
 ]
 for(const [i,change] of changes.entries()){
  const malformed=structuredClone(save);change(malformed)
  assert.throws(()=>validateSurfaceBasinLedger(malformed,{flowMode}),/checkpoint/, 'ledger mutation '+i)
  assert.throws(()=>createSurfaceBasin({bed:terrain,flowMode,checkpoint:malformed}),/checkpoint/, 'restore mutation '+i)
 }
 assert.deepEqual(createSurfaceBasin({bed:terrain,flowMode,checkpoint:save}).checkpoint(),save)
 // Geometry identity is deliberately verified only with the native bed,
 // not by the ledger-only API used to validate a parked record.
 const wrong={...save,revision:save.revision+1}
 assert(validateSurfaceBasinLedger(wrong,{flowMode}));assert.throws(()=>createSurfaceBasin({bed:terrain,flowMode,checkpoint:wrong}),/checkpoint geometry/)
})
