// Integration proof after composing the separately owned voxel core. This
// optional path is for a private local cross-worktree proof only.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import * as T from 'three'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
import {createVoxelEditAdmission} from '../engine/src/voxel-edit-admission.js'
const modulePath=resolve(process.env.VOXEL_CORE_MODULE||'engine/src/voxel-world.js')
const coreSha=createHash('sha256').update(readFileSync(modulePath)).digest('hex')
const {createVoxelScene}=await import(pathToFileURL(modulePath).href)
await prepareCharacters()
const recipe={version:1,seed:14527,chunks:[2,2,2],cellSize:1,ground:6.5,relief:0,cave:{y:2.5,z:8,radius:1.5},materials:['dry-loam','fractured-scree']}
const field={height:()=>0,resolution:16,step:1}
const c=characterWorld(field,{streamedTerrain:true,terrainOcclusion:true}),r=rigidWorld(field,{streamedTerrain:true,terrainOcclusion:true})
const p=createTerrainPortGroup([c,r]),scene=new T.Scene()
let actors=[{x:0,y:6.6,z:0,r:.36,height:1.8}]
const world=createVoxelScene({recipe,scene,physics:p,admitEdit:createVoxelEditAdmission({actors:()=>actors,rigidWorld:r})})
try{
 const edit={revision:0,mode:'fill',center:[8,9,8],radius:2,material:1},rayA={x:-4,y:7.8,z:0},rayB={x:4,y:7.8,z:0}
 assert.equal(c.clearSegment(rayA,rayB),true);assert.equal(r.clearSegment(rayA,rayB),true)
 assert.equal(world.edit(edit).status,'denied');assert.equal(world.revision,0)
 actors=[{x:-6,y:6.6,z:4,r:.36,height:1.8}]
 r.add({id:1,shape:'ball',x:0,y:6.7,z:0,r:.3,height:.6,dynamic:true})
 assert.equal(world.edit(edit).status,'denied');assert.equal(world.revision,0)
 assert.equal(r.removeDynamic(1),true)
 const receipt=world.edit(edit);assert.equal(receipt.status,'committed')
 assert.equal(c.clearSegment(rayA,rayB),false);assert.equal(r.clearSegment(rayA,rayB),false)
 c.sync([])
 const body={x:-4,y:6.6,z:0,r:.36,vx:0,vy:0,vz:0,grounded:false}
 for(let i=0;i<140;i++)c.step(body,1/60,{dx:.05,dz:0})
 assert.ok(body.x<-1,JSON.stringify(body))
 const blocked=body.x,open=world.edit({...edit,revision:1,mode:'dig'})
 assert.equal(open.status,'committed')
 assert.equal(c.clearSegment(rayA,rayB),true);assert.equal(r.clearSegment(rayA,rayB),true)
 for(let i=0;i<140;i++)c.step(body,1/60,{dx:.05,dz:0})
 assert.ok(body.x>2.5&&body.grounded,JSON.stringify(body))
 console.log(JSON.stringify({coreSha,actorDenied:true,rigidDenied:true,receipt,open,blocked,passed:body.x,grounded:body.grounded,native:[c.terrainCount,r.terrainCount],render:world.stats.render}))
}finally{world.dispose();p.dispose();c.dispose();r.dispose()}
