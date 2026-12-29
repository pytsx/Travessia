// Original bridge, preloaded campaign checkpoint, no application source changes.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const diagnostic=!process.argv.includes('--original')
const fixture=diagnostic?'acquisition-diagnostic':'browser'
let src=readFileSync('games/divina-comedia/tests/dizimo-bridge-'+fixture+'.mjs','utf8')
  .replace("from '../game.js'","from '../games/divina-comedia/game.js'")
  .replace('../../../tools/','../tools/').replaceAll('../src/','../games/divina-comedia/src/')
// A shared world now publishes receipts in after(), after all step()
// calls. Observe that publication. Do not advance the world in this hook.
const published=diagnostic&&!process.argv.includes('--old-witness')
if(published){
  src=src.replaceAll('\r\n','\n')
  const start=src.indexOf('       const after=g.dizimoPilot.receipt')
  const end=src.indexOf('       return result',start)
  assert.ok(start>0&&end>start)
  src=src.slice(0,start)+'       if(prior)readPublished=()=>{\n'+src.slice(start,end)+'       }\n'+src.slice(end)
  const hook='     let pending=null,wrappedSlot=null,sampling=false'
  assert.equal(src.split(hook).length,2)
  src=src.replace(hook,hook+`
     let readPublished
     const publish=g.dizimoPilot.after.bind(g.dizimoPilot)
     g.dizimoPilot.after=(...args)=>{
       const result=publish(...args)
       readPublished?.()
       readPublished=null
       return result
     }`)
}
const init='  await page.addInitScript('
assert.equal(src.split(init).length,2)
src=src.replace(init,`  await page.addInitScript(mode=>{
    window.records=[]
    if(mode!=='plain')window.studyOptions={mode,record:r=>records.push(r)}
  },process.env.MODE)
`+init)
const save="  if(out)writeFileSync(join(out,'07-dizimo-body.json')"
assert.ok(src.includes(save))
src=src.replace(save,`  writeFileSync(join(out,'loads.json'),JSON.stringify(await page.evaluate(()=>window.records)))
`+save)
mkdirSync('dist/combat',{recursive:true})
const script=published?'dist/published.mjs':'dist/campaign.mjs'
writeFileSync(script,src)
let failed=false
for(const mode of (process.env.MODES??'plain,observe,integrated').split(',')){
  const SNAP_DIR='dist/combat/'+mode+(published?'-published':diagnostic?'-campaign':'-bridge')
  const child=spawnSync(process.execPath,[script],{encoding:'utf8',env:{...process.env,SNAP_DIR,MODE:mode}})
  writeFileSync(SNAP_DIR+'.log',child.stdout+child.stderr)
  console.log(mode,child.status,child.status?child.stderr.slice(-450):child.stdout.slice(-100))
  if(child.status!==0)failed=true
}
assert.ok(!failed,'Campaign failed. Inspect each trace.')
