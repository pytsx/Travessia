import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const [variant='a',list='social,impulse,recovery,force,balance,posture,load',rig='man']=process.argv.slice(2)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:120000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
try{
 const page=await browser.newPage({offline:true,viewport:{width:1440,height:860}})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID/.test(m.text()))errors.push(m.text())})
 await page.goto(pathToFileURL('dist/test-studio.html').href+'?view=body')
 await page.waitForFunction(()=>document.querySelector('#screen')?.proof,null,{timeout:120000})
 const canvas=page.locator('#screen')
 await page.selectOption('#model',rig)
 for(const name of list.split(',')){
  const out='dist/motion/'+rig+'/'+name+'/'+variant
  await mkdir(out,{recursive:true})
  const key=name==='close'||name==='left'?'social':name
  const physical=['impulse','recovery'].includes(key)
  await canvas.evaluate((el,view)=>{el.reviewView=view;el.style.width='1000px'},physical?'floor':name==='close'?'close':'front')
  await page.selectOption('#preset',key)
  if(name==='left'){
    const doc=JSON.parse(await page.inputValue('#json'))
    for(const step of doc.steps){step.side='l';step.intensity=.7}
    await page.fill('#json',JSON.stringify(doc))
    await page.click('#apply')
  }
  const version=page.locator('#body-editor-version')
  await version.selectOption(variant==='b'?'observed':'classic')
  const actual=JSON.parse(await page.inputValue('#json'))
  assert.equal(actual.style,variant==='b'?'observed':undefined)
  const duration=+await page.locator('#cursor').getAttribute('max')
  assert.ok(duration>0)
  const fps=30,frames=Math.round(Math.min(duration,key==='recovery'?8.6:12)*fps),rows=[]
  for(let i=0;i<frames;i++){
   const f=await canvas.evaluate((el,t)=>{
    el.advanceBody(Math.max(0,t-el.proof.elapsed))
    return {image:el.toDataURL('image/jpeg',.93).split(',')[1],time:el.proof.elapsed,state:el.proof.articulation,action:el.proof.rows[0]?.action}
   },(i+1)/fps)
   const {image,...metrics}=f
   assert.ok(Math.abs(f.time-(i+1)/fps)<.034)
   await writeFile(out+'/'+String(i).padStart(4,'0')+'.jpg',Buffer.from(image,'base64'))
   rows.push(metrics)
  }
  await writeFile(out+'/samples.json',JSON.stringify(rows))
  console.log(rig,name,variant,frames,rows.at(-1).time)
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
