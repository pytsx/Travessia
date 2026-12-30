// Run from the repository root. The experimental bundles are separate
// from the normal test bundle, which is restored even on an aborted run.
import {execFileSync} from 'node:child_process'
import {copyFileSync,mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const stage=process.argv[2]??'all'
assert.ok(['native','films','browser','cost','all'].includes(stage))
const base='tools/body-campaign/'
const plain=['tools/build.mjs','--test','--voice-fixture','divina-comedia']
const diagnostic='games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs'
const environment={...process.env}
for(const key of ['CONTROL','FREE','FULL_ROSTER','HTML','SNAP_DIR','OUT','DIZIMO_CAMPAIGN_PREFERENCE',
  'FILM_TICKS','TRACE_LOADS','SEAM_FRAMES','DIZIMO_REACH','WITHDRAW','EXPECT_REACH','REFERENCE',
  'EXTRA','CASES','TICKS','MODES','COUNTS','SHANK','NODE_OPTIONS'])delete environment[key]
function run(args,env={},file){
  const out=execFileSync(process.execPath,args,{env:{...environment,...env},windowsHide:true,
    stdio:['ignore',file?'pipe':'inherit','inherit'],maxBuffer:32*1024*1024})
  if(file)writeFileSync(file,out)
}
mkdirSync('dist',{recursive:true})
if(stage==='native'||stage==='all'){
  for(const split of ['reference','validation','replication']){
    run([base+'batch.mjs',split,split==='replication'?'ABF':'ABCDEF'])
    run(['--import','./'+base+'shank-study.mjs',base+'matrix.mjs','F',split,'dist/newcase'])
  }
  run([base+'report.mjs','dist/support','dist/verified'])
  run(['tools/body-load-audit.mjs','dist/auditFinal','--support','--reach'],{},'dist/final46.json')
  for(const extra of [false,true])run(['--import','./'+base+'research-steps.mjs',base+'body.mjs'],{
    OUT:extra?'dist/extraFinal':'dist/motionFinal',MODES:'integrated,steps',EXTRA:extra?'1':''})
  run([base+'audit-report.mjs','dist/verified'])
}
function crossing(dir,roster,code,film=false){
  run([diagnostic],{SNAP_DIR:'dist/'+dir,FULL_ROSTER:roster,DIZIMO_CAMPAIGN_PREFERENCE:'1',
    CONTROL:code==='A'?'396':code==='B'?'420':'',HTML:code?'dist/opt'+code+'.html':'dist/test-index.html',
    TRACE_LOADS:code?'1':'',FILM_TICKS:film?'852':'0'})
}
if(stage==='browser'||stage==='all'){
  try{
    for(const code of ['A','B','F']){
      run(['--import','./'+base+'observe.mjs',...plain],{CONTROL:code==='A'?'396':code==='B'?'420':''})
      copyFileSync('dist/test-index.html','dist/opt'+code+'.html')
      if(code==='B'){crossing('ctrlB','withdraw',code);continue}
      crossing('All'+code,'withdraw',code,true)
      crossing('Film'+code,'',code,true)
    }
  }finally{run(plain)}
  crossing('CrossFinal','withdraw')
  crossing('DeathFinal','stay')
  run([base+'visits.mjs','AF'])
  run([base+'directions.mjs','dist/directionsA','dist/directionsF'],{},'dist/angles.json')
  run([base+'compare.mjs','dist/AllA','dist/AllF'],{},'dist/cross.json')
  run([base+'compare.mjs','dist/FilmA','dist/FilmF'],{},'dist/close.json')
  run([base+'campaign-report.mjs','dist/verified'])
}
if(stage==='films'||stage==='all'){
  for(const name of ['All','Film'])run([base+'film.mjs','dist/'+name+'A','dist/'+name+'F'])
}
if(stage==='cost'||stage==='all'){
  run(plain)
  run([base+'cost.mjs','--compare-396'])
  run([base+'game-cost.mjs'])
  run([base+'game-cost.mjs','--draw'])
  run([base+'cost-report.mjs','dist/verified'])
}
