// Read-only cartography from the existing campaign weather facade. The
// weather field and material receiver keep their own clocks and authority.
import {regionalMaterialLimits} from '@travessia/engine/regional-material-state'

const page=112,half=page/2,windMax=2.54
const layers=[
 {id:'rain',label:'Chuva',colors:['#20364a','#34a8bd','#f1db76'],description:'Intensidade local da precipitação, não chance de chover.'},
 {id:'wind',label:'Ventos',colors:['#26414b','#52c5b2','#f4d680'],description:'Setas mostram a direção para onde o ar se move. Intensidade relativa da engine, não km/h.',max:windMax},
 {id:'humidity',label:'Umidade do ar',colors:['#55463d','#6d9d9d','#80e8d3'],description:'Índice de umidade do campo meteorológico.'},
 {id:'cloud',label:'Nuvens',colors:['#26486c','#7297ad','#f3f0dd'],description:'Cobertura calculada pelo Climatempo; não é uma fotografia do céu.'},
 {id:'storm',label:'Tempestade',colors:['#30364c','#8064b4','#f2cb72'],description:'Intensidade regional de tempestade, não a posição exata de um raio.'},
 {id:'fog',label:'Neblina',colors:['#343e49','#87a2b2','#f0eadc'],description:'Intensidade de neblina calculada pelo campo do clima.'},
 {id:'pressure',label:'Pressão',colors:['#355d9c','#c2c69d','#bd654f'],description:'Índice de pressão da engine (0–100), não hPa.',index:true},
 {id:'temperature',label:'Temperatura',colors:['#396bc5','#dacd83','#ce6544'],description:'Índice térmico da engine (0–100), não graus Celsius.',index:true},
 {id:'gust',label:'Rajadas',colors:['#315446','#86c997','#f1af70'],description:'Índice de rajada do campo meteorológico.',index:true},
 {id:'moisture',label:'Umidade do solo',colors:['#8b643f','#88a078','#3fbbc8'],description:'Estado físico residente do solo; as células sem dados ficam tracejadas.'},
]
export const climateMapLayers=Object.freeze(layers.map(l=>Object.freeze({...l,colors:Object.freeze(l.colors)})))
const byId=new Map(climateMapLayers.map(l=>[l.id,l]))
const weatherLayers=climateMapLayers.filter(l=>l.id!=='moisture')
const channels=[...weatherLayers.map(l=>l.id),'windX','windZ']
const modeLabels={auto:'Automático',clear:'Limpo',rain:'Chuva',storm:'Tempestade',fog:'Neblina'}

function visit(g){
 const c=g?.climate,f=c?.field,b=g?.field?.bounds
 // The existing Carta represents one 112m regional square, not a rebased
 // bridge corridor or an edited/voxel/free world. Never clamp an unrelated
 // field to that square or label a global weather envelope as spatial.
 if(!c?.state?.spatial||typeof c.sampleAt!=='function'||!f||g.data?.free||g.voxelMode||g.connection?.active||
  c.fieldChapter!==g.i||b?.x!==half||b?.z!==half||!Number.isFinite(f.cell)||f.cell<=0||
  !Number.isFinite(f.min)||!Number.isFinite(f.max)||!Number.isFinite(f.originX)||!Number.isFinite(f.originZ)||f.min> -half||f.max<half)return null
 const r=g.materialRegion,soil=g.materialState?.moisture
 const moisture=r?.climate?.field===f&&r.originX===f.originX&&r.originZ===f.originZ&&
  typeof soil?.sampleAt==='function'&&soil.stats?.resident>0?soil:null
 return {climate:c,field:f,moisture}
}
export function availableClimateMapLayers(g){
 const source=visit(g)
 return source?climateMapLayers.filter(l=>l.id!=='moisture'||source.moisture):[]
}

const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
function channelValue(row,id){
 const v=row?.[id],max=id==='wind'?windMax:1
 return id==='windX'||id==='windZ'?finite(v,-windMax,windMax)?v:NaN:finite(v,0,max)?v:NaN
}
function soilValue(row){return finite(row?.moisture,0,1)?row.moisture:NaN}

// One bounded capture, only when a regional map layer is requested in the
// paused menu. Half native cell spacing is presentation interpolation, not
// additional weather detail. All channels share this one field-time sample.
export function captureClimateMap(g){
 const source=visit(g);if(!source)return null
 const {climate,field,moisture}=source,n=Math.max(16,Math.min(56,Math.ceil(page/(field.cell*.5))))
 const values=Object.fromEntries(channels.map(k=>[k,new Float32Array(n*n)])),scratch={}
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=-half+(i+.5)*page/n,z=-half+(j+.5)*page/n,k=j*n+i
  for(const id of channels)scratch[id]=NaN
  const read=climate.sampleAt(x,z,scratch)
  for(const id of channels)values[id][k]=channelValue(read,id)
 }
 const local={}
 // Player location is only a legend readout; do not use it to move the
 // regional sample grid or recreate weather around the observer.
 if(finite(g.p?.x,-half,half)&&finite(g.p?.z,-half,half)){
  for(const id of channels)scratch[id]=NaN
  const read=climate.sampleAt(g.p.x,g.p.z,scratch)
  for(const id of channels)local[id]=channelValue(read,id)
  if(moisture)local.moisture=soilValue(moisture.sampleAt(g.p.x+field.originX,g.p.z+field.originZ))
 }
 // Moisture is a discrete native 10m cell state, not a smoothly interpolated
 // humidity estimate. Draw exact cell boundaries; no fallback soil moisture.
 const soil=[]
 if(moisture){
  const cell=regionalMaterialLimits.cellM,ox=field.originX,oz=field.originZ
  for(let iz=Math.floor((oz-half)/cell);iz<Math.ceil((oz+half)/cell);iz++)
   for(let ix=Math.floor((ox-half)/cell);ix<Math.ceil((ox+half)/cell);ix++){
    const x=ix*cell-ox,z=iz*cell-oz
    soil.push({x,z,size:cell,value:soilValue(moisture.sampleAt((ix+.5)*cell,(iz+.5)*cell))})
   }
 }
 return {size:n,extent:half,spacing:page/n,fieldSpacing:field.cell,values,soil,local,mode:modeLabels[climate.state.mode]??climate.state.mode,fieldTime:climate.fieldTime,
  originX:field.originX,originZ:field.originZ,revision:field.revision}
}

