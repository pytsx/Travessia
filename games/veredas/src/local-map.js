import {riverWetAt,riverSurfaceAt,region} from './land.js'

const palette=['#e4c693','#95ad69','#737965','#368d99']
const rgb=[[228,198,147],[149,173,105],[115,121,101],[54,141,153]]
export function terrainMapTile(land,x,z,authority=null){
 const actual=authority?.sample(x,z)
 return actual??(riverWetAt(land,x,z,land.heightAt(x,z))?3:land.materialAt(x,z))
}

// A bounded *rest-level* water overview, not a wave-by-wave simulation.
// Only resident native triangles can establish an edited river margin.
// The unresident overview remains a procedural forecast, never a claim of
// live water. No new material, hydraulic field or native collision query.
export function createMapWaterAuthority(world){
 const land=world?.land
 if(!land||!(world.active instanceof Map)||typeof world.surface!=='function')throw TypeError('Native map water authority')
 const ids=new WeakMap(),cache=new WeakMap(),bounds=new WeakMap();let serial=0
 const native=key=>{const page=world.active.get(key);return page?.lod===0?page.mesh:null}
 const id=mesh=>{if(!mesh)return 0;if(!ids.has(mesh))ids.set(mesh,++serial);return ids.get(mesh)}
 function overlaps(mesh,x,z){
  if(!mesh)return false
  let box=bounds.get(mesh)
  if(!box){box=[Infinity,Infinity,-Infinity,-Infinity];const v=mesh.vertices
   for(let i=0;i<v.length;i+=3){box[0]=Math.min(box[0],v[i]);box[1]=Math.min(box[1],v[i+2]);box[2]=Math.max(box[2],v[i]);box[3]=Math.max(box[3],v[i+2])}
   bounds.set(mesh,box)
  }
  const radius=.013
  return x+radius>=box[0]&&x-radius<=box[2]&&z+radius>=box[1]&&z-radius<=box[3]
 }
 function token(x,z){
  if(riverSurfaceAt(land,x,z)===null)return ''
  const key=region(x,z),primary=native(key)
  if(!primary)return ''
  const [rx,rz]=key.split(',').map(Number),tokens=[id(primary)]
  // The 12 mm native surface cast can see a neighbouring seam. Include
  // only native mesh bounds that can intersect its projected footprint.
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
   if(!i&&!j)continue
   const neighbour=native((rx+i)+','+(rz+j))
   if(overlaps(neighbour,x,z))tokens.push(id(neighbour))
  }
  return tokens.join(',')
 }
 function revision(){
  return [...world.active].filter(([,p])=>p.lod===0).map(([key,p])=>key+':'+id(p.mesh)).sort().join(';')
 }
 function sample(x,z,source=token(x,z)){
  if(!source)return null
  const primary=native(region(x,z))
  if(!primary)return null
  let values=cache.get(primary)
  if(!values){values=new Map();cache.set(primary,values)}
  const key=x+','+z,entry=values.get(key)
  if(entry?.source===source)return entry.tile
  // A bounded cache per live mesh handles the 0.5 m chart at unchanged
  // position. Weak keys release evicted pages; no durable rival terrain.
  if(!values.has(key)&&values.size>=1024)values.delete(values.keys().next().value)
  const hit=world.surface(x,z),tile=Number.isFinite(hit?.y)?(riverWetAt(land,x,z,hit.y)?3:land.materialAt(x,z)):null
  values.set(key,{source,tile})
  return tile
 }
 return Object.freeze({token,revision,sample})
}

// Stable, bounded north-up overview. Reuse the overlapping previous window
// on movement; a distant jump never retains an unbounded tile history.
export function createMiniMapRaster({columns=60,rows=40}={}){
 if(!Number.isInteger(columns)||columns<4||columns>120||!Number.isInteger(rows)||rows<4||rows>80)throw TypeError('Invalid overview dimensions')
 let cached
 return (land,x,z,authority=null)=>{
  const ox=Math.round(x)-Math.floor(columns/2),oz=Math.round(z)-Math.floor(rows/2)
  const revision=authority?.revision()??null,sameAuthority=(cached?.authority??null)===authority
  if(cached?.land===land&&cached.ox===ox&&cached.oz===oz&&sameAuthority&&(cached.revision??null)===revision)return cached
  const tiles=new Uint8Array(columns*rows),tokens=authority?new Array(tiles.length):null,nativeTiles=authority?new Uint8Array(tiles.length):null
  let samples=0
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
   const wx=ox+i,wz=oz+j,oldX=wx-(cached?.ox??0),oldZ=wz-(cached?.oz??0)
   const at=j*columns+i,oldAt=oldZ*columns+oldX,source=authority?.token(wx,wz)??''
   if(tokens)tokens[at]=source
   if(cached?.land===land&&sameAuthority&&oldX>=0&&oldX<columns&&oldZ>=0&&oldZ<rows&&(!tokens||source===cached.tokens[oldAt])){
    tiles[at]=cached.tiles[oldAt];if(nativeTiles)nativeTiles[at]=cached.nativeTiles[oldAt]
   }else{
    const actual=authority?.sample(wx,wz,source)
    if(nativeTiles)nativeTiles[at]=Number(actual!=null)
    tiles[at]=actual??terrainMapTile(land,wx,wz);samples++
   }
  }
  return cached={land,ox,oz,columns,rows,tiles,samples,...(authority?{authority,revision,tokens,nativeTiles}:{})}
 }
}
const percent=n=>Math.round(n*100)+'%'

