import { build } from 'esbuild'
import { Group } from 'three'
const {outputFiles:[out]}=await build({entryPoints:['engine/src/humans.js'],bundle:true,loader:{'.gz':'binary','.webp':'empty'},write:false,platform:'node',format:'esm'})
export const humans=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
export const data=await humans.actors()
export function actor(model='man'){
 const parent=new Group(),rig=humans.humanRig(parent,data[model])
 return {rig,parent,clips:data.clips}
}
