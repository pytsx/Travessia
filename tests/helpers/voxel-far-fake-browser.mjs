import assert from 'node:assert/strict'
import {createVoxelFarWorkerTask} from '../../engine/src/voxel-far-worker-task.js'
export function fakeEnv(){const jobs=[],workers=[],timers=new Map(),revoked=[],urls=[];let serial=0
 class FakeWorker{constructor(url){this.url=url;this.listeners=new Map();this.task=createVoxelFarWorkerTask();this.terminated=false;workers.push(this)}addEventListener(type,listener){this.listeners.set(type,listener)}removeEventListener(type,listener){if(this.listeners.get(type)===listener)this.listeners.delete(type)}postMessage(message){assert.equal(this.terminated,false);assert.ok(!jobs.some(j=>j.worker===this),'one physical pending');jobs.push({worker:this,message:structuredClone(message)})}terminate(){this.terminated=true}}
 const env={Worker:FakeWorker,Blob:class{constructor(parts,o){assert.ok(parts[0].length>0);assert.equal(o.type,'text/javascript')}},URL:{createObjectURL(){const url='blob:fixture/'+(++serial);urls.push(url);return url},revokeObjectURL(url){revoked.push(url)}},setTimeout(fn,ms){assert.equal(ms,10000);const id=++serial;timers.set(id,fn);return id},clearTimeout(id){timers.delete(id)}}
 function flush(change){const j=jobs.shift();assert.ok(j);const r=j.worker.task(j.message),message=structuredClone(r.message,{transfer:r.transfer});if(change)change(message);j.worker.listeners.get('message')?.({data:message});return j.message}
 function timeout(){const t=[...timers.values()][0];assert.ok(t);t()}
 return {env,jobs,workers,timers,revoked,urls,flush,timeout}
}
