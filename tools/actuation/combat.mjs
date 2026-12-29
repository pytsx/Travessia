// Run the existing browser acceptance test. Leave every assertion in place.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
const path='games/divina-comedia/tests/dizimo-brasa-browser.mjs'
let code=readFileSync(path,'utf8').replaceAll('\r\n','\n')
  .replace('../../../tools/','../tools/').replace('../src/memoria.js','../games/divina-comedia/src/memoria.js')
function insert(a,b){
  assert.equal(code.split(a).length,2)
  code=code.replace(a,()=>b)
}
insert('  page.setDefaultTimeout(120000)',`  page.setDefaultTimeout(120000)
  await page.addInitScript(mode=>{
    window.rows=[]
    if(mode!=='plain')window.studyOptions={mode,record:r=>rows.push({...r,t:window.trialTick})}
  },process.env.MODE)`)
insert('      g.tick(1/60,{})','      window.trialTick=i*20+j\n      g.tick(1/60,{})')
insert('  report[label]=',`  writeFileSync(join(out,'loads.json'),JSON.stringify(await page.evaluate(()=>window.rows)))
  report[label]=`)
mkdirSync('dist/combat',{recursive:true})
writeFileSync('dist/observed.mjs',code)
let failed=0
for(const key of (process.env.SCENES??'drySame,drySeed,lateDrySame').split(',')){
  let ref
  for(const mode of (process.env.MODES??'plain,observe,integrated').split(',')){
    const out='dist/combat/'+mode+'-'+key
    const child=spawnSync(process.execPath,['dist/observed.mjs'],{encoding:'utf8',
      env:{...process.env,SNAP_DIR:out,DIZIMO_CASE:key,MODE:mode,DIZIMO_PILOT_ONLY:'1'}})
    writeFileSync(out+'.log',child.stdout+child.stderr)
    if(child.status!==0){
      console.error(key,mode,child.stderr.slice(-520))
      assert.match(child.stderr,/AssertionError .*return to native KCC/)
      failed++
    }
    const {physical:{proof:{samples:s},errors,requests}}=JSON.parse(readFileSync(out+'/report.json'))
    assert.equal(s.length,1000)
    assert.equal(errors.length+requests.length,0)
    assert.ok(s.every(t=>t.depth===0))
    const trace=JSON.parse(readFileSync(out+'/loads.json'))
    if(mode!=='plain')assert.ok(trace.length&&trace.flatMap(r=>r.impulses).filter(i=>i.origin==='impact').length===1)
    const states=s.map(t=>[t.tick,t.actor,t.yaw,t.hp,t.kcc,t.receipt?.owner,t.receipt?.joints,t.receipt?.returns])
    if(mode==='plain')ref=states
    if(mode==='observe'&&ref)assert.deepEqual(states,ref)
    const back=s.find(t=>t.receipt?.owner==='kcc'&&t.receipt?.returns===1)?.tick
    const aux=trace.flatMap(r=>r.impulses).reduce((s,j)=>s+Math.hypot(...j.direct),0)
    console.log(key,mode,back??'failed',trace.length,mode==='plain'?'':aux.toFixed(2))
  }
}
if(failed)throw Error(failed+' dry handoff(s) failed')
