// Compare deterministic physical results only. Cost is measured separately.
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const read=name=>JSON.parse(readFileSync('dist/'+name))
const trace=name=>JSON.parse(gunzipSync(readFileSync('dist/'+name+'/loads.json.gz')))
const sum=(rows,fn)=>rows.reduce((a,r)=>a+fn(r),0)
const peak=(rows,fn)=>Math.max(0,...rows.map(fn))
const output={}
function series(name,expected){
  const results={}
  for(const mode of ['A','B']){
    const list=read(name+'-'+mode+'/body.json')
    const fired=list.filter(r=>r.active)
    assert.equal(list.length,expected)
    assert.ok(list.every(r=>r.back!==null||mode==='A'&&name==='extra'))
    results[mode]={n:list.length,returns:list.filter(r=>r.back!==null).length,
      noFall:list.filter(r=>r.fall===null).length,
      assistance:sum(list,r=>r.assist),anchorMm:peak(list,r=>r.gap),
      legMm:peak(list,r=>r.leg),penetrationMm:peak(list,r=>r.pen),
      worstSlip99Mm:peak(list,r=>r.slip99),kineticJ:peak(list,r=>r.energy),
      activated:fired.map(r=>[r.name,r.plan,r.active])}
  }
  output[name]=results
  return results
}
const before=read('before.json')
assert.equal(before.length,46)
assert.equal(before.filter(x=>x.returns).length,31)
assert.deepEqual(read('after.json'),before)
const original=series('reference',31),obliques=series('series',21),more=series('extra',12)
assert.deepEqual(original.A,original.B)
assert.equal(obliques.A.noFall,2)
assert.ok(obliques.B.noFall>=obliques.A.noFall)
assert.ok(obliques.B.assistance+more.B.assistance<obliques.A.assistance+more.A.assistance)
const [old,next]=['A','B'].map(m=>read('series-'+m+'/body.json').find(r=>r.name==='oblique'))
assert.ok(next.gap<old.gap&&next.slip99<old.slip99&&next.assist<old.assist)
if(process.argv.includes('--game')){
  const dry={}
  for(const key of ['drySame','drySeed','lateDrySame','published']){
    const bridge=key==='published'
    dry[key]=['A','real'].map(root=>{
      const file=root+'/'+key+'/'
      const {samples}=bridge?read(file+'07-dizimo-body.json'):read(file+'report.json').physical.proof
      const owned=samples.filter(r=>r.receipt?.owner==='rapier')
      const back=samples.findIndex(r=>r.receipt?.returns===1&&r.receipt.owner==='kcc'&&!r.receipt.joints)
      assert.ok(owned.length&&back>0&&owned.every(r=>r.receipt.joints===14&&!r.kcc))
      assert.equal(peak(owned,r=>r.receipt.impacts),1)
      const walk=samples.findIndex((r,i)=>i>back&&r.moving>.1&&r.receipt?.owner==='kcc')
      assert.ok(walk>back)
      return {back,walk,active:owned.filter(r=>r.receipt.armActive).length}
    })
  }
  assert.ok(Object.values(dry).some(([a,b])=>b.active&&b.walk<a.walk))
  output.dry=dry
  function game(name){
    const {summary,setup,result}=read(name+'/game.json')
    const rows=trace(name).filter(r=>r.id===setup.id+1)
    assert.equal(setup.preview,false)
    assert.equal(setup.free,false)
    assert.equal(setup.paid,12)
    assert.ok(summary.wet===0&&summary.walk>summary.back)
    assert.equal(rows.flatMap(r=>r.impulses).filter(i=>i.origin==='impact').length,1)
    assert.ok(result.rows.every(r=>r.kcc<=1&&(!r.joints||!r.kcc)))
    const load=role=>sum(rows,r=>sum(r.patches,p=>p.role===role?p.ns:0))
    const first=role=>rows.findIndex(r=>r.patches.some(p=>p.role===role))
    const maxNormal=role=>peak(rows,r=>sum(r.patches,p=>p.role===role?p.ns:0))
    const slip=rows.flatMap(r=>Object.values(r.skin).flatMap(p=>p?.slip==null?[]:[p.slip*1000])).sort((a,b)=>a-b)
    const speeds=rows.flatMap(r=>r.patches.filter(p=>p.role==='sole').map(p=>p.slip)).sort((a,b)=>a-b)
    assert.ok(summary.hp===54&&summary.back>summary.first)
    assert.ok(result.rows.find(r=>r.j===summary.walk)?.hp>0)
    if(!name.startsWith('final-'))assert.ok(result.checkpoints.length)
    return {setup,...summary,soleSpeed99:speeds[Math.ceil(.99*speeds.length)-1]??null,anchorMm:peak(rows,r=>r.gap)*1000,penetrationMm:peak(rows,r=>r.pen)*1000,
      kineticJ:peak(rows,r=>r.kinetic),normalNs:{palm:load('palm'),foot:load('sole'),arm:load('elbow'),head:load('head')},
      firstHand:first('palm'),firstHead:first('head'),headPeakNs:maxNormal('head'),slipPairs:slip.length,slip99Mm:slip[Math.ceil(.99*slip.length)-1]??null,
      assistance:sum(rows,r=>sum(r.impulses,i=>Math.hypot(...i.direct)))}
  }
  const [a,b]=['A','B'].map(m=>game('final-'+m))
  assert.deepEqual(a.setup,b.setup)
  assert.equal(a.first,b.first)
  assert.ok(!a.active&&b.active&&b.assistance<a.assistance&&b.walk<a.walk&&b.penetrationMm<a.penetrationMm)
  output.campaign={a,b}
  if(process.argv.includes('--steps')){
    const a=game('low-A'),b=game('low-B')
    assert.deepEqual(a.setup,b.setup)
    const step=read('low-B/game.json').result.nearestStep
    assert.ok(step.stepHeight>0&&step.clearance<1.5)
    assert.equal(a.walk,b.walk)
    output.nearStep={step,a,b}
    const lipA=game('lip-A'),lipB=game('lip-B')
    const lip=read('lip-B/game.json').result.nearestStep
    assert.deepEqual(lipA.setup,lipB.setup)
    assert.ok(lip.stepHeight>0&&lip.clearance<1)
    assert.ok(lipB.walk<=lipA.walk)
    output.lip={step:lip,a:lipA,b:lipB}
  }
  if(process.argv.includes('--faces')){
    output.material={}
    for(const key of ['A','B']){
      const name='shoe-'+key
      const repeat=game(name),raw=key==='A'?a:b
      assert.deepEqual(repeat.setup.camera,raw.setup.camera)
      const frames=trace(name).filter(r=>r.id===raw.setup.id+1)
      const sample=({state,gap,pen,velocity,impulses,patches,kinetic})=>[state,gap,pen,velocity,impulses,patches,kinetic]
      assert.deepEqual(frames.map(sample),trace('final-'+key).filter(r=>r.id===raw.setup.id+1).map(sample))
      const rows=frames.flatMap(f=>f.supportAudit.points).filter(p=>p.bears)
      const patches=frames.flatMap(f=>f.supportAudit.patches)
      const zones={}
      for(const role of ['sole','palm','elbow']){
        const points=rows.filter(r=>r.role===role),group=patches.filter(r=>r.role===role)
        const aligned=points.filter(r=>r.skin?.aligned)
        const drift=aligned.filter(r=>r.skin.drift!=null).map(r=>r.skin.drift*1000).sort((a,b)=>a-b)
        zones[role]={samples:points.length,aligned:aligned.length,mounted:points.filter(p=>p.skin?.source==='mounted').length,
          patches:group.length,verified:group.filter(p=>p.verified).length,persistent:group.filter(p=>p.supporting).length,
          driftCount:drift.length,drift99Mm:drift[Math.ceil(.99*drift.length)-1]??null}
      }
      assert.ok(zones.sole.mounted>0&&zones.palm.persistent>0)
      output.material[key]=zones
    }
  }
  if(process.argv.includes('--angles')){
    for(const key of ['flank','back']){
      const a=game(key+'-A'),b=game(key)
      assert.deepEqual(a.setup,b.setup)
      assert.equal(a.first,b.first)
      assert.ok(!a.active&&b.active)
      output[key]={a,b}
    }
    output.recoil=game('recoil')
    assert.equal(output.recoil.active,0)
    const mixed=['campaign','flank','back']
    assert.ok(sum(mixed,k=>output[k].b.assistance)<sum(mixed,k=>output[k].a.assistance))
  }
}
writeFileSync('dist/comparison.json',JSON.stringify(output,null,2))
console.log(JSON.stringify(output))
