import test from 'node:test';
import assert from 'node:assert/strict';
import {farm} from '../src/farming.js';
import {generate} from '../src/world.js';
import {riverWetAt,riverSurfaceAt} from '../src/land.js';
import {createVesselPilot} from '../src/conserved-basin-vessel.js';
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js';
async function open(version, save=generate(4172,{climatologyKey:'regional-v1'}),record=null){
 let n;const g=await farm(save,{afterTerrainEdit:tx=>n.edited(tx),soilHydrationAt:(b,tick,mode)=>n?.hydrationAt(b,tick,mode)??0});
 await g.settle();n=version===4?createWaterNetworkPilot(g,record):createVesselPilot(g,record,{cultivation:version===3});n.tick();return {g,n,w:g.world};
}
async function step(c,dx=0,dz=0){c.g.update();if(c.w.backlog)await c.g.settle();if(!c.w.step(dx,dz)){await c.g.settle();assert(c.w.step(dx,dz))} c.n.tick();}
async function walk(c,x,z){for(let i=0;i<1800;i++){const dx=x-c.w.player.x,dz=z-c.w.player.z,d=Math.hypot(dx,dz);if(d<.025)break;await step(c,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d));}assert(Math.hypot(c.w.player.x-x,c.w.player.z-z)<.08);for(let i=0;i<30;i++)await step(c)}
function source(c){const {w,g}=c,z=w.player.z,ctr=w.land.river(z),options=[];for(let x=ctr-3.4;x<ctr+3.4;x+=.1){const p=w.surface(x,z);if(!p||!riverWetAt(w.land,x,z,p.y,g.weather().state))continue;try{g.target(x,z);options.push({x,z,d:riverSurfaceAt(w.land,x,z,g.weather().state)-p.y})}catch{}}return options.sort((a,b)=>b.d-a.d)[0]}
for(const v of [2,3,4])test('native fixed hydraulic evaporation v'+v+' is independent of active service delay, and parked clock is frozen',async()=>{
 const c=await open(v);let saved,water;
 try{for(let i=0;i<60;i++)await step(c);for(const i of [0,1,2])c.g.gather('0:0:'+i);c.g.craft('hoe');c.w.edit({center:c.w.top(3,4.5).center,mode:'dig',revision:c.w.pages.revision,workBudget:1e6});c.n.tick();await walk(c,5.7,3.2);const s=source(c);assert(s);assert.equal(c.w.atomic(()=>c.n.transfer('collect',s.x,s.z)).amountM3,.001);await walk(c,3.75,3.46);while(c.w.data.tick<10440)assert(c.w.step(0,0));c.n.tick();const before=structuredClone(c.n.snapshot());assert.throws(()=>c.w.atomic(()=>c.n.transfer('deposit',3.4912500381469727,4.508749961853027),()=>{throw Error('storage unavailable')}),/storage unavailable/);assert.deepEqual(c.n.snapshot(),before);assert.equal(c.w.atomic(()=>c.n.transfer('deposit',3.4912500381469727,4.508749961853027)).amountM3,.001);saved=structuredClone(c.w.snapshot());water=structuredClone(c.n.snapshot());}finally{c.w.dispose()}
 const rows=[];
 for(const delay of [0,6,60]){const k=await open(v,structuredClone(saved),structuredClone(water));try{assert(k.w.step(0,0));k.n.tick();for(let i=0;i<180;i++){assert(k.w.step(0,0));if(i>=delay)k.n.tick()}const snap=k.n.snapshot(), cp=v===4?snap.basins[0][2]:snap.water;rows.push({delay,volumes:cp.volumes,world:k.w.data.tick,hydraulic:cp.tick,free:cp.volumes.reduce((a,b)=>a+b,0),evap:cp.surfaceEvaporatedM3??0,source:cp.poured,others:[cp.soil,cp.cargoM3],worldJSON:JSON.stringify(k.w.snapshot())});}finally{k.w.dispose()}}
 assert(rows.every(r=>r.world===rows[0].world&&r.hydraulic===rows[0].hydraulic&&r.worldJSON===rows[0].worldJSON&&Math.abs(r.free+r.evap-.001)<1e-12&&Math.abs(r.evap-rows[0].evap)<1e-13));
 const parked=await open(v,structuredClone(saved),structuredClone(water));
 try{await walk(parked,18.6,3.2);assert(parked.n.paused);const frozen=structuredClone(parked.n.snapshot());const read=s=>v===4?s.basins[0][2]:s.water;for(let i=0;i<180;i++){assert(parked.w.step(0,0));parked.n.tick()}assert.deepEqual(read(parked.n.snapshot()),read(frozen));const archived=parked.w.snapshot();const reopened=await open(v,archived,parked.n.snapshot());try{assert(reopened.n.paused);assert.deepEqual(read(reopened.n.snapshot()),read(frozen));await walk(reopened,3.75,3.46);assert(!reopened.n.paused);const end=read(reopened.n.snapshot());assert.equal(end.poured,.001);assert(Math.abs(end.volumes.reduce((a,b)=>a+b,0)+(end.surfaceEvaporatedM3??0)-.001)<1e-12)}finally{reopened.w.dispose()}}finally{parked.w.dispose()}
 console.log('Evaporation native',JSON.stringify({version:v,rows:rows.map(({worldJSON,volumes,...r})=>r)}));
})
