import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {layout} from '../src/mundo.js'
import {campaignForestManifest} from '../src/campaign-forest.js'
const hash=a=>createHash('sha256').update(a).digest('hex')
// Signatures obtained by independently executing the literal pre-extraction
// authoring loops, including row order, RNG consumption and original owner.
const fixtures=[
[234890,194,172,468,255,29589,'3b9b9d9ed05faaf3dbb56ebed9fedbccde205c4916dc6670dcda139b1524c1d1','b62003dd1a56f393d85e0c709e0f6cc891e43b2890f67b5ab4353effd72cb75a','6f5987f3bab29f996b8dad89fe3ce63969fac3a336b13665607e14f47358a126'],
[60135,211,188,464,253,29508,'219016001673044cdb78da1b6aa15a2954a1f6f5b1723f69188759ac79423406','7d91e5b2dad0c9f171bd00a96f95e396aa27fcf27e86a2185d15a7d322f8d97f','f2378ac79a96e133ca5ff1e1a82dc9efa1f37afd7ce5fbe6a72fc8371f12ffc3'],
[42,199,177,458,256,29446,'d69147c2f7e6dfeebf7d5cbcb88f257905a2d0a12aa4cbad5653d6388fee7990','35f15b2cf0d0171ca31e90c2b9d8714b437f8be59d5a69fc460b271f50f5c7a3','5c97f1478bd28bdc26c81d415f80f94a05513610c5c264c17f7644a8f59e3711'],
[0,187,162,467,253,29532,'cae262ad3770e11ec35a7dd0e8969b641a712dc88ebe4c6c4f497abc108f3e7a','36f6eff8d3d8fb3ff8533b599f7434e50e541ae8daffae0244d20150c3f806ef','e395a02a98c6be6475d7a46c0987e9b038ef9c27b0a082c70de5a719671aa9be'],
[2147483647,182,172,465,256,29869,'be9d107ccafec095d7a738f55d0b0dc3419fa4bb46fe667a43d31ab2b6bfe013','e638a217937e4d3d23bfbfce4650560822a127add999a69d1c71add797cd728b','c49d012653a4c36461a9c0a98812f82e8569a5b844e47152872d5026a1679526'],
[4294967295,197,175,460,255,29353,'0852e2698b6dbbeb3a3fa136448e76a29f5df2bdc9bd31e3cb619f223d0e3a8c','0aba672f92ed7208e8fc2e4a028e71cb7410604173f3447cfcb2d611d248554c','b3018376d5d14a8787df688399a60e235f20bf04fd272c0646d962fda0b1e5a3']]
for(const [seed,trees,solid,bushes,patches,grassRows,treeDigest,bushDigest,grassDigest] of fixtures)test('normal forest legacy authoring signature '+seed,()=>{
 const map=layout(0,seed),m=campaignForestManifest({field:map.field,seed,chapter:0,scenery:map.scenery,obstacles:map.obstacles})
 assert.deepEqual([m.trees.length,m.trees.filter(t=>t.obstacle).length,m.bushes.length,m.patches.size,[...m.patches.values()].reduce((s,r)=>s+r.length/7,0)],[trees,solid,bushes,patches,grassRows])
 for(const row of m.trees){assert.equal(row.source,map.scenery[row.index]);assert.ok(!row.obstacle||map.obstacles.includes(row.obstacle));assert.equal(row.id,'t:'+row.index)}
 assert.equal(hash(JSON.stringify(m.trees.map(({index,id,variant,leaf,source,obstacle})=>[index,id,variant,leaf,source.kind,source.x,source.y,source.z,source.r,source.h,source.spin,map.obstacles.indexOf(obstacle)]))),treeDigest)
 assert.equal(hash(JSON.stringify(m.bushes)),bushDigest)
 assert.equal(hash([...m.patches].map(([k,v])=>k+':'+hash(Buffer.from(v.buffer))).join(';')),grassDigest)
})
test('manifest refuses unsupported chapter/invalid seeds, never silently relocates authored trees',()=>{
 const map=layout(0,42),world={field:map.field,seed:42,chapter:0,scenery:map.scenery,obstacles:map.obstacles}
 for(const changed of [{chapter:4},{seed:-1},{seed:2**32},{seed:1.7},{scenery:null},{obstacles:null}])assert.throws(()=>campaignForestManifest({...world,...changed}),TypeError)
 const copy=campaignForestManifest({...world,obstacles:[]})
 assert.ok(copy.trees.length>0&&copy.trees.every(r=>r.obstacle===null))
})
import {random} from '../src/mundo.js'
import {authorForestCover} from '../src/campaign-forest.js'
test('shared cover emitter preserves legacy chapters, placement filtering, order and next RNG',()=>{
 const seeds=[
 [0,30057,20055,.8499938810709864,'377917a53d2283a6372975fc8754ad0237d419400dc2e4112e94f77bda133efa'],
 [1,0,0,.1321929949335754,null],
 [3,0,0,.1321929949335754,null],
 [4,30548,20421,.35540490760467947,'45e8db917f0dddf947415e8d414199568517ffad77973307fbabcc1d20a47143'],
 [5,29784,19921,.6556694165337831,'6d182560479c8c1d51314e3890668166df9d4adbe2d5655b203541a1dc88c7da']]
 for(const [i,emits,retained,next,digest] of seeds){
  const map=layout(i,234890),rand=random(234890^927489),emitted=[],rows=[]
  for(const o of map.scenery)if(i!==5&&(o.kind==='tree'||o.kind==='cypress'))rand()
  authorForestCover(map.field,i,rand,(...args)=>{
   emitted.push(args);const [kind,x,y,z]=args
   if((Math.floor(x)+Math.floor(z))%3===0)return
   rows.push([kind,x+2,y-.1,z-3,...args.slice(4)])
  })
  assert.deepEqual([emitted.length,rows.length,rand()],[emits,retained,next])
  if(digest)assert.equal(hash(JSON.stringify(emitted)),digest)
 }
})
