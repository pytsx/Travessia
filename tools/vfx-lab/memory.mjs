import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const code = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import {Scene,Vector3,WebGLRenderer,PerspectiveCamera} from 'three'
import {createVfx,compileVfx} from '@travessia/engine/vfx'
import {family} from './games/divina-comedia/experiments/vfx/palette.js'
window.measure=()=>{
 const renderer=new WebGLRenderer()
 renderer.setSize(320,180)
 const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
 const device=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
 const scene=new Scene(),cam=new PerspectiveCamera(60,16/9,.04,100)
 cam.position.set(0,1,6);cam.lookAt(0,0,0)
 const info=()=>({...renderer.info.memory,programs:renderer.info.programs.length,objects:scene.children.length})
 function render(){renderer.render(scene,cam);gl.finish()}
 render()
 const before=info(),rows=[]
 const doc=family('fire',true).recipes
 const hit=compileVfx(doc.impact),frost=compileVfx(family('ice',true).recipes.charge)
 for(let i=0;i<4;i++){
  const fx=createVfx(scene,{height:()=>0,particles:2048,effects:48,instances:512,segments:4096})
  const handles=[]
  for(let j=0;j<48;j++){
   const p=new Vector3((j%8-4)*.5,.3,-(j%6)*.7)
   handles.push(fx.play(j%2?hit:frost,{position:p,seed:j,sockets:{ground:p,l:p,r:p}}))
  }
  const times=[],cpu=[],heapBefore=performance.memory?.usedJSHeapSize
  for(let tick=0;tick<12;tick++){
   let start=performance.now();fx.update(1/60,cam.position);cpu.push(performance.now()-start)
   start=performance.now();render();times.push(performance.now()-start)
  }
  const active={...info(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,stats:{...fx.stats}}
  fx.freeze();fx.update(.25);fx.freeze(false);fx.stopMany(handles)
  const empty={...fx.stats}
  fx.dispose();render()
  rows.push({active,empty,after:info(),cpuMs:cpu,renderAndWaitMs:times,heapBefore,heapAfter:performance.memory?.usedJSHeapSize,glError:gl.getError()})
 }
 renderer.dispose()
 return {device,before,rows}
}
`,
  },
  bundle: true,
  minify: true,
  write: false,
})
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-precise-memory-info',
    '--disable-dev-shm-usage',
  ],
})
try {
  const p = await browser.newPage({ offline: true })
  await p.addScriptTag({ content: code.outputFiles[0].text })
  const result = await p.evaluate(() => measure())
  mkdirSync('dist', { recursive: true })
  writeFileSync('dist/vfx-memory.json', JSON.stringify(result, null, 2))
  console.log(result.device, result.before)
  for (const row of result.rows) {
    console.log(row.active.calls, row.active.triangles, row.after)
    assert.deepEqual(row.after, result.before)
    assert.equal(row.empty.effects + row.empty.particles + row.empty.instances + row.empty.segments, 0)
    assert.equal(row.glError, 0)
  }
} finally {
  await browser.close()
}
