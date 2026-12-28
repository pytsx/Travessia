// Invoke in a clean worktree of main. Writes test harness/build only under dist.
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const here=fileURLToPath(new URL('.',import.meta.url))
const file=name=>JSON.stringify(pathToFileURL(resolve(here,name)).href)
mkdirSync('dist',{recursive:true})
const entry='dist/lab-build.mjs'
const edit=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,()=>b)}
let build=read('tools/build.mjs','utf8').replaceAll("from './","from '../tools/")
const plugins=[
  'import {instrument} from '+file('instrument.mjs'),
  'import {basename} from "node:path"',
  'const probe={name:"lab",setup(b){',
  'b.onLoad({filter:/[\\\\/]articulation[\\\\/](dynamics|response)\\.js$/},a=>({contents:instrument(basename(a.path),read(a.path,"utf8")),loader:"js"}))',
  'b.onResolve({filter:/^\\.\\/(torque-probe\\.mjs|centroidal\\.js)$/},a=>({path:a.path,namespace:"lab"}))',
  'b.onLoad({filter:/.*/,namespace:"lab"},a=>({contents:a.path.endsWith(".mjs")?read(new URL('+file('probe.mjs')+'),"utf8"):read(new URL('+file('../../engine/src/articulation/centroidal.js')+'),"utf8"),resolveDir:process.cwd()+"/engine/src/articulation",loader:"js"}))',
  '}}'
].join('\n')
write(entry,plugins+'\n'+edit(build,'plugins: [...plugins,','plugins: [probe,...plugins,'))
let test=read('games/divina-comedia/tests/dizimo-brasa-browser.mjs','utf8').replaceAll('\r\n','\n').replace('../../../tools/','../tools/').replace('../src/memoria.js','../games/divina-comedia/src/memoria.js')
test=edit(test,'  page.setDefaultTimeout(120000)',[
  '  page.setDefaultTimeout(120000)',
  '  await page.exposeFunction("hq",input=>solve(input))',
  '  await page.addInitScript(mode=>{',
  '    window.rows=[]',
  '    window.__torqueLab={mode,browser:true,detail:true,record(row){row.t=window.labTick;rows.push(row);return false},',
  '      solve(data){const a=this.ready;if(!a||a.key!==JSON.stringify(data))throw Error("Different pre-step inputs");this.ready=null;return a.output}}',
  '  },process.env.MODE)'
].join('\n'))
test=edit(test,'const sample=await page.evaluate(i=>','const sample=await page.evaluate(async i=>')
test=edit(test,'      g.tick(1/60,{})\n      const receipt=',[
  '      window.labTick=i*20+j',
  '      g.tick(1/60,{})',
  '      const meter=window.__torqueLab',
  '      if(meter.pending){',
  '        meter.ready={key:JSON.stringify(meter.pending),output:await window.hq(meter.pending)}',
  '        meter.pending=null',
  '      }',
  '      const receipt='
].join('\n'))
test=edit(test,'  report[label]=','  writeFileSync(join(out,"loads.json"),JSON.stringify(await page.evaluate(()=>window.rows)))\n  report[label]=')
test=edit(test,'}finally{await browser.close()}','}finally{worker?.kill();await browser.close()}')
// Optional extra frames in a separate pass. Never used as measurements.
if(process.argv.includes('--movie')){
 test=edit(test,'      const receipt=g.dizimoPilot?.receipt',[
   '      if(window.labTick<400 && (window.labTick+1)%4===0){',
   '        v.draw(1/60,null)',
   '        await window.saveFrame(window.labTick,document.querySelector("#world").toDataURL("image/jpeg",.94))',
   '      }',
   '      const receipt=g.dizimoPilot?.receipt'
 ].join('\n'))
 test=edit(test,'  page.setDefaultTimeout(120000)',[
   '  await page.exposeFunction("saveFrame",(tick,data)=>writeFileSync(join(out,"v"+String((tick+1)/4).padStart(3,"0")+".jpg"),Buffer.from(data.split(",")[1],"base64")))',
   '  page.setDefaultTimeout(120000)'
 ].join('\n'))
}
const driver=[
  'import {spawn} from "node:child_process"',
  'import {createInterface} from "node:readline"',
  'const worker=process.env.MODE==="qp"?spawn(process.env.ROBOT_PY,['+JSON.stringify(resolve(here,'solver.py'))+'],{stdio:["pipe","pipe","inherit"]}):null',
  'const lines=worker&&createInterface({input:worker.stdout})[Symbol.asyncIterator]()',
  'async function solve(input){worker.stdin.write(JSON.stringify(input)+"\\n");return JSON.parse((await lines.next()).value)}'
].join('\n')
write(process.argv.includes('--movie')?'dist/lab-movie.mjs':'dist/lab-game.mjs',driver+'\n'+test)
if(process.argv.includes('--build')){
  const result=spawnSync(process.execPath,[entry,'--test','--voice-fixture','divina-comedia'],{stdio:'inherit'})
  assert.equal(result.status,0)
}
