// Collect the whole series even if one encounter fails. Keep each exit code.
import {spawnSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
const experiments=[
  ['frente',234891,5.65,0,20,false],
  ['lateral',234891,0,3.2,1,false],
  ['degrau',237802,-1.95,3.65,7,false],
  ['segundo',234891,5.65,0,20,true],
  ['duplo-lateral',234891,0,3.2,1,true],
  ['borda',237802,-2.5,3.05,7,false]
]
const control=process.argv.includes('--baseline')
const status={}
for(const [name,seed,x,z,prep,again] of experiments){
  const dir=(control?'dist/base-':'dist/caso-')+name
  mkdirSync(dir,{recursive:true})
  const result=spawnSync(process.execPath,['tools/body-campaign/campaign.mjs',seed,x,z,prep,1020],{
    env:{...process.env,HTML:control?'dist/before.html':'dist/current-obs.html',METRICS_ONLY:control?'1':'',FREE:'',EXPECT_REACH:'',OUT:dir,BODY_GPU:'native',TICKS:'1020',STRIDE:'4',DETAIL:'1',WITHDRAW:'back',SECOND_HIT:again?'1':''},
    windowsHide:true,encoding:'utf8'
  })
  if(result.error)throw result.error
  writeFileSync(dir+'/run.log',result.stdout+result.stderr)
  status[name]=result.status
  console.log(name,result.status)
  writeFileSync(control?'dist/base-visits.json':'dist/visits.json',JSON.stringify(status))
}
if(Object.values(status).some(s=>s!==0))process.exitCode=1
