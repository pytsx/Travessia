// Paired CPU preparation measurement: actual world generator, alternate order,
// same seeds. Native browser/driver measurements are separate evidence.
import {generateWorldSteps} from '@travessia/engine'
import {gameSpec} from '../games/divina-comedia/game.js'
import {performance} from 'node:perf_hooks'
const out={before:[],after:[]},n=Number(process.env.RELIEF_RUNS??30)
function sample(seed,enabled){const spec={...gameSpec.world,seed,valley:{...gameSpec.world.valley,...(!enabled?{rockRelief:0,earthRelief:0}:{})}},gen=generateWorldSteps(spec),slices=[];const start=performance.now();let done=false,r;while(!done){const t=performance.now();r=gen.next();slices.push(performance.now()-t);done=r.done}return{seed,totalMs:performance.now()-start,slices:slices.length,maxSliceMs:Math.max(...slices),vertices:r.value.heights.length,retainedMaskBytes:r.value.materialBlendAtVertex?r.value.heights.byteLength:0}}
for(let i=0;i<3;i++){sample(234890+i,false);sample(234890+i,true)}
for(let i=0;i<n;i++){const seed=(234890+Math.imul(i,0x9e3779b1))>>>0;for(const enable of i%2?[true,false]:[false,true])out[enable?'after':'before'].push(sample(seed,enable))}
const summarize=a=>{const q=(key,p)=>{const v=a.map(r=>r[key]).sort((x,y)=>x-y);return v[Math.ceil(v.length*p)-1]};return Object.fromEntries(['totalMs','maxSliceMs'].map(key=>[key,{p50:q(key,.5),p95:q(key,.95),p99:q(key,.99)}]))};console.log(JSON.stringify({n,summary:{before:summarize(out.before),after:summarize(out.after)},...out},null,2))