// Existing full-size map retains its exact sampling, palette, weather label
// and marker coordinates. The compact map uses the same tile authority.
export function paintValleyMap(ctx,{land,sky,player,markers,authority=null}){
 for(let i=0;i<120;i++)for(let j=0;j<80;j++){
  const x=player.x+(i-60)*.5,z=player.z+(j-40)*.5
  ctx.fillStyle=palette[terrainMapTile(land,x,z,authority)]
  ctx.fillRect(i*4,j*4,4,4)
 }
 for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++){
  const w=sky.source.sampleAt(player.x+i*10,player.z+j*10)
  if(w.rain>.02){ctx.fillStyle='#f5f6e9';ctx.font='bold 14px Inter';ctx.fillText('☁ '+percent(w.rain),218+80*i,140+80*j)}
 }
 for(const b of markers){ctx.fillStyle=b.kind?'#5b381b':'#fbe277';ctx.fillRect(235+8*(b.x-player.x),155+8*(b.z-player.z),10,10)}
 ctx.beginPath();ctx.arc(240,160,6,0,7);ctx.fillStyle='#cd402f';ctx.fill()
 ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()
}

export function miniValleyMap(canvas){
 const raster=createMiniMapRaster(),ctx=canvas.getContext('2d')
 let terrain,previous
 return ({land,sky,player,markers,authority=null})=>{
  const data=raster(land,player.x,player.z,authority)
  if(data!==previous){
   terrain??=document.createElement('canvas');terrain.width=data.columns;terrain.height=data.rows
   const pixels=new Uint8ClampedArray(data.tiles.length*4)
   for(let i=0;i<data.tiles.length;i++){const c=rgb[data.tiles[i]];pixels[i*4]=c[0];pixels[i*4+1]=c[1];pixels[i*4+2]=c[2];pixels[i*4+3]=255}
   terrain.getContext('2d').putImageData(new ImageData(pixels,data.columns,data.rows),0,0)
   previous=data
  }
  const sx=canvas.width/data.columns,sz=canvas.height/data.rows
  const point=(x,z)=>[(x-data.ox)*sx,(z-data.oz)*sz]
  ctx.imageSmoothingEnabled=false;ctx.drawImage(terrain,0,0,canvas.width,canvas.height)
  // Small local cloud/rain symbols, no labels covering the river or fields.
  for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++){
   const x=player.x+i*10,z=player.z+j*10,w=sky.source.sampleAt(x,z)
   if(w.rain<=.02)continue
   const [px,pz]=point(x,z);ctx.save();ctx.globalAlpha=.35+.6*Math.min(1,w.rain)
   ctx.beginPath();ctx.arc(px-4,pz,3,0,7);ctx.arc(px,pz-2,4,0,7);ctx.arc(px+4,pz,3,0,7);ctx.fillStyle='#f5f6e9';ctx.fill()
   ctx.strokeStyle='#f0f8ed';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(px-3,pz+4);ctx.lineTo(px-4,pz+7);ctx.moveTo(px+2,pz+4);ctx.lineTo(px+1,pz+7);ctx.stroke();ctx.restore()
  }
  for(const b of markers){const [x,z]=point(b.x,b.z);if(x<0||x>canvas.width||z<0||z>canvas.height)continue
   ctx.fillStyle=b.kind?'#5b381b':'#fbe277';ctx.strokeStyle='#f7eccb';ctx.lineWidth=1.1
   ctx.fillRect(x-2.5,z-2.5,5,5);ctx.strokeRect(x-2.5,z-2.5,5,5)
  }
  const [x,z]=point(player.x,player.z);ctx.save();ctx.translate(x,z)
  ctx.fillStyle='#bb432e';ctx.strokeStyle='#fff7dc';ctx.lineWidth=1.6
  if(Number.isFinite(player.travel)){ctx.rotate(player.travel);ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(5,5);ctx.lineTo(0,3);ctx.lineTo(-5,5);ctx.closePath()}
  else{ctx.beginPath();ctx.arc(0,0,4.5,0,7)}
  ctx.fill();ctx.stroke();ctx.restore()
 }
}
