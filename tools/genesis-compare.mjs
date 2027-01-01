// Summarize two raw game audits. Keep the reference and aged populations
// separate, even if both use exactly the same first-chapter seed.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const get=name=>JSON.parse(readFileSync((process.argv[2]??'dist/proofs')+'/'+name+'.json'))
const before=get('antes'),after=get('depois')
assert.deepEqual(before.trees,after.trees)
const cases=['depois','formacao','ensaio-234890-200000','ensaio-234891-100','ensaio-234898-100000','ensaio-60135-200000']
function summary(r){
  assert.equal(r.frames.length,12)
  const {vertices,triangles,rootVertices,buriedRootVertices,vertexTrees,crossingTrees,minVertex}=r.frames[0]
  const {seed,age,owners,changed,unresolved,rootFallback}=r
  return {seed,age,owners,changed,unresolved,rootFallback,
    rest:{vertices,triangles,rootVertices,buriedRootVertices,vertexTrees,crossingTrees,minVertex},
    all:{frames:r.frames.length,cutFaces:r.frames.reduce((n,f)=>n+f.cutFaces,0),minVertex:Math.min(...r.frames.map(f=>f.minVertex))}}
}
for(const [i,f] of before.frames.entries()){
  const b=after.frames[i]
  for(const k of ['lod','strength','time','vertices','triangles','rootVertices','buriedRootVertices'])assert.equal(f[k],b[k])
}
const candidates=cases.map(key=>{
  const entry=summary(get(key))
  assert.equal(entry.all.cutFaces,0)
  assert.equal(entry.unresolved,0)
  assert.equal(entry.rootFallback,null)
  return entry
})
console.log(JSON.stringify({reference:'eaa5e15b7ae7eacc6f565c98e405df2bdd583094',
 seed:before.seed,sameOwnersAndRootCounts:true,units:'m',depthThreshold:.05,intersectionTolerance:.00001,
 poses:before.frames.filter(f=>!f.lod).map(({time,strength})=>({time,strength})),lods:[0,1,2],
 original:summary(before),candidates},null,2))
