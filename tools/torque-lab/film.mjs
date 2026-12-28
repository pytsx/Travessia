import {instrument} from './instrument.mjs'
import {dirname,basename} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
const workers=[0,1].map(k=>spawn(process.env.ROBOT_PY,['tools/torque-lab/solver.py'],{stdio:['pipe','pipe','inherit'],env:{...process.env,SOLE_TASK:String(k)}}))
const responses=workers.map(worker=>createInterface({input:worker.stdout})[Symbol.asyncIterator]())
import { chromium } from 'playwright-core'
import {writeFileSync as write,readFileSync as read,mkdirSync,existsSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {actorMeshes} from '../optimize-actors.mjs'
import {build} from 'esbuild'
const hook={name:'meter',setup(b){
 b.onLoad({filter:/[\\/]articulation[\\/](intent|dynamics|response)\.js$/},a=>({
   contents:instrument(basename(a.path),read(a.path,'utf8'),'../../../tools/torque-lab/probe.mjs'),loader:'js',resolveDir:dirname(a.path)}))
 b.onLoad({filter:/body-stage\.js$/},args=>({contents:read(args.path,'utf8').replace('renderer.render(scene,far)','renderer.render(scene,far);globalThis.snapshot(renderer,scene,far,physical)'),loader:'js'}))}}
const {outputFiles}=await build({entryPoints:['tools/torque-lab/stage.mjs'],bundle:true,format:'esm',define:{__TEST__:'false'},write:false,plugins:[hook,actorMeshes],loader:{'.gz':'binary','.webp':'dataurl'},minify:true})
write('dist/meter.html','<html><meta charset="utf-8"><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script></html>')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const p=await browser.newPage({offline:true,viewport:{width:1460,height:900}})
p.on('pageerror',e=>console.error(e.message))
try{
await p.exposeFunction('hq',async(input,i)=>{const worker=workers[i],lines=responses[i];worker.stdin.write(JSON.stringify(input)+'\n');return JSON.parse((await lines.next()).value)})
await p.goto(pathToFileURL('dist/meter.html').href)
await p.waitForFunction(()=>globalThis.draw!=null,undefined,{timeout:50000})
let n=0
mkdirSync('dist/ab-final',{recursive:true})
let rows=[]
const takes=[
 ['current','flat',37,180,'01    O pé esquerdo recua','37 N·s para trás  /  plano  /  mesma câmera e mesmo impacto',9,147,3,1],
 ['current','flat',37,180,'01    Contato e descarga','O pé esquerdo perde carga por 13 ticks. Observe o calcanhar.',34,102,1,1],
 ['native','flat',37,180,'02    Duas respostas do Rapier','37 N·s para trás  /  controle articular e transferência entre os pés',30,258,3,1],
 ['current','flat',37,0,'03    Mesmo impulso para a frente','37 N·s  /  sem a tarefa da sola  /  retorno com arrasto',9,141,3,0],
 ['current','flat',37,0,'03    O pé roça o chão','A descarga completa dura somente um tick. O pé direito arrasta.',34,103,1,0],
 ['current','flat',37,0,'04    A correção tem um custo','37 N·s  /  ao incluir a tarefa da sola, a queda reaparece',9,174,3,1],
 ['current','steps',37,0,'05    Apoio assimétrico','37 N·s  /  dois degraus  /  o piloto físico perde o equilíbrio',26,278,3,0],
 ['current','steps',37,0,'05    Limite do piloto','Mesma câmera nos dois lados  /  apoio após a perda de equilíbrio',115,222,1,0]
]
for(const [mode,terrain,force,angle,name,sub,a,b,delta,kind] of takes){
 await p.evaluate(v=>prepare(...v),[mode,terrain,force,angle,name,sub,kind])
 for(let t=a;t<=b;t+=delta){
   const r=await p.evaluate(([t,s])=>draw(t,s),[t,delta===1])
   write('dist/ab-final/f'+String(n++).padStart(4,'0')+'.jpg',Buffer.from(r.data,'base64'))
   rows.push({t,name,slow:delta===1,states:r.states})
   if(n%30===1)console.log(n,t,name)
 }
 write('dist/ab-final/states.json',JSON.stringify(rows))
}
}finally{for(const w of workers)w.kill();await browser.close()}
