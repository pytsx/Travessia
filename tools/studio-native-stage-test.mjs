// Private test-only module oracle: no authoring shell/legacy editor or public
// output. Native bodyStage owns the same real Rapier, rig and renderer. Only
// independently replay the authored document when comparing baseline/layer.
import {build} from 'esbuild'
import {actorMeshes} from './optimize-actors.mjs'
import assert from 'node:assert/strict'
let compiled
export async function nativeBodyStageProbe(browser,{width=1000,height=640}={}){
  compiled??=build({stdin:{contents:`
    import {actors} from '@travessia/engine/humans';
    import {prepareCharacters} from '@travessia/engine/character-controller';
    import {bodyStage} from './studio/body-stage.js';
    import {previewRecipe} from './studio/body-preview.js';
    import {fitAnatomy} from './studio/body-inspector.js';
    const [library]=await Promise.all([actors(),prepareCharacters()]);
    const canvas=document.querySelector('canvas'),stage=bodyStage(canvas,library);
    let current;
    globalThis.nativeBodyProof={reset(recipe,model,base,view){canvas.reviewView=view;let spec=previewRecipe(recipe);if(spec.impulse&&!spec.articulation)spec=previewRecipe(fitAnatomy(stage,model,recipe,spec));stage.reset(spec,model,base);current=stage.render();return current},
      advance(delta){stage.advance(delta);current=stage.render();return {row:current,png:canvas.toDataURL(),gl:canvas.getContext('webgl2').getError()}},dispose(){stage.dispose()}};
  `,resolveDir:process.cwd()},format:'esm',bundle:true,minify:true,target:'es2022',write:false,plugins:[actorMeshes],define:{__TEST__:'true'},loader:{'.gz':'binary','.webp':'dataurl'}})
  const {outputFiles:[bundle]}=await compiled
  const page=await browser.newPage({offline:true,viewport:{width:Math.ceil(width),height:Math.ceil(height)}}),errors=[],requests=[]
  page.on('pageerror',error=>errors.push(error.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.setContent(`<body style="margin:0"><canvas style="width:${width}px;height:${height}px;display:block"></canvas></body>`)
  await page.addScriptTag({type:'module',content:bundle.text})
  await page.waitForFunction(()=>!!globalThis.nativeBodyProof,null,{timeout:120000})
  return {page,async reset(recipe,model='man',base=false,view){return page.evaluate(args=>nativeBodyProof.reset(...args),[recipe,model,base,view])},async advance(delta){const r=await page.evaluate(delta=>nativeBodyProof.advance(delta),delta);assert.equal(r.gl,0);return {...r,bytes:Buffer.from(r.png.split(',')[1],'base64')}},async close(){await page.evaluate(()=>nativeBodyProof.dispose());await page.close();assert.deepEqual(errors,[]);assert.deepEqual(requests,[])}}
}
