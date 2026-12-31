// Metres at the UV boundary, millimetres inside the morphology kernel.
// The resolution never seeds a site, sets the grain size or moves a crack.
import {coatingProfile,coatingSampler} from './pbr-coating.js'
import {clamp,hash,mix,ramp} from './pbr-fields.js'
import {encodeHeightNormalsSteps} from './normal-map.js'

const defaults={
  bark:{widthMm:38,depthMm:19,fissility:.78,coarse:.46,porosity:.36,strata:.7},
  stone:{widthMm:192,depthMm:27,fissility:.71,coarse:.58,porosity:.34,strata:.81},
  soil:{widthMm:41,depthMm:16,fissility:.38,coarse:.45,porosity:.74,strata:.14},
}
const ranges={widthMm:[4,600],depthMm:[1,60],density:[.25,3],fissility:[0,1],
  coarse:[0,1],porosity:[0,1],strata:[0,1],compaction:[0,1]}
export function bounded(value,min,max,key){
  if(!Number.isFinite(value)||value<min||value>max)throw RangeError('Morfologia inválida · '+key)
  return value
}
export function strictObject(raw,allowed){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!allowed.includes(k)))
    throw RangeError('Campo estrutural inválido')
}
export function structuralProfile(raw,preset){
  strictObject(raw,['version','substrate','coat',...Object.keys(ranges)])
  const substrate=preset==='wood'?'bark':preset
  if(raw.version!==2||!Object.hasOwn(defaults,substrate)||raw.substrate!==substrate)
    throw RangeError('Substrato incompatível')
  const out={version:2,substrate}
  const base={...defaults[substrate],density:1,compaction:substrate==='soil'?.36:0}
  for(const [key,[lo,hi]] of Object.entries(ranges))
    out[key]=bounded(Object.hasOwn(raw,key)?raw[key]:base[key],lo,hi,key)
  if(Object.hasOwn(raw,'coat'))out.coat=coatingProfile(raw.coat)
  return Object.freeze(out)
}
const wrap=(v,n)=>(v%n+n)%n
// Precompute the periodic sites, with additive power weights. One-cell
// gutter carries unwrapped positions but canonical IDs and attributes.
// The narrow edge band is the distance to the winning power bisector.
export function fractureNetwork(cols,rows,seed){
  const w=Math.max(2,Math.min(384,Math.round(cols)))
  const h=Math.max(2,Math.min(384,Math.round(rows)))
  const pitch=w+2,sites=new Float32Array(pitch*(h+2)*5)
  for(let j=-1;j<=h;j++)for(let i=-1;i<=w;i++){
    const a=wrap(i,w),b=wrap(j,h),k=((j+1)*pitch+i+1)*5
    sites[k]=.15+.70*hash(a,b,seed)
    sites[k+1]=.15+.70*hash(a,b,seed+1)
    sites[k+2]=.15*hash(a,b,seed+2)
    sites[k+3]=hash(a,b,seed+3)
    sites[k+4]=b*w+a
  }
  return function sample(u,v,out){
    const x=(u-Math.floor(u))*w,y=(v-Math.floor(v))*h,i=Math.floor(x),j=Math.floor(y)
    let a=Infinity,b=Infinity,dx=0,dy=0,bx=0,by=0,site=0
    for(let q=-1;q<=1;q++){
      let k=((j+q+1)*pitch+i)*5
      for(let p=-1;p<=1;p++,k+=5){
        const X=x-i-p-sites[k],Y=y-j-q-sites[k+1],dist=X*X+Y*Y-sites[k+2]
        if(dist<a){
          b=a;bx=dx;by=dy;a=dist;dx=X;dy=Y;site=k
        }else if(dist<b){b=dist;bx=X;by=Y}
      }
    }
    out.dx=dx;out.dy=dy;out.radius=Math.sqrt(dx*dx+dy*dy)
    out.edge=(b-a)/Math.max(.001,2*Math.sqrt((dx-bx)**2+(dy-by)**2))
    out.value=sites[site+3];out.id=sites[site+4]
    return out
  }
}
// Mutable scratch belongs to one compiler, never a shared global. Height,
// constituent and roughness are composed before transfer to optical maps.
export function structuralSample(){
  return {height:0,tone:0,rough:0,fracture:0,porosity:0,exposure:0,mineral:0,grain:0}
}
export function erosion(p,r){
  const wear=r.wear*ramp(.19,.83,p.exposure)
  const chips=r.detail.chips*ramp(.31,.78,p.fracture+.6*p.grain)
  p.height-=r.morphology.depthMm*(.21*wear+.15*chips)
  p.tone+=.15*wear+.12*chips
  p.rough+=.08*chips-.14*wear
}
const byte=x=>Math.round(255*clamp(x))
const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16))
// Symmetric, multi-radius horizon estimate, in metric units. A plane of
// constant slope is not a cavity. Occlusion only affects indirect light.
export function cavityAt(h,n,x,y,mmPerTexel){
  const i=y*n+x,c=h[i]
  let sum=0,weight=0,previous=0
  for(const mm of [2,6,17,41]){
    const r=Math.max(1,Math.round(mm/mmPerTexel))
    if(r===previous||r>=n/2)continue
    previous=r
    const l=(x+n-r)%n,a=(x+r)%n,u=((y+n-r)%n)*n,b=((y+r)%n)*n
    const span=r*mmPerTexel
    const axial=Math.max(0,h[y*n+l]+h[y*n+a]-2*c)+Math.max(0,h[u+x]+h[b+x]-2*c)
    const diag=Math.max(0,h[u+l]+h[b+a]-2*c)+Math.max(0,h[b+l]+h[u+a]-2*c)
    const slope=(axial+diag*Math.SQRT1_2)/(8*span)
    sum+=slope/(1+slope)
    weight++
  }
  return 1-.91*(1-Math.exp(-3.8*sum/Math.max(1,weight)))
}
export const heightRangeM=r=>(r.morphology.depthMm*4+2*(r.morphology.coat?.thicknessMm??(r.detail.deposits?3:0)))/1000
export function* structuralMaps(r,n,sample,rows,normalRows){
  const color=new Uint8Array(4*n*n),normal=new Uint8Array(4*n*n),orm=new Uint8Array(4*n*n)
  const height=new Float32Array(n*n),p=structuralSample(),dark=rgb(r.color),light=rgb(r.accent)
  const coat=coatingSampler(r),living=r.morphology.coat?.kind==='moss'
  const root=living?[46,50,18]:[84,66,49],tip=living?[165,181,65]:[208,182,141],dust=[57,45,33]
  const mmPerTexel=1000*r.detail.meters/n,range=1000*heightRangeM(r)
  for(let y=0;y<n;y++){
    if(y&&y%rows===0)yield
    for(let x=0;x<n;x++){
      const i=y*n+x,k=4*i
      sample((x+.5)/n,(y+.5)/n,p)
      erosion(p,r)
      p.cover=0;p.pigment=0
      coat?.((x+.5)/n,(y+.5)/n,p)
      const dirt=clamp(r.dirt*(.28+.92*p.fracture+p.porosity)+r.detail.stains*.42*(1-p.exposure))
      const tone=clamp(.5+(p.tone-.5)*(.35+.8*r.variation)*r.detail.contrast)
      for(let c=0;c<3;c++){
        const pigment=mix(dark[c],light[c],tone)
        const mineral=p.mineral*(c===0?9:c===1?18:27)
        const substrate=mix(pigment+mineral,dust[c],dirt)
        color[k+c]=byte(mix(substrate,mix(root[c],tip[c],p.pigment),p.cover)/255)
      }
      height[i]=Math.max(-.5*range,Math.min(.5*range,p.height*r.relief))
      orm[k+1]=byte(Math.max(.12,r.roughness+p.rough+.12*dirt))
      orm[k+3]=byte(.5+height[i]/range)
      color[k+3]=normal[k+3]=255
    }
  }
  yield
  for(let y=0;y<n;y++){
    if(y&&y%rows===0)yield
    for(let x=0;x<n;x++)orm[4*(y*n+x)]=byte(cavityAt(height,n,x,y,mmPerTexel))
  }
  yield
  yield* encodeHeightNormalsSteps(height,n,.5/mmPerTexel,normal,{rows:normalRows})
  return [color,normal,orm]
}
