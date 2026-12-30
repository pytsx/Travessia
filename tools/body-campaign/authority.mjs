// Run from the repository root. Always persist the first sample and
// continue through failed gates. Never silently reuse a previous result.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const plan=JSON.parse(readFileSync('docs/articulated/autoridade/reserva.json'))
const [mode,...selected]=process.argv.slice(2)
assert.ok(['B','P','clock','gates'].includes(mode))
const schedule=mode==='clock'
const directory=process.env.TRIAL_ROOT??'dist/authority'
const html=process.env.TRIAL_BUILD??(mode==='B'?'dist/nativeB.html':mode==='P'?'dist/physical.html':'dist/observed.html')
const visits=[
  ['frente',234891,5.65,0,20],['lateral',234891,0,3.2,1],
  ['degrau',237802,-1.95,3.65,7],['segundo',234891,5.65,0,20,true],
  ['duplo-lateral',234891,0,3.2,1,true],['borda',237802,-2.5,3.05,7]
]
const cases=schedule?['30','60','120','irregular'].map(k=>[k]):mode==='gates'?[['onze'],['reserva']]:[
  ['continuo'],['onze'],['reserva'],['morte'],['esparso'],...visits
]
mkdirSync(directory,{recursive:true})
let count=0
for(const [name,seed,x,z,prep,again] of cases){
  if(selected.length&&!selected.includes(name))continue
  const target=directory+'/'+mode+'-'+name
  mkdirSync(target)
  const film=name==='continuo'
  const args=seed?['tools/body-campaign/campaign.mjs',seed,x,z,prep,plan.ticks]:
    ['games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs']
  const env={...process.env,HTML:html,BODY_GPU:process.env.BODY_GPU||'native',CONTROL:'',
    DIZIMO_CAMPAIGN_PREFERENCE:'1',FULL_ROSTER:name==='morte'?'stay':'withdraw',
    TRACE_LOADS:mode==='gates'?'1':'',SNAP_DIR:target,SEAM_FRAMES:'',FILM_TICKS:'0',
    CAST_DELAY:name==='reserva'?String(plan.delay):name==='onze'?'11':'0',
    CADENCE:schedule?name:'',CONTINUOUS:film?'1':'',DETAIL:film&&mode==='P'?'1':'',
    METRICS_ONLY:'1',FREE:'',EXPECT_REACH:'',OUT:target,TICKS:String(plan.ticks),STRIDE:'4',
    WITHDRAW:'back',SECOND_HIT:again?'1':''}
  const r=spawnSync(process.execPath,args,{env,windowsHide:true,encoding:'utf8',maxBuffer:16*1024*1024})
  if(r.error)throw r.error
  writeFileSync(target+'/run.log',r.stdout+r.stderr)
  writeFileSync(target+'/exit.json',JSON.stringify({status:r.status,signal:r.signal}))
  console.log(mode,name,r.status)
  if(r.status!==0)process.exitCode=1
  count++
}
assert.ok(count&&(!selected.length||count===selected.length))
