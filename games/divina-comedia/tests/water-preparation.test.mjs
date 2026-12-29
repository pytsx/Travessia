import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {waterSurface,atmosphereDome,dispose} from '@travessia/engine/graphics'
import {riverContinuationNativeWater,riverContinuationWater,riverContinuation} from '@travessia/engine/river-continuation'
import {campaignWaterGeometry,continuationFor} from '../src/paisagem.js'
import {relief} from '../src/relevo.js'
import {Game} from '../src/jogo.js'
import {planCampaignLink} from '../src/campaign-bridge-state.js'
import {completedCampaignFixture} from './campaign-link-fixtures.mjs'
import {campaignWaterBedOptics} from '../src/water-presentation.js'
// Exact pre-change #401 attributes (position, normal, UV, depth, index),
// optional box/sphere, ordered by real chapters and two seeds each.
const signatures=[[0,234890,"c061bb17e80787329a1da81f20ab89c8e8cdb4ed6e3f02b1237d317af74442f3","1a3af0ef6e6b21bf985e0efc6c285551eba0d3f1577fc9bc2a55c15028fb3ef3"],[0,84517,"38c88a3067dbe512364537c6116dd498386c1d3832482837c01ac10ebfa94863","ee33f25b433fa5d2b62c18c238b462643ffb50371e45cf6fe74a1bc94eee1fea"],[1,234891,"d8b191059e9a523d61ee1e0bffa13816db225ad6461ee80e25e623b2c35e8000","87afb97e4a5a8893a7aa1b70273c433297566b5e0186ff5a248d29233f9f5bac"],[1,84518,"2e4c1bbd2e857c0163ea135267015caa518f2b5bbcd1c13c68c0decb652aecf0","1479f40d2fb8352cdb569baddb4ccd77a1161a4663bfc37013c666a50f0fb504"],[2,234892,"ea080232534dbe4b5900b3f605bed261da4da2a7ba2ca8c45cfb4ad967774300","db067e0b0801b6959abbda6750a8c0877d787a26e9f769d2c65f5dce781723ee"],[2,84519,"f719c79c141f9bdaddfcbac0b61ab4942864d7e9565d79df43919e40f3e79869","650f24f721a95820f5d213d08bd570cf7042b4918598df670ea601a23ee52b6b"],[3,234893,"d126485fad2cdf92c503c885cf352444c2885214a40b092232835741975451e3","a334c057467178ba9e30b6629bb59d8c19ef1920093c21f2a74d9fe6cfd059e1"],[3,84520,"9003ccf502d3ca682c59b4fa76c9341fadd7f74d59704343b5a90915e8ebef87","d14b6e2451cf584eb91018c75e20e28e05765dc5d29be92b55b6e3be7f5ca05c"],[4,234894,"623c20b833065dec6757e605e40e782538134ebcfcd85ab8b4a2a8d42c1a8690","c43f6a24a118cb2b268795a006d674e61299e92c1c143da544a049f91ee1f13c"],[4,84521,"a86388c860816910b6d55b7789cc7e1c0a162b836a56407b5f8b26c63cb179b4","06ff6a68d7139e9cf5eb7dfa4e2ca64aa56479e1ce23843c60002d51fc5a2214"],[5,234895,"d97a9fc8b60a235667e7f52373e53f75f0c6bba7fbfc68c09bc8dcbad5e859f4","b90056b48503ad16bbf54395812eb52713fe0e23f770199d4925a19216fc161c"],[5,84522,"6f94f151e9734e0a01637906874aecc191d376083c605f4c1ff40630690856d0","bb957f51f28221345046b9cd6a159b6d314d9b73ab23be2f39a17ae9fa2e8349"],[6,234896,"ba612d54194effd89b46f558c9b1909da6af813953661abe1bec07da66ebdffb","ea2688243b1e685ce029e975e1d7317e1c8d06bfc59aba45f9a0540ae609e942"],[6,84523,"c7400041edd491477e408ac6165495d190bdfcaebd051c4501d13d4afbe81944","18a90a9a87ea916bb991b78ca0383618aa94fe8ea94f55556c1486732f5725b6"],[7,234897,"eb929eba8ae74884b0cc042d9b969b98077287d52e7348b49ebb5364d74bd8c1","74504426d7904d0c8ef3f8ba9dd2e7057c8a285e6fab980ecc9ea457d2434226"],[7,84524,"380003d7429ab3d4eae2761eb50d3eee53d3c1adfad216bb7f7c6c5120ff586d","49b2d910daaf19984fcbd881a8eaf664c755930ca41f68b4508814c06cffac2c"]]
const signature=g=>{const h=createHash('sha256');for(const a of [...Object.values(g.attributes),g.index])h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));h.update(JSON.stringify([g.boundingBox?.min.toArray(),g.boundingBox?.max.toArray(),g.boundingSphere?.center.toArray(),g.boundingSphere?.radius]));return h.digest('hex')}
test('all eight normal authored rivers and explicit legacy opt-out retain exact original geometry at two seeds',()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'location')
 try{
  for(const [i,seed,legacy,continued] of signatures){
   const f=relief(i,seed),game={field:f,i}
   for(const [search,expected,columns] of [['?riverContinuation=0',legacy,396],['',continued,456]]){
    Object.defineProperty(globalThis,'location',{value:{search},configurable:true})
    const {geometry,grid}=campaignWaterGeometry(game)
    assert.equal(signature(geometry),expected,'chapter '+i+' seed '+seed+' '+search)
    assert.equal(grid.columns,columns);assert.equal(grid.rows,48);assert.equal(geometry.index.count,columns*48*6)
    geometry.dispose()
   }
  }
 }finally{if(saved)Object.defineProperty(globalThis,'location',saved);else delete globalThis.location}
})
test('immutable native field samples x invariants once per column; public existing geometry path still supports callbacks',()=>{
 const f=relief(0,234890),counts={river:0,radius:0,surface:0},wrapped={...f}
 for(const key of Object.keys(counts))wrapped[key]=x=>{counts[key]++;return f[key](x)}
 const p=continuationFor({field:wrapped,i:0}),a=riverContinuationNativeWater(wrapped,p,{columns:396,rows:48,span:138})
 assert.deepEqual(counts,{river:457,radius:457,surface:457})
 assert.equal(signature(a.geometry),signatures[0][3]);a.geometry.dispose()
 const base=new T.PlaneGeometry(1,1,10,3),pos=base.attributes.position,depth=new Float32Array(pos.count)
 for(let j=0;j<pos.count;j++){const x=pos.getX(j)*138,z=f.river(x)-pos.getY(j)*(f.radius(x)+1.9)*2;pos.setXYZ(j,x,f.surface(x),z);depth[j]=Math.max(0,f.surface(x)-f.bed(x,z))}
 base.setAttribute('depth',new T.BufferAttribute(depth,1))
 const profile=riverContinuation(f,{version:1,length:60,columns:24,waterColumns:30,bend:[-22,22]})
 const old=riverContinuationWater(base,f,profile,{columns:10,rows:3}),direct=riverContinuationNativeWater(f,profile,{columns:10,rows:3,span:138})
 assert.equal(signature(old.geometry),signature(direct.geometry));base.dispose();old.geometry.dispose();direct.geometry.dispose()
 assert.throws(()=>riverContinuationNativeWater(f,profile,{columns:1,rows:50000,span:138}),/grid/)
})
test('actual staged Vendaval destination keeps old complete geometry, bounding volumes, scene count and culling',()=>{
 const source=new Game(completedCampaignFixture(1)),next=planCampaignLink(source).next,f=next.field
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),starDir:[0,1,0]}).uniforms,ripples=new T.Texture()
 const {geometry,grid}=campaignWaterGeometry(next),surface=waterSurface(scene,{geometry,grid,sky,ripples,plane:new T.Plane(new T.Vector3(.012,1,0).normalize(),0),current:f.current,frozen:f.frozen,roughness:.31,field:f.swell,bedOptics:campaignWaterBedOptics(2),deep:0x45132a,shallow:0xc96a48})
 const camera=new T.PerspectiveCamera(75,1,.1,200);camera.position.set(1,4,12);camera.lookAt(0,0,-10);camera.updateMatrixWorld()
 try{
  assert.equal(signature(geometry),'c95f5fd7b185b024028d828a0c28a1b855a269cf974abfec363fe82960cf14fc')
  assert.equal(scene.children.length,2);surface.cull(camera);assert.equal(geometry.drawRange.count,3456)
  assert.equal(signature(geometry),'87bbd33c2c6e66bd1e8a0755fb5a1859448214a97a46ed4d4ad700be5a0b0c00')
 }finally{surface.dispose();dispose(scene);ripples.dispose();source.disposeMotion();next.disposeMotion();source.disposeForestVisit();next.disposeForestVisit()}
})
