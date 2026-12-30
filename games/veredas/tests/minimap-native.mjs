import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {landscape,riverWetAt,water} from '../src/land.js'
import {pressControl} from './input.mjs'
const html=resolve(process.env.MINIMAP_HTML??'dist/test-veredas.html'),out=resolve(process.env.MINIMAP_PROOF??'dist/veredas-minimap-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await browser.newPage({viewport:{width:1366,height:768},offline:true});p.setDefaultTimeout(90000)
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 const land=landscape(4172,'regional-v1'),palette=[[228,198,147,255],[149,173,105,255],[115,121,101,255],[54,141,153,255]],result=[]
 async function receipt(label){
  await p.waitForFunction(()=>!document.querySelector('#minimap').hidden)
  const before=await p.evaluate(()=>veredas.state().tick)
  await p.waitForFunction(t=>veredas.state().tick>=t+31,before,{polling:100})
  const r=await p.evaluate(()=>{
   const {player,tick}=veredas.state(),canvas=document.querySelector('#miniChart'),ctx=canvas.getContext('2d'),box=document.querySelector('#minimap').getBoundingClientRect()
   const pixels=[];for(let j=0;j<40;j++)for(let i=0;i<60;i++)pixels.push(Array.from(ctx.getImageData(i*4+2,j*4+2,1,1).data))
   return {player,tick,pixels,box:{x:box.x,y:box.y,right:box.right,bottom:box.bottom}}
  })
  const ox=Math.round(r.player.x)-30,oz=Math.round(r.player.z)-20
  let exact=0,wet=0,dry=0,falseRiver=0
  for(let j=0;j<40;j++)for(let i=0;i<60;i++){
   const x=ox+i,z=oz+j,y=land.heightAt(x,z),river=riverWetAt(land,x,z,y),pixel=r.pixels[j*60+i],expected=palette[river?3:land.materialAt(x,z)]
   if(!river&&pixel.every((v,k)=>v===palette[3][k]))falseRiver++
   if(pixel.every((v,k)=>v===expected[k])){exact++;if(river)wet++;else if(y<water)dry++}
  }
  assert.equal(falseRiver,0,'mini map must not invent water in a lowland')
  assert(exact>2200&&wet>20&&dry>20,'native terrain pixels must dominate the chart')
  assert(r.box.x>=0&&r.box.y>=0&&r.box.right<=1366&&r.box.bottom<=768)
  await p.screenshot({path:out+'/'+label+'.png'});result.push({label,player:r.player,tick:r.tick,exact,wet,dry,falseRiver})
 }
 await p.goto(pathToFileURL(html).href+'?seed=4172')
 await p.waitForFunction(()=>window.veredas?.state().player.grounded)
 await receipt('initial')
 await pressControl(p,'#minimap',90000)
 await p.waitForFunction(()=>!document.querySelector('#map').hidden&&document.querySelector('#minimap').hidden)
 await p.screenshot({path:out+'/detailed.png'})
 await p.keyboard.press('m');await p.waitForFunction(()=>document.querySelector('#map').hidden&&!document.querySelector('#minimap').hidden)
 await p.keyboard.press('i');await p.waitForFunction(()=>!document.querySelector('#pack').hidden&&document.querySelector('#minimap').hidden)
 await p.keyboard.press('Escape');await p.waitForFunction(()=>document.querySelector('#pack').hidden&&!document.querySelector('#minimap').hidden)
 const origin=await p.evaluate(()=>veredas.state().player)
 await p.keyboard.down('d')
 try{await p.waitForFunction(o=>{const q=veredas.state().player;return Math.hypot(q.x-o.x,q.z-o.z)>1.2},origin,{polling:100})}finally{await p.keyboard.up('d')}
 await receipt('after-walk')
 assert(Math.hypot(result[1].player.x-result[0].player.x,result[1].player.z-result[0].player.z)>1)
 assert.deepEqual(errors,[]);await writeFile(out+'/receipt.json',JSON.stringify(result,null,2));console.log(result)
}finally{await browser.close()}

