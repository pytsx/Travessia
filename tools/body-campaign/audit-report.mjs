// Summarise native results without dropping falls, refused attempts or the
// gait-only control. Invoke from the repository root after the native batch.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const read=name=>JSON.parse(readFileSync('dist/'+name+'.json'))
const dest=process.argv[2]??'docs/articulated/apoio'
mkdirSync(dest,{recursive:true})
const save=(name,data)=>writeFileSync(dest+'/'+name+'.json',JSON.stringify(data,null,2)+'\n')
const audit=read('final46')
assert.equal(audit.length,46)
assert.equal(new Set(audit.map(x=>x.name)).size,46)
assert.equal(audit.filter(x=>x.rapier.ticks).length,31)
for(const a of audit)if(a.rapier.ticks)assert.equal(a.returns,1,a.name)
const movements=[...read('motionFinal/body'),...read('extraFinal/body')]
assert.equal(new Set(movements.map(t=>t.name)).size,33)
for(const name of new Set(movements.map(t=>t.name))){
  const rows=movements.filter(r=>r.name===name)
  assert.deepEqual(rows.map(t=>t.mode),['integrated','steps'])
  assert.deepEqual(rows[0].commands,rows[1].commands)
  assert.equal(rows[0].requests.length,0)
  assert.ok(rows[0].back!=null,name)
}
const compact=movements.map(({name,mode,commands,terrain,n,fall,back,requests,active,hand,head,stance,assist,gap,leg,pen,energy,slipN,slip99})=>
  ({name,mode,commands,terrain,n,fall,back,requests,active,hand,head,stance,assist,gap,leg,pen,energy,slipN,slip99}))
save('movimento',{audit,impacts:compact})
// The exploratory variant is evaluated separately. It must never be fed
// into the committed F policy or into the paired bootstrap.
const exploratory={}
for(const split of ['reference','validation','replication']){
  const f=read('support/'+split+'-F'),g=read('newcase/'+split+'-F')
  assert.deepEqual(f.map(t=>t.input),g.map(t=>t.input))
  const audit=[]
  for(const [i,x] of g.entries()){
    const y=f[i]
    if(JSON.stringify(x)===JSON.stringify(y))continue
    audit.push({index:i,input:x.input,decision:x.decision,selected:x.selected,
      F:y.controlled,G:x.controlled,peakMm:[y.maxPen,x.maxPen],
      selfMm:[y.peakSelf,x.peakSelf],totalNms:[y.assistTotal,x.assistTotal]})
  }
  const stable=a=>a.filter(t=>t.controlled!=null).length
  exploratory[split]={n:f.length,F:stable(f),G:stable(g),differences:audit}
}
save('contato-exploratorio',exploratory)
console.log('native',audit.length,'impacts',movements.length,'return',movements.filter(t=>t.back!=null).length)
