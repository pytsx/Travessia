import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import R from '@dimforge/rapier3d-compat'
import {generateWorld,finishSteps,terrainGrid,terrainMaterialReliefSteps} from '@travessia/engine'
import {terrainSurfaceSteps} from '@travessia/engine/graphics'
import {terrainSectorSteps} from '../engine/src/terrain-sector.js'
import {characterController,prepareCharacters,rapierTerrain} from '@travessia/engine/character-controller'
import {gameSpec} from '../games/divina-comedia/game.js'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {campaignChapterField} from '../games/divina-comedia/src/campaign-bridge-layout.js'
import {bakeSelvaVoxelProof} from '../games/divina-comedia/src/selva-voxel-source.js'
const spec=gameSpec.world,legacy={...spec,valley:{...spec.valley,rockRelief:0,earthRelief:0}}
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex')
const base=(seed=234890)=>generateWorld({...legacy,seed}),candidate=(seed=234890)=>generateWorld({...spec,seed})
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
function oracle(a,b){
 const {resolution:n,step:s}=a,st=n+1,e=n*s/2,rock=[],soil=[];let changed=0,threshold=0
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
  const k=j*st+i,x=i*s-e,z=j*s-e,d=b.heights[k]-a.heights[k],m=b.materialBlendAtVertex(k)
  assert(d<=.140001&&d>=-.055001)
  if(a.bank(x,z)<=3.75||Math.abs(x-a.path(z))<=4||Math.abs(x)<=4||Math.max(Math.abs(x),Math.abs(z-42))<=14.5||Math.max(Math.abs(x),Math.abs(z+43))<=8||Math.abs(x)>=53||Math.abs(z)>=53)assert.equal(d,0,`${x},${z}`)
  if(d){changed++;assert(m>=0&&m<=1);if(m>=.95)rock.push(d);if(m<.2)soil.push(d)}
  if(j<n&&i<n){const slopes=f=>[Math.hypot(f.heights[k+1]-f.heights[k],f.heights[k+st]-f.heights[k])/s,Math.hypot(f.heights[k+st+1]-f.heights[k+st],f.heights[k+st+1]-f.heights[k+1])/s];let u=slopes(a),v=slopes(b);for(let h=0;h<2;h++)if(u[h]<=1&&v[h]>1)threshold++}
 }
 assert.equal(threshold,0);assert(changed>3500);assert(rock.length>50&&soil.length>1000);assert(rock.every(d=>d>0));assert(soil.every(d=>d<0))
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
 return{changed,stone:rock.length,stoneMean:mean(rock),earth:soil.length,earthMean:mean(soil),threshold}
}
test('declarative material formation changes geometry, deterministic substrate, no new >45-degree triangle and no protected routes across seeds',()=>{
 const results=[]
 for(const seed of [234890,42,918721,777,234891,234892,234893,234894]){
  const a=base(seed),b=candidate(seed),c=candidate(seed);assert.deepEqual(b.heights,c.heights);assert.equal(b.heights.length,a.heights.length);assert.deepEqual(b.bounds,a.bounds)
  const metrics=oracle(a,b);assert.equal(a.crossing,b.crossing);results.push({seed,...metrics})
  for(let x=-56;x<=56;x+=.75)for(let offset=-1.5;offset<=1.5;offset+=.5){const z=a.river(x)+offset;assert.equal(a.bed(x,z),b.bed(x,z));assert.equal(a.depth(x,z),b.depth(x,z));assert.equal(a.surface(x),b.surface(x))}
  for(let z=-56;z<=56;z+=.5)for(const dx of [-1,0,1])assert.equal(a.height(a.path(z)+dx,z),b.height(b.path(z)+dx,z))
  for(let x=-4.85;x<=4.85;x+=.3)for(let z=a.crossing-8;z<=a.crossing+8;z+=.5)assert.equal(a.height(x,z),b.height(x,z))
  const aa=campaignChapterField(a,0),bb=campaignChapterField(b,0);for(let z=-72;z<=-43;z+=.5)for(let x=-3;x<=3;x+=.5)assert.equal(aa.height(x,z),bb.height(x,z))
 }
 assert.equal(results[0].threshold,0);console.log('Native material relief metrics',results)
 const {rockRelief,earthRelief,reliefPatchSize,...valley}=spec.valley;assert.deepEqual(generateWorld({...spec,valley}).heights,base().heights)
 for(const p of [{rockRelief:-.1},{rockRelief:.26},{earthRelief:NaN},{reliefPatchSize:2},{reliefPatchSize:21},{earthRelief:'0.1'}])assert.throws(()=>generateWorld({...spec,valley:{...spec.valley,...p}}),/Invalid river valley/)
 assert(gameSpec.variants.slice(1).every(v=>v.valley.rockRelief===undefined&&v.valley.earthRelief===undefined))
})
test('generic grid helper classifies original heights, rejects invalid material output before mutation, and preserves protected steep triangles',()=>{
 const f=terrainGrid(4,16,()=>0),copy=f.heights.slice();let error=true
 assert.throws(()=>finishSteps(terrainMaterialReliefSteps(f,{rockRelief:.1,earthRelief:.04,classify:(x,z,v,o)=>{o[0]=x>3?NaN:1;o[1]=1}})),/Invalid terrain material classification/);assert.deepEqual(f.heights,copy)
 finishSteps(terrainMaterialReliefSteps(f,{rockRelief:.1,earthRelief:.04,classify:(x,z,normal,o)=>{assert.equal(normal,1);assert.equal(f.height(x,z),0);o[0]=x>0?1:0;o[1]=1}}));assert(f.height(2,0)>0&&f.height(-2,0)<0)
 const steep=terrainGrid(4,16,x=>1.02*x),raw=steep.heights.slice();finishSteps(terrainMaterialReliefSteps(steep,{rockRelief:.25,earthRelief:.25,classify:(_x,_z,_n,o)=>{o[0]=1;o[1]=1}}));assert.deepEqual(steep.heights,raw)
})
test('existing full-grid and sector meshes use exact same native heights and pre-material mask, no added vertices',()=>{
 const b=candidate(),maskAt=(_x,_z,_ny,s)=>{s[0]=.2;s[1]=.9;s[2]=.8},mesh=finishSteps(terrainSurfaceSteps({field:b,extent:72,maskAt}));try{
  assert.equal(mesh.attributes.position.count,193**2);assert.equal(mesh.index.count,192**2*6)
  for(let k=0;k<b.heights.length;k++){
   assert.equal(mesh.attributes.position.getY(k),b.heights[k]);const material=b.materialBlendAtVertex(k);assert(Math.abs(mesh.attributes.color.getX(k)-(material>=0?material:.2))<1e-6)
  }
  const left=finishSteps(terrainSectorSteps({field:b,x:1,z:1,cells:48,maskAt})),right=finishSteps(terrainSectorSteps({field:b,x:2,z:1,cells:48,maskAt}))
  try{for(let j=0;j<=48;j++){let a=j*49+48,c=j*49;for(const key of ['position','color','uv','normal'])assert.deepEqual(Array.from(left.geometry.attributes[key].array.subarray(a*left.geometry.attributes[key].itemSize,(a+1)*left.geometry.attributes[key].itemSize)),Array.from(right.geometry.attributes[key].array.subarray(c*right.geometry.attributes[key].itemSize,(c+1)*right.geometry.attributes[key].itemSize)),key)}}finally{left.geometry.dispose();right.geometry.dispose()}
 }finally{mesh.dispose()}
})
test('actual Rapier contact on raised and lowered material, preserved campaign traversal and pre-existing collision interpolation bound',async()=>{
 await prepareCharacters();const a=base(),b=candidate(),fields=[a,b],results=[]
 for(const f of fields){const w=new R.World({x:0,y:-9.81,z:0}),samples=[];try{
  w.createCollider(rapierTerrain(f,72,288));w.step()
  for(let x=4;x<=14;x+=.25)for(let z=-7;z<=1;z+=.25){const px=x+.0001,pz=z+.0001,hit=w.castRay(new R.Ray({x:px,y:100,z:pz},{x:0,y:-1,z:0}),200,true);assert(hit);samples.push(Math.abs(100-hit.timeOfImpact-f.height(px,pz)))}
  const exact=w.castRay(new R.Ray({x:9.0001,y:100,z:-3.0001},{x:0,y:-1,z:0}),200,true);assert(exact);const q=p=>samples.sort((a,b)=>a-b)[Math.floor((samples.length-1)*p)];results.push({ray:100-exact.timeOfImpact,actual:f.height(9.0001,-3.0001),p95:q(.95),max:q(1)})
 }finally{w.free()}}
 assert(results[1].ray>results[0].ray+.10);assert(Math.abs(results[1].ray-results[1].actual)<.001);assert(results[1].p95<results[0].p95+.0001&&results[1].max<results[0].max+.0001,JSON.stringify(results))
 const native=fields.map(f=>{const w=new R.World({x:0,y:-9.81,z:0});w.createCollider(rapierTerrain(f,72,288));w.step();return w})
 try{let max=0,n=0;for(let x=-52;x<=52;x+=.7)for(let z=-52;z<=52;z+=.7){const px=x+.00013,pz=z+.00027;const hits=native.map(w=>w.castRay(new R.Ray({x:px,y:100,z:pz},{x:0,y:-1,z:0}),200,true));assert(hits.every(Boolean));const actual=hits[0].timeOfImpact-hits[1].timeOfImpact,visual=b.height(px,pz)-a.height(px,pz);max=Math.max(max,Math.abs(actual-visual));n++}assert(max<.0001,`new visual/native discrepancy ${max}`);console.log('same added displacement on distinct nested render/native grids',n,max)}finally{native.forEach(w=>w.free())}
 const worlds=fields.map(f=>characterController(gameSpec,f,{resolution:288}));try{
  const walk=(w,f,x,z,dx,dz,count)=>{const body={x,z,y:0,support:0,vy:0,r:gameSpec.character.radius,grounded:true};let grounded=0,maxHeightStep=0,prev=f.height(x,z);for(let i=0;i<count;i++){w.step(body,1/60,{dx:dx*4.75/60,dz:dz*4.75/60});grounded+=+body.grounded;const h=f.height(body.x,body.z)+body.y+(body.support||0);maxHeightStep=Math.max(maxHeightStep,Math.abs(prev-h));prev=h}return {x:body.x,z:body.z,grounded,maxHeightStep,advance:(body.x-x)*dx+(body.z-z)*dz}}
  const protectedRoute=worlds.map((w,i)=>walk(w,fields[i],0,43,0,-1,60));assert.deepEqual(protectedRoute[0],protectedRoute[1]);const east=worlds.map((w,i)=>walk(w,fields[i],5,-3,1,0,60));assert(east[1].advance>=east[0].advance-.12&&east[1].grounded>=58,JSON.stringify(east));console.log('native rock contact and protected/east KCC',results,protectedRoute,east)
 }finally{worlds.forEach(w=>w.dispose())}
})
test('all existing voxel source recipes, original prop poses and start identities remain byte exact',()=>{
 const expected=['22e25606b8b98fba11e713bdbdf1846a98488ab15685652629cd580288bd3f34','94f098f4c13005bc224b6a7af6c231a0f5bd7dc96e67fb3c81982f7a34e5641b','d7caa9998eeaa5ea31403cde30e343cfcc5562620eadb0b49790ba48798126e0']
 for(const [i,opts] of [{},{fine:true,natural:true},{fine:true,natural:true,streamed:true}].entries()){const f=bakeSelvaVoxelProof(opts);assert.equal(hash({source:f.source,recipe:f.recipe,objects:f.objects,start:f.start}),expected[i])}
})

test('same chapter scenery/solid identity, anchors and progress routes from actual prior main, props follow authoritative ground',()=>{
 const expected=[[234890,252,'585cbd2637a408d3e65ed03a7dedcaba1f772fa073dfd450c44f4e5a562698b2'],[42,257,'700f3c50602bbf39f2ea4556a2139d578060d87639e14a5f4379dbef4648669b'],[918721,263,'f3cc61286512494959f57c147d5afa7d50e506cd08554a2af7d7717f3ec1edc9']]
 for(const [seed,count,digest] of expected){const g=layout(0,seed),compact=o=>({kind:o.kind,x:o.x,z:o.z,r:o.r,h:o.h,spin:o.spin,stepHeight:o.stepHeight,solid:g.obstacles.includes(o)});assert.equal(g.scenery.length,count);assert.equal(hash({scene:g.scenery.map(compact),items:g.items.map(({x,z,id,kind})=>({x,z,id,kind})),spawns:g.spawns,star:{x:g.star.x,z:g.star.z},stranger:g.stranger,obstacles:g.obstacles.map(compact)}),digest);for(const o of g.scenery)if(!o.foundation)assert.equal(o.y,g.field.height(o.x,o.z))}
})