function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))}
const ramps=new Map(climateMapLayers.map(l=>[l.id,l.colors.map(rgb)]))
export function climateMapColor(id,value){
 const layer=byId.get(id)
 if(!layer||!finite(value,0,layer.max??1))return [0,0,0,0]
 const t=value/(layer.max??1),i=t<.5?0:1,k=t<.5?t*2:(t-.5)*2,
 [a,b]=ramps.get(id).slice(i,i+2)
 return [...a.map((v,j)=>Math.round(v+(b[j]-v)*k)),255]
}
function formatValue(layer,value){
 if(!Number.isFinite(value))return 'sem dado'
 return layer.id==='wind'?value.toLocaleString('pt-BR',{maximumFractionDigits:2})+'×':Math.round(value*100)+(layer.index?'':'%')
}
export function climateMapLegend(id,snapshot){
 const layer=byId.get(id);if(!layer||!snapshot)return null
 const max=layer.max??1
 const local=formatValue(layer,snapshot.local[id])
 const direction=id==='wind'&&Number.isFinite(snapshot.local.windX)&&Number.isFinite(snapshot.local.windZ)&&snapshot.local.wind>0
   ? ['N','NE','L','SE','S','SO','O','NO'][(Math.round(Math.atan2(snapshot.local.windX,-snapshot.local.windZ)/(Math.PI/4))+8)%8]:null
 return {...layer,low:formatValue(layer,0),mid:formatValue(layer,max/2),high:formatValue(layer,max),
  local:direction?local+' · para '+direction:local,mode:snapshot.mode,fieldTime:snapshot.fieldTime,spacing:id==='moisture'?regionalMaterialLimits.cellM:snapshot.fieldSpacing}
}

export function paintClimateMap(ctx,id,snapshot,projection,document){
 if(!byId.has(id)||!snapshot)return
 const W=ctx.canvas.width,H=ctx.canvas.height
 ctx.save()
 if(id==='moisture'){
  for(const cell of snapshot.soil){
   const a=projection.project(cell.x,cell.z),b=projection.project(cell.x+cell.size,cell.z+cell.size),w=b.x-a.x,h=b.z-a.z
   const c=climateMapColor(id,cell.value)
   ctx.fillStyle=c[3]?'rgba('+c.slice(0,3).join(',')+',0.66)':'rgba(29,35,40,0.22)'
   ctx.fillRect(a.x,a.z,w,h)
   if(!c[3]){
    ctx.save();ctx.beginPath();ctx.rect(a.x,a.z,w,h);ctx.clip();ctx.strokeStyle='#e7e4d980';ctx.lineWidth=1
    ctx.beginPath();for(let x=a.x-h;x<b.x;x+=9){ctx.moveTo(x,b.z);ctx.lineTo(x+h,a.z)}ctx.stroke();ctx.restore()
   }
  }
 }else{
  const {size,values}=snapshot,canvas=document.createElement('canvas');canvas.width=canvas.height=size
  const raster=canvas.getContext('2d'),image=raster.createImageData(size,size)
  for(let k=0;k<size*size;k++)image.data.set(climateMapColor(id,values[id][k]),4*k)
  raster.putImageData(image,0,0)
  ctx.globalAlpha=.67;ctx.imageSmoothingEnabled=true;ctx.drawImage(canvas,0,0,W,H);ctx.globalAlpha=1
  if(id==='wind'){
   // North-up sign convention: +X east, +Z south. Arrows follow actual
   // vector components, no artist-selected directions or synthetic speed.
   const stride=Math.max(1,Math.round(snapshot.fieldSpacing/snapshot.spacing))
   ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath()
   for(let j=1;j<size;j+=stride)for(let i=1;i<size;i+=stride){
    const k=j*size+i,vx=values.windX[k],vz=values.windZ[k],mag=Math.hypot(vx,vz)
    if(!Number.isFinite(mag)||mag<.015)continue
    const x=(i+.5)*W/size,z=(j+.5)*H/size,len=5+15*Math.min(1,mag/windMax),ux=vx/mag,uz=vz/mag,ex=x+ux*len,ez=z+uz*len
    ctx.moveTo(x-ux*len*.5,z-uz*len*.5);ctx.lineTo(ex,ez)
    const tip=5;ctx.moveTo(ex-ux*tip+uz*tip*.65,ez-uz*tip-ux*tip*.65);ctx.lineTo(ex,ez);ctx.lineTo(ex-ux*tip-uz*tip*.65,ez-uz*tip+ux*tip*.65)
   }
   ctx.lineWidth=3.3;ctx.strokeStyle='#142933d9';ctx.stroke();ctx.lineWidth=1.6;ctx.strokeStyle='#f1eee0';ctx.stroke()
  }
 }
 ctx.restore()
}
