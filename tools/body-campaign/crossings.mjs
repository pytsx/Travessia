// Run all the crossings, including the negative controls. Preserve failures
// as nonzero exits. The delayed cast is reserved before any diagnosis.
import {mkdirSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const cases=[
  ['classico'],['reserva-nova',{CAST_DELAY:'11'}],['morte',{FULL_ROSTER:'stay'}],
  ['continuo',{CONTINUOUS:'1'}],['controle-b',{HTML:'dist/before.html',CONTINUOUS:'1'}],
  ['detalhe',{CONTINUOUS:'1',DETAIL:'1'}],
  ['segunda-leitura',{CAST_DELAY:'11',TRACE_LOADS:'1',HTML:'dist/current-obs.html'}],
  ['pre-patrulha']
]
const status={}
for(const [key,params] of cases){
  if(process.argv.length>2&&!process.argv.slice(2).includes(key))continue
  const dir='dist/'+key
  mkdirSync(dir,{recursive:true})
  const result=spawnSync(process.execPath,['games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs'],{
    encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,
    env:{...process.env,BODY_GPU:'native',HTML:'dist/candidate.html',SNAP_DIR:dir,
      DIZIMO_CAMPAIGN_PREFERENCE:'1',FULL_ROSTER:'withdraw',TRACE_LOADS:'',CAST_DELAY:'0',CONTINUOUS:'',DETAIL:'',
      FILM_TICKS:'0',CONTROL:'',SEAM_FRAMES:'',...params}
  })
  if(result.error)throw result.error
  writeFileSync(dir+'.log',result.stdout+result.stderr)
  status[key]=result.status
  console.log(key,result.status)
  writeFileSync('dist/crossings.json',JSON.stringify(status))
}
if(!Object.keys(status).length||Object.values(status).some(s=>s!==0))process.exitCode=1
