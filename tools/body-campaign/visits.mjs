// The actor, spell and terrain come from the live chapter. Only the
// observer's starting pose and the time to shoot are specified here.
import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const visits={
  front:[234891,5.65,0,20],
  flank:[234891,0,3.2,1],
  back:[234891,-3.2,0,1],
  step:[237802,4.85,-2.05,20],
  stone:[237802,-1.95,3.65,7]
}
for(const revision of process.argv[2]??'AF'){
  assert.ok('ABF'.includes(revision))
  const HTML='dist/opt'+revision+'.html'
  for(const [name,cmd] of Object.entries(visits)){
    if(process.argv[3]&&!process.argv[3].split(',').includes(name))continue
    console.log(revision,name)
    const OUT='dist/directions'+revision+'/'+name
    mkdirSync(OUT,{recursive:true})
    execFileSync(process.execPath,['tools/body-campaign/campaign.mjs',...cmd.map(String)],
      {windowsHide:true,stdio:'inherit',env:{...process.env,HTML,OUT,TICKS:'750'}})
  }
}
