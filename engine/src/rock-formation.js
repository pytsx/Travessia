// A deposit at world creation. Only the host can replace it or transfer its
// mass. No time integration, material removal, collider LOD or camera input.
import {dualChunk} from './voxel-dual.js'
import {clamp,hash,mix,ramp} from './pbr-fields.js'
import {surfaceRecipe} from './pbr-surfaces.js'
import {materialCatalogue} from './material-catalogue.js'

export const rockTypes=Object.freeze({
 shale:materialCatalogue['split-shale'].recipe,
 tuff:surfaceRecipe({version:1,preset:'stone',seed:49337,color:'#4a4135',accent:'#cec1a3',relief:.81,roughness:.83,variation:.91,
  detail:{version:1,meters:1,micro:1.28,chips:.16},
  morphology:{version:2,substrate:'stone',widthMm:139,depthMm:24,fissility:.26,strata:.16,porosity:.92,coarse:.32}})
})
const unit=v=>{
 if(!Number.isFinite(v)||v<0||v>1)throw RangeError('Invalid lithology index')
 return v
}
const length=v=>{
 if(!Number.isFinite(v)||v<0)throw RangeError('Invalid formation history')
 return v
}
const finite=v=>{
 if(!Number.isFinite(v))throw RangeError('Invalid formation coordinate')
 return v
}

// The three losses are independently accumulated metres, not shares of
// today's rainfall. Genesis protects authored sites, including zero wear.
export function rockHistoryAt(field,x,z){
 finite(x);finite(z)
 const g=field?.genesis,h=g?.sampleAt(x,z)
 const substrate=field?.surfaceMaterialAt?.(x,z)
 const locked=h?.reserve===1
 const loss=k=>locked?0:length(h?.[k]??0)
 return Object.freeze({
  version:1,substrate:typeof substrate==='string'?substrate:'stone',
  age:length(g?.age??0),rock:unit(h?.rock??.5),water:unit(h?.water??0),
  exposure:unit(h?.exposure??.5),weathering:unit(locked?0:h?.weathering??0),
  wear:loss('wear'),rainWear:loss('rainWear'),riverWear:loss('riverWear'),windWear:loss('windWear'),
  windX:finite(h?.windLoadX??h?.windX??0),windZ:finite(h?.windLoadZ??h?.windZ??0),
  sediment:loss('sediment'),locked
 })
}

function stoneNoise(x,y,z,s){
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
 const a=ramp(0,1,x-i),b=ramp(0,1,y-j),c=ramp(0,1,z-k)
 const row=t=>mix(mix(hash(i,j,t),hash(i+1,j,t),a),mix(hash(i,j+1,t),hash(i+1,j+1,t),a),b)
 return mix(row(s^Math.imul(k,0x67e153)),row(s^Math.imul(k+1,0x67e153)),c)-.5
}

