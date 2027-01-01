// Test-only: the receipt is not a policy endorsement or a whole-Studio KPI.
import assert from 'node:assert/strict'
export const tasks=['N01','N02','N03','N08','N04','N05','N06','N07']
export function summarize(receipt){
  const completed=receipt.tasks.filter(t=>t.status==='completed')
  assert.equal(new Set(receipt.tasks.map(t=>t.id)).size,receipt.tasks.length)
  assert.deepEqual(receipt.tasks.map(t=>t.id),tasks.slice(0,receipt.tasks.length))
  for(const t of completed){
    assert.ok(t.evidence&&t.screenshot&&t.elapsedMs>=0)
    assert.ok(Array.isArray(t.actions)&&Array.isArray(t.setup))
    for(const a of [...t.actions,...t.setup]){
      assert.ok(['click','drag','select','key'].includes(a.kind))
      assert.ok(a.events.length&&a.events.every(e=>e.trusted))
      assert.ok(Number.isInteger(a.clicks)&&a.clicks>=0)
    }
    if(t.actions.length===0)assert.ok(t.id==='N08'&&t.evidence.automatic===true&&!t.strict)
    if(t.id==='N08')assert.notEqual(t.evidence.beforeSeed,t.evidence.afterSeed)
    if(t.id==='N03'||t.id==='N04')assert.equal(t.strict,false)
  }
  const total=rows=>({tasks:rows.length,actions:rows.reduce((n,t)=>n+t.actions.length,0),clicks:rows.reduce((n,t)=>n+t.actions.reduce((k,a)=>k+a.clicks,0),0)})
  return {complete:completed.length===tasks.length&&receipt.errors.length===0,
    observed:total(completed),strict:total(completed.filter(t=>t.strict)),
    strictIDs:completed.filter(t=>t.strict).map(t=>t.id),
    missing:tasks.filter(id=>!completed.some(t=>t.id===id)),
    baseline:{C00:{actions:18,clicks:12},C01:{actions:14,clicks:11},strictSix:{C00:{actions:8,clicks:7},C01:{actions:7,clicks:7}}},
    note:'Only completed tasks count. Compare identical IDs and initial conditions; N03/N04 conservative, N08 automatic completion non-strict. No whole-Studio C02 score.'}
}
export function verifyStudy(study,policy,trainer,requestPaths,initialSeed){
  assert.equal(study.reviews.length,1)
  const review=study.reviews[0],round=study.rounds[0]
  assert.equal(review.authorized,true);assert.equal(review.vote,'A')
  assert.equal(review.reason,'Retomada pouco natural')
  assert.equal(review.from,438);assert.equal(review.to,850)
  assert.equal(review.scenario.seed,initialSeed);assert.equal(review.scenario.split,'train')
  assert.ok(review.examples.length>0)
  assert.equal(study.rounds.length,1);assert.equal(round.version,2)
  assert.equal(round.options.length,3);assert.deepEqual(round.preference.ids,[review.id])
  assert.ok(round.preference.labels>0)
  assert.ok(Number.isFinite(round.parity.error)&&round.parity.error<=1e-12)
  assert.ok(round.comparisons.length>0&&round.comparisons.every(x=>Number.isFinite(x.error)&&x.error<=1e-12))
  assert.equal(round.results.flat().length,3)
  assert.deepEqual(policy,round.policy)
  assert.equal(trainer.result.run,round.run)
  assert.deepEqual(trainer.result.policy,policy)
  assert.deepEqual(trainer.result.preference.ids,[review.id])
  for(const path of ['/motor/start','/motor/finish']){
    const requests=requestPaths.filter(r=>r.path===path)
    assert.equal(requests.length,1)
    assert.equal(requests[0].method,'POST')
    assert.ok(requests[0].status>=200&&requests[0].status<300)
  }
  assert.equal(study.validations.length,1)
  const held=study.validations.at(-1)
  assert.deepEqual(held.b,policy)
  assert.equal(held.rows.length,4)
  assert.equal(new Set(held.rows.map(r=>r.c.seed)).size,4)
  assert.ok(held.rows.every(r=>r.c.split==='validation'&&r.metrics.length===2))
  assert.ok(Array.isArray(study.lineage))
  return {review:review.id,run:round.run,generation:policy.generation,validationSeeds:held.rows.map(r=>r.c.seed),episodes:round.results.flat().length,holdouts:8}
}
