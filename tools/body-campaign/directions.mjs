// Same game, same player setup, actual Chapter 1 mobs. A normal launch is
// different from the continuous crossing (see compare.mjs for that pair).
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'

const [before,after]=process.argv.slice(2)
function visit(dir){
  const {setup,summary,result,errors,requests}=JSON.parse(readFileSync(dir+'/game.json'))
  const trace=JSON.parse(gunzipSync(readFileSync(dir+'/loads.json.gz')))
  const max=get=>Math.max(...trace.map(get))
  const contacts=trace.flatMap(f=>f.patches)
  const head=contacts.filter(p=>p.role==='head')
  const sum=(arr,get)=>arr.reduce((n,p)=>n+get(p),0)
  const aux=trace.flatMap(f=>f.impulses).filter(p=>p.origin!=='impact')
  const slip=trace.flatMap(f=>Object.values(f.skin).map(w=>w?.slip)).filter(x=>x!=null).sort((a,b)=>a-b)
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  assert.ok(result.checkpoints.length)
  assert.ok(result.rows.every(r=>r.kcc<=1&&(!r.joints||r.owner==='rapier'&&!r.kcc&&r.impacts===1)))
  assert.ok(summary.walk>summary.back&&summary.hp===54&&summary.wet===0)
  return {setup,rows:result.rows.filter(r=>r.joints).map(r=>[r.j,r.position,r.owner,r.phase,r.yaw,r.moving,r.joints]),stats:{
    ...summary,slope:setup.slope,obstaclePatches:contacts.filter(p=>p.obstacle&&p.ns>0).length,
    pen:max(f=>f.pen)*1000,legs:max(f=>f.legMm),gap:max(f=>f.gap)*1000,
    assist:sum(aux,p=>Math.hypot(...p.direct)),head:sum(head,p=>p.ns),peak:Math.max(0,...head.map(p=>p.ns)),
    slipN:slip.length,slip99:slip.length?slip[Math.ceil(.99*slip.length)-1]*1000:null}}
}

const results={}
for(const name of ['front','flank','back','step','stone']){
  const a=visit(before+'/'+name),b=visit(after+'/'+name)
  for(const key of ['id','spawn','camera','roster','hp'])assert.deepEqual(a.setup[key],b.setup[key],name+' '+key)
  assert.deepEqual(a.rows,b.rows,name)
  assert.deepEqual(a.stats,b.stats,name)
  results[name]=b.stats
}
console.log(JSON.stringify(results,null,2))
