import test from 'node:test'
import assert from 'node:assert/strict'
import {authoredTorchExposure,torchExposureActive} from '../src/torch-weather.js'
test('only the authored ordinary Selva torch can opt in; absent, protected, custom, magic, voxel and bridge are neutral',()=>{
 const halo={parent:{},visible:true},source={x:4.6,z:38,halo},opposite={x:-4.6,z:-38,halo},fires=[opposite,source]
 const game={i:0,data:{free:false},materialRegion:{}}
 assert.equal(authoredTorchExposure(game,fires),source)
 assert.equal(authoredTorchExposure(game,[opposite]),null)
 assert.equal(authoredTorchExposure({...game,i:1},fires),null)
 assert.equal(authoredTorchExposure({...game,data:{free:true}},fires),null)
 assert.equal(authoredTorchExposure({...game,materialRegion:null},fires),null)
 assert.equal(authoredTorchExposure({...game,voxelMode:true},fires),null)
 assert.equal(torchExposureActive(source,fires,game,0),true);fires.reverse();assert.equal(torchExposureActive(source,fires,game,0),true)
 assert.equal(torchExposureActive(source,[opposite],game,0),false)
 assert.equal(torchExposureActive(source,fires,{...game,connection:{active:true}},0),false)
 assert.equal(torchExposureActive(source,fires,game,.01),false)
 assert.equal(torchExposureActive(source,fires,{...game,materialRegion:null},0),false)
 source.halo.visible=false;assert.equal(torchExposureActive(source,fires,game,0),false)
 source.halo.visible=true;source.halo.parent=null;assert.equal(torchExposureActive(source,fires,game,0),false)
})