// Distances in a local orthogonal bedding frame. The same warped bedding
// coordinate drives cleavage, mineral changes and the surface chart.
function densityKernel(seed,m,h,yaw,radius){
 const outcrop=ramp(2,6,radius)
 const n=stoneNoise
 const tilt=(hash(1,8,seed)-.5)*.5,roll=(hash(2,9,seed)-.5)*.49
 const f=m.fissility,b=m.strata,p=m.porosity
 const age=h.locked?0:clamp(Math.log1p(h.age)/10)
 const erosion=clamp(h.wear/.22),water=clamp(h.riverWear/.13),wind=clamp(h.windWear/.062)
 const weakened=(.24+.76*(1-h.rock))*(.35*erosion+.32*h.weathering+.33*age)
 const spray=clamp(h.rainWear/.09),compact=1-.58*m.compaction
 const strength=(.6+.4*compact)*(.85+.15*m.coarse)
 const wx=Math.cos(yaw)*h.windX-Math.sin(yaw)*h.windZ,wz=Math.sin(yaw)*h.windX+Math.cos(yaw)*h.windZ
 const drift=Math.max(.001,Math.hypot(wx,wz))
 const phase=hash(51,22,seed)*11
 const spacing=clamp(m.widthMm/800)/Math.sqrt(m.density)+.08
 const round=1.52+.57*p+.34*erosion
 const porous=ramp(.42,.93,p)*(1-f)
 return (x,y,z,data)=>{
  const macro=n(1.58*x,1.81*y,1.58*z,seed)
  const rough=n(4.43*x,5.84*y,4.43*z,seed+11)
  const grain=n(10.3*x,9.8*y,10.7*z,seed+79)
  const band=y+tilt*x+roll*z+.16*macro+.065*rough+.032*grain
  // Ragged vertical joints terminate where the rock is competent.
  const u=x+.38*z+.23*macro+.09*rough+.042*grain
  const v=z-.43*x+.35*macro-.14*rough+.022*grain
  const joint=1-ramp(.009,.115,Math.min(Math.abs(u-.21+.26*tilt+.06*y),Math.abs(v+.32+.13*y)))
  const across=ramp(-.48,.12,n(1.1*x,1.8*band,1.1*z,seed+34)+.1*y)
  const t=band/spacing+phase+.61*macro
  const level=Math.floor(t),rel=t-level
  const ledge=hash(level,43,seed)-.5
  const lip=ramp(.48,.97,rel)*(1-ramp(.965,1,rel))
  const split=1-ramp(0,.18,Math.min(rel,1-rel))
  const bed=b*(.25*ledge+.082*lip-(.072+.07*f)*split)
  const face=Math.max(Math.abs(x+.08*z)-.84,Math.abs(z-.19*x)-.92,Math.abs(y+.06*x)-.89)
  const bevel=Math.max((Math.abs(u)+Math.abs(v))*.65-.83,Math.abs(x-.52*z+.26*y)-1.02)
  const radial=Math.hypot(x*1.06,z*.94,y*.91)
  let d=Math.min((1.04-radial)*round*.6,-face+.08,-bevel+.04)
  // Weakly cemented pyroclastic material rounds through the joint planes
  // and exposes lobes of unequal hardness between the larger vesicles.
  if(porous)d=mix(d,1.04-radial+.19*n(x*2.43,band*3.65,z*2.43,seed+195),porous)
  d+=strength*(.31*macro+.115*rough+.048*grain+bed)
  d-=joint*across*(.07+.24*f+.09*weakened)*compact
  // Wider outcrops expose several blocks. Recession of the crown is
  // asymmetric across persistent joints. Keep the foot broad and rooted.
  if(outcrop){
   const cap=ramp(-.23,.95,y),base=1-ramp(-.95,-.17,y)
   const bevelled=Math.hypot(x-.19*tilt,z-.34*roll)
   const ledges=.32*tilt*x+.38*roll*z+.3*macro+.13*rough
   const scarp=cap*(.23+.53*bevelled+.15*f*joint-ledges)
   d+=outcrop*(.12*base+.106*rough+.065*grain-scarp)
  }
  // The transported fractions drive different cuts: foot scour, rills
  // on exposed shoulders and preferential erosion on the upwind face.
  const foot=1-ramp(.06,.56,Math.abs(y+.34+.12*rough))
  const facing=clamp(.38-.68*(wx*x+wz*z)/drift)
  const loss=.24*water*foot*(.55+.45*h.water)+.16*wind*facing*(.75+.5*rough)
   +.14*spray*(.34+.66*joint)*ramp(-.42,.77,y)*h.exposure+.08*weakened
  d-=loss*(1-.52*clamp(h.sediment/.12)*foot)
  // Vesicles are voids cut into the solid, not embossed circles. Restrict
  // them to the rind so they cannot generate a second detached core.
  let cavity=0
  if(p>.48&&radial>.52){
    const scale=2.28+1.18*m.density
    const a=(x+.11*rough)*scale,c=(z-.12*rough)*scale,e=(band+.06*grain)*scale*1.12
    const i=Math.floor(a),j=Math.floor(e),k=Math.floor(c),s=seed^Math.imul(k,86413)
    const size=(.18+.26*hash(i,j,s))*(p+.15*weakened)
    const gap=(Math.hypot(a-i-.36-.28*hash(i,j,s+1),e-j-.36-.28*hash(i,j,s+2),c-k-.39-.22*hash(i,j,s+3))-size)/scale
    const hole=Math.max(gap,.76-radial)
    cavity=1-ramp(.0,.066,Math.abs(hole))
    d=Math.min(d,hole)
  }
  if(data){
   data[0]=band
   data[1]=clamp(.52+macro*.58+ledge*b*.4+.28*rough)
   data[2]=clamp(.84*joint*across+.57*b*split+.67*cavity)
   data[3]=loss
  }
  return d
 }
}

