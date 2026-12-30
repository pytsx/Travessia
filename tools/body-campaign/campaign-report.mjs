import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const dest=process.argv[2]??'docs/articulated/apoio'
mkdirSync(dest,{recursive:true})
const read=(name,file='07-dizimo-body')=>JSON.parse(readFileSync('dist/'+name+'/'+file+'.json'))
const names=['AllA','AllF','FilmA','FilmF','ctrlB','CrossFinal','DeathFinal']
const rows=Object.fromEntries(names.map(n=>[n,read(n)]))
const receipt={}
for(const [name,g] of Object.entries(rows)){
  const {samples:s,paid,initialHp,selected,rosterIntact,withdraw}=g
  const route=read(name,'route-receipts')
  assert.ok(route.every(t=>t.sameGame&&t.sameActor&&t.sameCamera&&!t.loading&&t.step<.42&&t.cam<1e-5))
  assert.ok(route.at(-1).committed&&route.at(-1).chapter===1)
  assert.equal(s.length,1020)
  assert.equal(paid.cost,12)
  assert.equal(paid.projectiles,1)
  assert.equal(paid.damage,36)
  const first=s.find(t=>t.receipt?.joints)
  assert.equal(first.hp,initialHp-paid.damage)
  assert.ok(s.every(r=>r.adoption.attempts+r.kcc<=1&&r.adoption.unchanged))
  assert.ok(s.every(r=>!r.receipt?.joints||r.kcc===0&&r.receipt.owner==='rapier'&&r.receipt.id===selected))
  const controlled=s.find(t=>t.receipt?.joints&&t.receipt.phase==='controlled')?.tick??null
  const returns=s.filter(t=>t.adoption.accepted)
  const handoff=returns[0]?.tick??null
  const moving=s.filter(t=>handoff!=null&&t.tick>handoff&&t.kcc===1&&t.moving>.1)
  const patrol=moving.filter(t=>t.patrol==='patrol')
  const distance=moving.reduce((d,t)=>d+Math.hypot(t.pos[0]-s[t.tick-1].pos[0],t.pos[1]-s[t.tick-1].pos[1]),0)
  const dead=s.find(t=>t.hp===0)
  if(name==='DeathFinal'){
    assert.ok(dead?.receipt?.joints===14&&returns.length===0)
    assert.equal(g.resources.segments+g.resources.joints,0)
  }else if(name.endsWith('A'))assert.equal(returns.length,0)
  else{
    assert.equal(returns.length,1)
    assert.ok(controlled!=null&&handoff>controlled&&moving.length>=120&&distance>1)
    assert.ok(s.every(t=>t.sameSlot))
    if(withdraw)assert.ok(patrol.length>=120)
  }
  receipt[name]={selected,rosterIntact,withdraw,first:first.tick,controlled,handoff,
    adoptions:returns.length,walk:moving[0]?.tick??null,moving:moving.length,
    patrol:patrol[0]?.tick??null,patrolTicks:patrol.length,distance,
    dead:dead?.tick??null,finalHp:s.at(-1).hp,resources:g.resources}
}
// No load probe, no requested render during the fight. Ensure identical
// physical motion through adoption. Keep subsequent gameplay separate.
const last=receipt.CrossFinal.handoff
assert.equal(last,receipt.AllF.handoff)
let drift=0
for(let i=0;i<=last;i++){
  const a=rows.AllF.samples[i],b=rows.CrossFinal.samples[i]
  for(const k of ['owner','phase','joints','margin','tilt'])assert.equal(a.receipt?.[k],b.receipt?.[k])
  drift=Math.max(drift,Math.hypot(...a.pos.map((x,k)=>x-b.pos[k])))
}
assert.ok(drift<1e-12)
const data=name=>JSON.parse(readFileSync('dist/'+name+'.json'))
const out={receipt,driftThroughAdoption:drift,visits:data('angles'),route:read('AllF','route-receipts')}
for(const scenario of ['cross','close']){
  const {context,before,after}=data(scenario)
  const compact=({diagnostic,ground,...t})=>({...t,transfer:diagnostic.transfer,failedGates:diagnostic.missed})
  out[scenario]={context,before:compact(before),after:compact(after)}
}
writeFileSync(dest+'/campanha.json',JSON.stringify(out,null,2)+'\n')
