import {build} from 'esbuild'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
const {outputFiles:[bundle]}=await build({entryPoints:['tools/composed-architecture/view.js'],bundle:true,minify:true,write:false,target:'es2022',format:'esm',loader:{'.webp':'dataurl','.gz':'binary'},define:{__TEST__:'false'}})
const licenses=['node_modules/three/LICENSE','engine/licenses/PolyHaven-Terrain.txt','engine/licenses/Vegetation-PolyHaven.txt','engine/licenses/Rapier.txt'].map(p=>readFileSync(p,'utf8')).join('\n\n')
const page=readFileSync('tools/composed-architecture/shell.html','utf8').replace('<!--licenses-->',()=>licenses.replaceAll('&','&amp;').replaceAll('<','&lt;')).replace('<!--bundle-->',()=>'<script type="module">'+bundle.text.replace(/<\/script/gi,'<\\/script')+'</script>')
mkdirSync('dist',{recursive:true});writeFileSync('dist/Travessia-Refugio.html',page);console.log('Travessia-Refugio.html',Buffer.byteLength(page))
