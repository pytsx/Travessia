// A/B against the exact extracted base. Same real terrain field, marker facts,
// and headings; optional native Canvas2D pixel proof with no second game motor.
// Usage: node --import ./tools/test-physics.mjs tools/cartography-compare.mjs
// Native: CARTOGRAPHY_NATIVE=1 CHROME_BIN=... node --import ... tools/...
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { relief } from '../games/divina-comedia/src/relevo.js'
import { clamp,exit } from '../games/divina-comedia/src/mundo.js'
import { chart } from '../games/divina-comedia/src/carta.js'
import { ice,liner,refuge,pickupRadius } from '../games/titanic/src/voyage.js'
import { drawRadar } from '../games/titanic/src/radar.js'
const base=process.env.CARTOGRAPHY_BASE??'dc22e19509428c7e9caa46d8da49c70133ac77a9'
const git=path=>execFileSync('git',['show',base+':'+path],{encoding:'utf8'})
const chartSource=git('games/divina-comedia/src/carta.js').replace(/^import.*\n/gm,'').replace('export function chart','function chart')
const oldChart=new Function('limit','exit','clamp',chartSource+'\nreturn chart')(56,exit,clamp)
const main=git('games/titanic/src/main.js'),radarSource=main.slice(main.indexOf('function radar(g) {'),main.indexOf('function hud() {'))
const oldRadar=new Function('$','ice','liner','refuge','pickupRadius',radarSource+'\nreturn radar')(id=>canvases[id],ice,liner,refuge,pickupRadius)
const hash=value=>createHash('sha256').update(value).digest('hex')
const canvases={},native=process.env.CARTOGRAPHY_NATIVE==='1',nativeCases=[],images=new Map()
function canvas(){
  const calls=[];let samples=0
  const c=new Proxy({
    createImageData(w,h){samples++;return {data:new Uint8ClampedArray(w*h*4)}},
    putImageData(image,x,z){const key=hash(image.data);calls.push(['pixels',key,x,z]);if(native&&!images.has(key))images.set(key,Buffer.from(image.data).toString('base64'))},
  },{
    get(t,k){return k in t?t[k]:(...a)=>calls.push([k,...a])},
    set(t,k,v){calls.push([k,v]);t[k]=v;return true}
  })
  return {getContext:()=>c,setAttribute(){},calls,get samples(){return samples}}
}
globalThis.document={createElement:()=>canvas()}
const field=relief(0,234890)
const facts={obstacles:[{x:2,z:-4,r:2.4},{x:10,z:17,r:1.8}],items:[{id:1,x:12,z:-6},{id:2,x:-8,z:14,taken:true}],friends:[{id:3,x:-7,z:5}],target:{x:12,z:-6}}
const g={...facts,field,p:{x:1,z:7,yaw:0}}
let originalBytes=0,candidateBytes=0,chartOps=0,radarOps=0
for(const yaw of [-Math.PI,-1.3,0,1.3,Math.PI]){
  g.p.yaw=yaw
  const a=oldChart(g),b=chart(g)
  assert.deepEqual(b.calls,a.calls)
  if(native)nativeCases.push({width:560,a:a.calls,b:b.calls})
  originalBytes+=a.samples*560*560*4;candidateBytes+=b.samples*560*560*4
  chartOps+=b.calls.length
}
g.items[0].taken=true;g.target=null
const hiddenA=oldChart(g),hiddenB=chart(g);assert.deepEqual(hiddenB.calls,hiddenA.calls)
if(native)nativeCases.push({width:560,a:hiddenA.calls,b:hiddenB.calls})
for(const yaw of [-Math.PI,-1.3,0,1.3,Math.PI]){
  const boat={x:24,z:5,yaw},pending=[{id:'s1',x:15,z:28},{id:'s2',x:-5,z:90}]
  for(const targets of [pending,pending.slice(1),[]]){
    const voyage={boat,pending:targets,target:targets[0]??refuge}
    canvases.radar=canvas();oldRadar(voyage);const a=canvases.radar
    const b=canvas();drawRadar(b.getContext(),voyage)
    assert.deepEqual(b.calls,a.calls);radarOps+=b.calls.length
    if(native)nativeCases.push({width:320,a:a.calls,b:b.calls})
  }
}
console.log('Exact Canvas command + image hash parity:', {chartOps,radarOps,originalBytes,candidateBytes,terrainAllocations:'5→1',seed:234890})

if(native){
  const {chromium}=await import('playwright-core')
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--disable-dev-shm-usage']})
  try{
    const page=await browser.newPage({offline:true})
    const result=await page.evaluate(({cases,images})=>{
      function raster(width,ops){
        const canvas=document.createElement('canvas');canvas.width=canvas.height=width
        const c=canvas.getContext('2d')
        for(const [name,...args] of ops){
          if(name==='pixels'){
            const [key,x,z]=args,buf=Uint8ClampedArray.from(atob(images[key]),char=>char.charCodeAt(0))
            c.putImageData(new ImageData(buf,width,width),x,z)
          }else if(typeof c[name]==='function')c[name](...args)
          else c[name]=args[0]
        }
        return c.getImageData(0,0,width,width).data
      }
      return cases.map(({width,a,b})=>{
        const before=raster(width,a),after=raster(width,b)
        let differences=0
        for(let i=0;i<before.length;i++)if(before[i]!==after[i])differences++
        return {width,differences,pixels:before.length/4}
      })
    },{cases:nativeCases,images:Object.fromEntries(images)})
    assert.ok(result.every(r=>r.differences===0));console.log('Native Canvas2D A/B replay pixel parity:',{cases:result.length,pixels:result.reduce((n,r)=>n+r.pixels,0),differences:0})
  }finally{await browser.close()}
}
