// Rebuild the physical collision data whenever the corresponding visual
// catalogue mesh is replaced. UV seams share physical vertices.
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
const asset=new URL('../engine/assets/vegetation.gz',import.meta.url)
const output=new URL('../engine/src/stone-contact-mesh.js',import.meta.url)
const [data,triangles]=JSON.parse(gunzipSync(readFileSync(asset))).stone.lods[0]
const unique=new Map(),vertices=[],remap=[]
for(let i=0;i<data.length;i+=5){
  const v=data.slice(i,i+3),key=v.join(',')
  if(!unique.has(key)){unique.set(key,vertices.length/3);vertices.push(...v)}
  remap.push(unique.get(key))
}
const indices=triangles.map(i=>remap[i])
const rows=(arr,n)=>{
  const out=[]
  for(let i=0;i<arr.length;i+=n)out.push(arr.slice(i,i+n).join(',')+',')
  return out.join('\n')
}
const source='// Generated from engine/assets/vegetation.gz, stone LOD0; UV seam vertices welded.\n// Keep this data synchronized with the visible mesh (verified by asset test).\n'+
  'export const rockContactVertices=Object.freeze([\n'+rows(vertices,18)+'\n])\n'+
  'export const rockContactIndices=Object.freeze([\n'+rows(indices,36)+'\n])\n'
writeFileSync(output,source)
