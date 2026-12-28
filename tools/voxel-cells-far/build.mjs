import {build} from 'esbuild'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {voxelFarEmbedding} from '../../games/divina-comedia/build.mjs'
import {boundaries} from '../boundaries.mjs'
const worker=await voxelFarEmbedding(async(path,options)=>(await build({entryPoints:[path],bundle:true,write:false,minify:true,target:'es2021',...options,plugins:[boundaries('divina-comedia')]})).outputFiles[0].text,true)
const {outputFiles}=await build({entryPoints:['tools/voxel-cells-far/fixture.js'],bundle:true,write:false,format:'iife',target:'es2022',minify:true,legalComments:'inline',define:{__TEST__:'false'},plugins:[worker]})
const notices=await readFile('node_modules/three/LICENSE','utf8')+'\n'+await readFile('engine/licenses/Rapier.txt','utf8')
const html=(await readFile('tools/voxel-cells-far/index.html','utf8')).replace('/*bundle*/',()=>outputFiles[0].text.replace(/<\/script/gi,'<\\/script')).replace('</html>',()=>'<script type="text/plain" id="licenses">'+notices.replaceAll('</script','<\\/script')+'</script></html>')
await mkdir('dist',{recursive:true});await writeFile('dist/test-voxel-cells-far.html',html);console.log('dist/test-voxel-cells-far.html',Buffer.byteLength(html))
