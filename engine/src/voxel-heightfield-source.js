// Bounded, declarative base data for an optional heightfield-to-volume
// import. No generator callback is stored/executed by a saved recipe.
// World source coordinates are explicit; the existing voxel local space
// remains centered XZ, bottom Y=0.
const chunkCells=8,unit=256,maxAxisChunks=8,maxWorldChunks=512
const own=(o,k)=>Object.hasOwn(o,k),plain=o=>!!o&&Object.getPrototypeOf(o)===Object.prototype
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.getOwnPropertyDescriptor(o,k)?.enumerable&&own(Object.getOwnPropertyDescriptor(o,k),'value'))
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b
const num=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
function dense(array,n,check){
 return Array.isArray(array)&&array.length===n&&Reflect.ownKeys(array).length===n+1&&
   Array.from({length:n},(_,i)=>Object.getOwnPropertyDescriptor(array,String(i))).every((d,i)=>d?.enumerable&&own(d,'value')&&check(d.value,i))
}
function dimensions(chunks,cellSize,origin,paletteSize,deepMaterial){
 if(!dense(chunks,3,v=>int(v,1,maxAxisChunks))||chunks.reduce((a,b)=>a*b,1)>maxWorldChunks||
  !num(cellSize,.5,2)||!dense(origin,3,v=>num(v,-1000000,1000000))||
  !int(paletteSize,2,4)||!int(deepMaterial,0,paletteSize-1))throw RangeError('Invalid voxel heightfield extent/palette')
 return chunks.map(n=>n*chunkCells)
}
export function voxelHeightfieldSource(input){
 if(!exact(input,['version','origin','cellSize','chunks','heightsQ','surfaceMaterials','deepMaterial','paletteSize'])||input.version!==1)
  throw RangeError('Invalid voxel heightfield source')
 const {origin,cellSize,chunks,heightsQ,surfaceMaterials,deepMaterial,paletteSize}=input
 const [nx,ny,nz]=dimensions(chunks,cellSize,origin,paletteSize,deepMaterial),count=(nx+1)*(nz+1)
 if(!dense(heightsQ,count,v=>int(v,unit,(ny-1)*unit))||!dense(surfaceMaterials,count,v=>int(v,0,paletteSize-1)))
  throw RangeError('Invalid voxel heightfield samples')
 return Object.freeze({version:1,origin:Object.freeze([...origin]),cellSize,chunks:Object.freeze([...chunks]),
  heightsQ:Object.freeze([...heightsQ]),surfaceMaterials:Object.freeze([...surfaceMaterials]),deepMaterial,paletteSize})
}
// Explicit trusted local authoring call only. Bake exact source coordinates;
// heights are quantized by at most cellSize/512 metres. Persist plain values.
export function bakeVoxelHeightfieldSource({origin,cellSize,chunks,heightAt,materialAt,deepMaterial,paletteSize}={}){
 const [nx,ny,nz]=dimensions(chunks,cellSize,origin,paletteSize,deepMaterial)
 if(typeof heightAt!=='function'||typeof materialAt!=='function')throw TypeError('Voxel heightfield bake requires source ports')
 const heightsQ=[],surfaceMaterials=[]
 for(let z=0;z<=nz;z++)for(let x=0;x<=nx;x++){
  const sx=origin[0]+x*cellSize,sz=origin[2]+z*cellSize,h=heightAt(sx,sz),m=materialAt(sx,sz)
  const q=Math.round((h-origin[1])/cellSize*unit)
  if(!Number.isFinite(h)||!int(q,unit,(ny-1)*unit)||!int(m,0,paletteSize-1))throw RangeError('Source outside bounded voxel envelope')
  heightsQ.push(q);surfaceMaterials.push(m)
 }
 return voxelHeightfieldSource({version:1,origin,cellSize,chunks,heightsQ,surfaceMaterials,deepMaterial,paletteSize})
}
// Compile once per field, never revalidate the descriptor for every native
// sample. The caller continues to own protected exterior and editable domain.
export function compileVoxelHeightfieldSource(input){
 const source=voxelHeightfieldSource(input),[nx,ny,nz]=source.chunks.map(n=>n*chunkCells)
 return Object.freeze({source,sample(x,y,z){
  if(!int(x,0,nx)||!int(y,0,ny)||!int(z,0,nz))throw RangeError('Voxel heightfield sample outside lattice')
  const index=z*(nx+1)+x,d=source.heightsQ[index]-y*unit
  return [Math.max(-32767,Math.min(32767,d||-1)),d<1.5*unit?source.surfaceMaterials[index]:source.deepMaterial]
 }})
}
export function voxelSourceTransform(input){
 const source=voxelHeightfieldSource(input),[nx,,nz]=source.chunks.map(n=>n*chunkCells)
 const center=[source.origin[0]+nx*source.cellSize/2,source.origin[1],source.origin[2]+nz*source.cellSize/2]
 const point=p=>{if(!dense(p,3,n=>Number.isFinite(n)))throw RangeError('Invalid voxel source coordinate');return p}
 return Object.freeze({source,center:Object.freeze(center),
  toVoxel:p=>Object.freeze(point(p).map((v,i)=>v-center[i])),
  toSource:p=>Object.freeze(point(p).map((v,i)=>v+center[i]))})
}
