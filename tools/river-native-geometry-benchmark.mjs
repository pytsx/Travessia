import * as T from '@travessia/engine/three'
import {waterSurface,atmosphereDome,dispose} from '@travessia/engine/graphics'
import {riverContinuationWater as originalContinuation} from '../engine/src/river-continuation.js'
import {campaignWaterGeometry,continuationFor} from '../games/divina-comedia/src/paisagem.js'
import {campaignWaterBedOptics} from '../games/divina-comedia/src/water-presentation.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {planCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {completedCampaignFixture} from '../games/divina-comedia/tests/campaign-link-fixtures.mjs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const g=new Game(completedCampaignFixture(1)),plan=planCampaignLink(g),game=plan.next,f=game.field,i=game.i
function baseline(){
 const geo=new T.PlaneGeometry(1,1,396,48),p=geo.attributes.position,depth=[]
 for(let j=0;j<p.count;j++){const x=p.getX(j)*138,z=f.river(x)-p.getY(j)*(f.radius(x)+1.9)*2;p.setXYZ(j,x,f.surface(x),z);depth.push(Math.max(0,f.surface(x)-f.bed(x,z)))}
 geo.setAttribute('depth',new T.Float32BufferAttribute(depth,1))
 const continuation=continuationFor(game),extended=originalContinuation(geo,f,continuation,{columns:396,rows:48});geo.dispose();return extended
}
function signature(geometry){
 const h=createHash('sha256')
 for(const a of [...Object.values(geometry.attributes),geometry.index])h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))
 h.update(JSON.stringify([geometry.boundingBox?.min.toArray(),geometry.boundingBox?.max.toArray(),geometry.boundingSphere?.center.toArray(),geometry.boundingSphere?.radius]))
 return h.digest('hex')
}
const camera=new T.PerspectiveCamera(75,1,.1,200);camera.position.set(1,4,12);camera.lookAt(0,0,-10);camera.updateMatrixWorld()
function run(which){
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),starDir:[0,1,0]}).uniforms,ripples=new T.Texture()
 const t=performance.now(),{geometry,grid}=which==='A'?baseline():campaignWaterGeometry(game),mid=performance.now()
 const surface=waterSurface(scene,{geometry,grid,sky,ripples,plane:new T.Plane(new T.Vector3(.012,1,0).normalize(),0),current:f.current,frozen:f.frozen,roughness:f.frozen?.18:.31,field:f.swell,bedOptics:campaignWaterBedOptics(i),deep:0x45132a,shallow:0xc96a48})
 const end=performance.now(),hash=signature(geometry)
 surface.cull(camera);const post=signature(geometry),draw=geometry.drawRange.count,mesh=scene.children.length
 surface.dispose();dispose(scene);ripples.dispose()
 return {geometry:mid-t,surface:end-mid,total:end-t,hash,post,draw,mesh}
}
const results=[]
const pairs=Number(process.env.WATER_PAIRS??24),reverse=process.env.WATER_REVERSE==='1'
for(let i=0;i<pairs;i++){const order=(i%2===1)!==reverse?['B','A']:['A','B'],pair={};for(const which of order)pair[which]=run(which);for(const key of ['hash','post','draw','mesh'])assert.equal(pair.A[key],pair.B[key],key);results.push(pair)}
console.log(JSON.stringify({seed:game.seed,caveat:'CPU geometry construction only, no renderer or hardware FPS; paired previous native-grid+expanded vs direct expanded path.',results},null,2));g.disposeMotion();game.disposeMotion();g.disposeForestVisit();game.disposeForestVisit()
