import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
import {actorMeshes} from './optimize-actors.mjs'

// Explicit compile fence: only the same shared scene host and game runtime
// may be packaged. Author-only ports and browser editor controls must be absent.
export async function publishedGameBundle(testing=false){
 const built=await build({entryPoints:['studio/published-entry.js'],bundle:true,
   define:{__TEST__:JSON.stringify(testing),__PUBLISHED_RUNTIME__:'true'},minify:true,write:false,
   metafile:true,loader:{'.gz':'binary','.webp':'dataurl'},plugins:[actorMeshes],target:'es2022'})
 const inputs=Object.entries(Object.values(built.metafile.outputs)[0].inputs).filter(([,v])=>v.bytesInOutput>0)
 const forbidden=inputs.filter(([path])=>
  /^(studio\/(workspace\/|motor\/|training\/|main\.js$|lab-editor-ports\.js$|history\.js$|authoring\/panels\.js$|vfx\/preview\.js$|.*-panel(-ui)?\.js$)|engine\/src\/articulation\/research-v1\/|node_modules\/three\/examples\/jsm\/controls\/(OrbitControls|TransformControls))/.test(path)&&
  !path.endsWith('/navigation-panel.js')&&!path.endsWith('/audio-panel.js'))
 if(forbidden.length)throw Error('Autoria empacotada no jogo: '+forbidden.map(([path])=>path).join(', '))
 const style=readFileSync('studio/published-game.css','utf8')+
  readFileSync('studio/lab.css','utf8').split('/* Authored player overlay')[1].replace(/^.*?\*\//s,'')
 return {style,runtime:built.outputFiles[0].text,inputs,bytes:built.outputFiles[0].contents.length}
}
