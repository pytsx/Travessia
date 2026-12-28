// Controlled native falsification: same actual voxel geometry and contact
// coefficients. Only vary whether each chunk is a single native collider or
// is split by its existing render groups. Do NOT enable partition in product.
import assert from 'node:assert/strict'
import {createVoxelField} from '../engine/src/voxel-world.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
await prepareCharacters()
const recipe={version:1,seed:14527,chunks:[2,2,2],cellSize:1,ground:6.5,relief:1,cave:{y:2.5,z:8,radius:1.5},materials:['dry-loam','fractured-scree']}
const f=createVoxelField(recipe)
const proposal=f.prepare({revision:0,mode:'fill',center:[8,6,10],radius:2,material:1});proposal.commit()
const data=f.keys.map(k=>[k,f.mesh(k)]).filter(([,m])=>m.triangles)
for(const [,m] of data){
 // Existing render groups must partition the exact triangle index sequence.
 const joined=m.groups.flatMap(g=>{assert.equal(g.start%3,0);assert.equal(g.count%3,0);return Array.from(m.indices.slice(g.start,g.start+g.count))})
 assert.deepEqual(joined,Array.from(m.indices))
}
function run(split){
 const datum={height:()=>0,resolution:16,step:1}
 const c=characterWorld(datum,{streamedTerrain:true,terrainOcclusion:true}),r=rigidWorld(datum,{streamedTerrain:true,terrainOcclusion:true}),p=createTerrainPortGroup([c,r])
 try{
  for(const [k,m] of data){if(split)for(const g of m.groups)p.addTerrain(k+':'+g.materialIndex,m.vertices,m.indices.slice(g.start,g.start+g.count));else p.addTerrain(k,m.vertices,m.indices)}
  c.sync([])
  const route=(x,z,y,dx,dz)=>{
   const body={x,y,z,r:.36,vx:0,vz:0,vy:0,grounded:false},trace=[]
   for(let i=0;i<180;i++){let n;c.step(body,1/60,{dx,dz,onSupport:x=>n=x});trace.push([body.x,body.y,body.z,body.grounded,n?.x??null,n?.y??null,n?.z??null])}
   return trace
  }
  const routes=[route(-4,2,8,.045,0),route(0,-4,8,0,.045),route(4,0,1.05,-.045,0),route(-4,2.5,8,.045,0)]
  r.add({id:1,shape:'ball',x:-3,y:9,z:2,r:.3,height:.6,dynamic:true,solid:true,restitution:0})
  const rigid=[]
  for(let i=0;i<240;i++){if(i===45)r.impulse(1,7,0);r.step();const pose=r.pose(1);rigid.push([pose.x,pose.y,pose.z,r.supported(1)])}
  return {routes:[...routes,rigid],counts:[c.terrainCount,r.terrainCount]}
 }finally{p.dispose();c.dispose();r.dispose()}
}
const a=run(false),b=run(true)
const comparisons=a.routes.map((route,k)=>{
 let max=0,different=0;for(let i=0;i<route.length;i++){const x=route[i],y=b.routes[k][i];max=Math.max(max,Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]));if(JSON.stringify(x)!==JSON.stringify(y))different++}
 return {samples:route.length,max,different,lastUnified:route.at(-1),lastPartitioned:b.routes[k].at(-1)}
})
// Diagnostic receipt rather than a product criterion: a real counterexample
// currently exists, so partitioned colliders are not approved. Do not mask it
// with altered controller or friction settings.
assert.ok(comparisons[1].max>1&&comparisons[4].max>.2)
console.log(JSON.stringify({status:'partition-falsified',unified:a.counts,partitioned:b.counts,comparisons}))