// Commit just the connected, load-bearing mineral. Air pockets open to
// the exterior stay open. Neither isolated sub-voxel fragments nor trapped
// air acquire a gameplay identity during extraction.
function retainMass(d,n){
 const N=n*n,seen=new Uint8Array(d.length),queue=new Uint32Array(d.length)
 function flood(start,inside){
  queue[0]=start;seen[start]=1
  let count=1
  for(let i=0;i<count;i++){
   const q=queue[i]
   const visit=t=>{if(!seen[t]&&(d[t]>0)===inside){seen[t]=1;queue[count++]=t}}
   if(q%n)visit(q-1)
   if(q%n<n-1)visit(q+1)
   if(q%N>=n)visit(q-n)
   if(q%N<N-n)visit(q+n)
   if(q>=N)visit(q-N)
   if(q<d.length-N)visit(q+N)
  }
 }
 const center=(n>>1)*(N+n+1)
 if(d[center]<=0)throw Error('Missing load-bearing core')
 flood(center,true)
 for(let i=0;i<d.length;i++)if(!seen[i]&&d[i]>0)d[i]=-.01
 flood(0,false)
 for(let i=0;i<d.length;i++)if(!seen[i])d[i]=.01
}

// Dual arc vertices on opposite sides of a saddle can have independent
// identities at identical coordinates. Weld only exact Float32 matches.
function weld({vertices,normals,indices}){
 const seen=new Map(),remap=new Uint32Array(vertices.length/3)
 for(let j=0;j<vertices.length;j+=3){
  const key=vertices[j]+','+vertices[j+1]+','+vertices[j+2]
  if(!seen.has(key)){
   const next=seen.size
   seen.set(key,next)
   vertices.copyWithin(3*next,j,j+3)
   normals.copyWithin(3*next,j,j+3)
  }
  remap[j/3]=seen.get(key)
 }
 for(let j=0;j<indices.length;j++)indices[j]=remap[indices[j]]
 return {vertices:vertices.slice(0,3*seen.size),normals:normals.slice(0,3*seen.size),indices}
}

export function rockFormation({seed,type,radius,height,history=rockHistoryAt(null,0,0),yaw=0,resolution=26}){
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Object.hasOwn(rockTypes,type)||
   !Number.isInteger(resolution)||resolution<8||resolution>40||
   !(finite(radius)>0&&radius<128&&finite(height)>0&&height<128)||!Number.isFinite(yaw))throw RangeError('Invalid rock formation')
 if(history?.version!==1)throw RangeError('Invalid rock history')
 for(const k of ['rock','water','exposure','weathering'])unit(history[k])
 for(const k of ['age','wear','rainWear','riverWear','windWear','sediment'])length(history[k])
 finite(history.windX);finite(history.windZ)
 const recipe=rockTypes[type],profile=recipe.morphology
 const density=densityKernel(seed,profile,history,yaw,radius)
 const L=resolution,N=L+1,step=2.58/L,key=(x,y,z)=>x+N*(y+N*z),local=x=>x*step-1.29
 const field=new Float32Array(N**3)
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  field[key(x,y,z)]=x*y*z===0||Math.max(x,y,z)===L?-.16:density(local(x),local(y),local(z))
 }
 retainMass(field,N)
 const sx=radius*.94,sy=height*.53,sz=radius
 const mesh=dualChunk([0,0,0],(x,y,z)=>[field[key(x,y,z)],0],
    (x,y,z)=>[local(x)*sx,local(y)*sy,local(z)*sz],[L,L,L],1,L)
 const {vertices,indices,normals}=weld(mesh),count=vertices.length/3
 const layer=new Float32Array(count*4),sample=[]
 let bottom=Infinity,top=-Infinity,r=0
 for(let v=0;v<count;v++){
  const j=3*v,x=vertices[j],y=vertices[j+1],z=vertices[j+2]
  bottom=Math.min(y,bottom);top=Math.max(y,top);r=Math.max(r,Math.hypot(x,z))
  density(x/sx,y/sy,z/sz,sample)
  layer[4*v]=sample[0]*sy
  layer[4*v+1]=sample[1];layer[4*v+2]=sample[2];layer[4*v+3]=sample[3]
  const len=Math.hypot(normals[j]/sx,normals[j+1]/sy,normals[j+2]/sz)
  normals[j]/=sx*len;normals[j+1]/=sy*len;normals[j+2]/=sz*len
 }
 const center=(bottom+top)*.5
 for(let j=1;j<vertices.length;j+=3)vertices[j]-=center
 // Positions and triangle order are passed verbatim to the renderer, KCC
 // and sweep queries. World registration happens once in the caller.
 const half=(top-bottom)*.5
 const frozen=Object.freeze({...history})
 const id=JSON.stringify([1,type,seed,radius,height,resolution,yaw,...Object.keys(frozen).sort().map(k=>[k,frozen[k]])])
 return Object.freeze({id,seed,type,history:frozen,vertices,indices,normals,layer,half,r,center,
  bytes:vertices.byteLength+indices.byteLength+normals.byteLength+layer.byteLength,
  solid(x,y,z){return {x:finite(x),z:finite(z),yaw,r,bottom:finite(y)+center-half,top:y+center+half,mesh:{vertices,indices}}}})
}
