import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {actorMeshes} from './optimize-actors.mjs'
import {configure,assertResearchReleaseFence} from '../games/divina-comedia/build.mjs'
import {landmarkProfile} from '../games/divina-comedia/src/landmark-profile.js'
import {importScore} from './adventure-profile.mjs'
import * as source from '../games/divina-comedia/src/adventure-content.js'
const root='games/divina-comedia'
export const template=importScore()
const content='const production=JSON.parse(document.getElementById("adventure-data").textContent);export {production};export const {'+
 Object.keys(source).filter(k=>k!=='production').join(',')+'}=production'
const bind={name:'authored-campaign-input',setup(b){
 b.onLoad({filter:/\/adventure-content\.js$/},()=>({contents:content,loader:'js'}))
 b.onLoad({filter:/\/games\/divina-comedia\/game\.js$/},()=>({contents:"import {defineGame} from '@travessia/engine';import {production} from './src/adventure-content.js';export const gameSpec=defineGame(production.spec)",loader:'js'}))
}}
const flags=Object.fromEntries(['TEST','MOTOR_TRAINING_PREVIEW','RESEARCH_PREVIEW','VOXEL_PREVIEW','MATERIAL_PLAYGROUND','VOXEL_SUITE','VOXEL_STREAMED_PREVIEW','VOXEL_SELVA_PREVIEW','VOXEL_SELVA_FINE_PREVIEW','VOXEL_SELVA_NATURAL_PREVIEW','VOXEL_SELVA_STREAMED_NATURAL_PREVIEW','VOXEL_SELVA_BLEND_PREVIEW','VOXEL_SELVA_BLEND_PERSISTENCE_PREVIEW','VOXEL_SELVA_STREAMED_FAR_PREVIEW','WATER_PREVIEW','WATER_NETWORK','WATER_CULTIVATION'].map(k=>['__'+k+'__','false']))
async function bundle(file,{reference=false,plugins=[],...options}={}){
 const out=await build({...(file?{entryPoints:[file]}:{}),bundle:true,write:false,minify:true,target:'es2022',metafile:true,...options,plugins:[...reference?[]:[bind],...plugins,actorMeshes]})
 if(!file&&options.define?.__TEST__!=="true"){
   const retained=assertResearchReleaseFence(out.metafile)
   if([...retained].some(f=>f.startsWith('studio/')))throw Error('Editor no jogo.')
   if(!retained.has(root+'/src/jogo.js')||!retained.has(root+'/src/render.js'))throw Error('Dono da simulação ausente')
 }
 return out.outputFiles[0].text
}
export async function adventureAssets({test=false,reference=false}={}){
 const {head,notes,...options}=await configure({bundle,root})
 // One source-compiled set of modules with two clients. No original HTML is
 // read, no game template or JS is ever accepted from a project.
 const library=await bundle(null,{...options,stdin:{contents:`
   export {Game} from './jogo.js'
   export {View} from './render.js'
   export {atlas} from './arte.js'
   export {fresh} from './memoria.js'
   export {prepare} from '@travessia/engine'
   export {layout} from './mundo.js'
   export {Vector3} from '@travessia/engine/three'
   export const play=()=>import('./main.js')
 `,resolveDir:process.cwd()+'/'+root+'/src'},format:'iife',globalName:'Adventure',reference,define:{...flags,__TEST__:String(test)}})
 if(!reference&&(library.includes('Há três feras entre você')||library.includes('Há duas vozes a bordo')))throw Error('Texto de referência no código')
 const css=await bundle(root+'/src/game.css',{loader:{'.woff2':'dataurl','.webp':'dataurl'}})
 const markup=readFileSync(root+'/src/index.html','utf8').split('<body>')[1].split('<template id="licenses">')[0]
   .replace('<h1>Divina<br>Comédia</h1>','<h1></h1>').replace('O nome que voltou','')
 const encoded=(id,x)=>'<script type="application/octet-stream" id="'+id+'">'+gzipSync(x,{level:3}).toString('base64')+'</script>'
 return encoded('adv-code',library)+encoded('adv-resources',JSON.stringify({css,markup,head,notes}))+
   '<script type="application/json" id="adv-actions">'+JSON.stringify(landmarkProfile)+'</script>'+
   '<script type="application/json" id="adv-template">'+JSON.stringify(template).replaceAll('<','\\u003c')+'</script>'
}
if(process.argv[1]?.endsWith('/adventure-build.mjs')){
 writeFileSync('dist/score.json',JSON.stringify(template,null,2))
 writeFileSync('dist/adv.components',await adventureAssets())
}
