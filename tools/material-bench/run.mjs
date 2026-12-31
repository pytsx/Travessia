import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const [directory='dist/material-bench',input]=process.argv.slice(2)
const cases=input?JSON.parse(readFileSync(input)):['bark','rock','trail','soil'].map(family=>({id:family,family}))
const script=await build({entryPoints:['tools/material-bench/stage.js'],bundle:true,write:false,format:'iife'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const save=(name,url)=>writeFileSync(join(directory,name+'.png'),Buffer.from(url.split(',')[1],'base64'))
mkdirSync(directory,{recursive:true})
try{
  const page=await browser.newPage({offline:true}),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addScriptTag({content:script.outputFiles[0].text})
  const {image,...micro}=await page.evaluate(()=>stage.micro())
  save('ultra',image)
  const report={micro,results:{}}
  for(const c of cases){
    const {info,images}=await page.evaluate(c=>stage.setup(c),c)
    for(const [key,url] of Object.entries(images))save(c.id+'-map-'+key,url)
    const poses=report.results[c.id]={...info,views:{}}
    for(const shape of ['sphere','plane'])for(const lighting of ['diffuse','raking'])for(const distance of [.35,1,3]){
      for(const mode of distance===1&&lighting==='diffuse'?['full','albedo','color','normal','geometry','displaced','no-ao']:['full']){
        const key=[shape,lighting,distance,mode].join('-')
        if(c.only&&!c.only.includes(key))continue
        const samples=shape==='sphere'&&lighting==='diffuse'&&distance===1&&['full','displaced'].includes(mode)?c.samples??0:0
        const {url,stats}=await page.evaluate(options=>stage.draw(options),{shape,lighting,distance,mode,samples})
        poses.views[key]=stats
        save(c.id+'-'+key,url)
      }
    }
    if(errors.length)throw Error(errors.join('\n'))
    console.log(c.id,info.cold,info.height.sd,info.roughness.sd)
    writeFileSync(join(directory,'report.json'),JSON.stringify(report,null,2))
  }
}finally{await browser.close()}
