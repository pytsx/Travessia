// Validate saved receipts without affecting frame timing. The original tree
// asset is never the denominator here. A must be the two-variant #359 forest.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const dir=process.env.TREE_PROOF_DIR??'dist/canopy'
const tasks=process.argv.length>2?process.argv.slice(2):['bench','smoke','movie','life']
const read=name=>JSON.parse(readFileSync(join(dir,name+'.json'),'utf8'))
const summary=[]
for(const task of tasks)for(const chapter of [0,5])for(const q of task==='bench'?[0,1,2]:[task==='life'?1:2]){
  const id=chapter+'-q'+q
  const [a,b]=['A','B'].map(mode=>read(id+'-'+mode+'-'+task))
  for(const key of ['gpu','seed','trees','tree','solid','roster','save','weather'])assert.deepEqual(a.facts[key],b.facts[key],key)
  assert.equal(a.facts.sectors,0);assert.equal(b.facts.sectors,8)
  if(task==='life'){
    for(const r of [a,b]){
      assert.equal(r.data.save,r.facts.save)
      for(const counts of [r.data.away,r.data.back])assert.equal(counts[0],counts[1])
    }
    assert.equal(a.data.route.poses,b.data.route.poses)
    summary.push({task,chapter,q,frames:a.data.route.frames})
    continue
  }
  const rows=o=>task==='bench'?o.data.rows.map(([,calls,triangles,mainCalls,mainTriangles,,textures])=>
    ({calls,triangles,mainCalls,mainTriangles,textures})):Object.values(o.data)
  const base=rows(a),candidate=rows(b)
  assert.equal(base.length,candidate.length);assert.ok(base.length)
  let calls=-Infinity,triangles=-Infinity,mainCalls=-Infinity,mainTriangles=-Infinity
  for(const [i,r] of base.entries()){
    const s=candidate[i]
    assert.deepEqual(r.camera,s.camera,'mismatched camera '+id+' '+i)
    assert.equal(s.textures,r.textures)
    assert.equal(s.kind,r.kind)
    calls=Math.max(calls,s.calls-r.calls)
    mainCalls=Math.max(mainCalls,s.mainCalls-r.mainCalls)
    triangles=Math.max(triangles,s.triangles/r.triangles-1)
    mainTriangles=Math.max(mainTriangles,s.mainTriangles/r.mainTriangles-1)
  }
  const result={task,chapter,q,frames:base.length,calls,triangles,mainCalls,mainTriangles}
  summary.push(result)
  console.log(result)
  assert.ok(Math.max(calls,mainCalls)<=8,'draw budget '+id)
  assert.ok(Math.max(triangles,mainTriangles)<=.1000001,'triangle budget '+id)
}
if(tasks.includes('smoke')){
  const atlas=read('atlas')
  assert.equal(atlas[0].w,768)
  for(const {candidate} of atlas.slice(0,8))assert.ok(Math.abs(candidate-atlas[0].raw)<.04)
}
writeFileSync(join(dir,'summary.json'),JSON.stringify(summary,null,2))
