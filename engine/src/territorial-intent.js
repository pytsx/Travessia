// World coordinates are metres. Only the brush transactions are authored.
// Neither a raster nor the draw order of resident sectors defines identity.
import {genesisRecipe} from './world-genesis.js'
import {createRegionalClimatology} from './regional-climatology.js'

export const intentions=Object.freeze(['forest','meadow','marsh','stone','river','reserve','raise','lower'])
export const biomes=Object.freeze(['temperate','humid','arid'])
export const regimes=Object.freeze(['rain','dry','spring','summer','autumn','winter'])
const check=(ok,why)=>{if(!ok)throw new RangeError(why)}
const range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
const record=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).every(k=>keys.includes(k))
export const unit=x=>Math.min(1,Math.max(0,x))
export function smooth(x){x=unit(x);return x*x*(3-2*x)}
export function territory(seed=42){
 return {version:1,seed,biome:'temperate',density:1,strokes:[],history:[]}
}
export function validateTerritory(d,extent){
 check(range(extent,8,160)&&record(d,['version','seed','biome','density','strokes','history','genesis','hydraulics'])&&d.version===1&&
   Number.isInteger(d.seed)&&range(d.seed,0,0xffffffff)&&biomes.includes(d.biome)&&range(d.density,.1,1.75)&&
   Array.isArray(d.strokes)&&d.strokes.length<=192&&Array.isArray(d.history)&&d.history.length<=64,
   'Região inválida. Confira a semente, o bioma e o limite de 192 pinceladas.')
 if(d.genesis!==undefined)genesisRecipe(d.genesis)
 if(d.hydraulics!==undefined){
  const h=d.hydraulics,area=4*extent*extent
  check(record(h,['version','mode','apronM','outlet','maxExcavationM3','maxWetAreaM2','maxWaterCapacityM3','access','banks'])&&
   d.genesis===undefined&&h.version===1&&h.mode==='section-flow-v1'&&h.outlet==='boundary-or-confluence-v1'&&
   range(h.apronM,0,Math.min(10,extent))&&Number.isFinite(h.maxExcavationM3)&&h.maxExcavationM3>0&&
   range(h.maxWetAreaM2,Number.MIN_VALUE,area)&&range(h.maxWaterCapacityM3,Number.MIN_VALUE,area*.83),
   'Perfil hidráulico inválido: declare versão, corredor, saída e limites de escavação, área e capacidade geométrica. A formação histórica ainda não pode ser combinada com este modo.')
  if(h.banks!==undefined){
   const b=h.banks
   check(record(b,['version','mode','minWetAreaM2','minWaterCapacityM3'])&&b.version===1&&b.mode==='native-graded-bank-v1'&&
    range(b.minWetAreaM2,Number.MIN_VALUE,h.maxWetAreaM2)&&range(b.minWaterCapacityM3,Number.MIN_VALUE,h.maxWaterCapacityM3),
    'Margens graduadas inválidas: declare versão e limites mínimos da área e capacidade geométrica.')
  }
  if(h.access!==undefined){
   const a=h.access
   check(record(a,['version','mode','points','halfWidthM'])&&a.version===1&&a.mode==='kcc-traverse-v1'&&range(a.halfWidthM,.75,Math.min(12,extent))&&
    Array.isArray(a.points)&&a.points.length>=2&&a.points.length<=32&&Array.from(a.points).every(p=>Array.isArray(p)&&p.length===2&&Array.from(p).every(n=>range(n,-extent,extent)))&&
    a.points.every((p,i)=>i===0||Math.hypot(p[0]-a.points[i-1][0],p[1]-a.points[i-1][1])>.01),
    'Travessia hidráulica inválida: declare trajeto e largura física.')
  }
 }
 let total=0,water=0,days=0
 for(const s of d.strokes){
  check(record(s,['kind','radius','strength','softness','erase','points'])&&intentions.includes(s.kind)&&
    range(s.radius,.5,Math.min(45,extent))&&range(s.strength,.01,1)&&range(s.softness,0,1)&&typeof s.erase==='boolean'&&
    Array.isArray(s.points)&&s.points.length>0&&s.points.length<=256&&
    Array.from(s.points).every(p=>Array.isArray(p)&&p.length===2&&Array.from(p).every(n=>range(n,-extent,extent))),
    'Traço inválido ou fora do domínio. Ajuste a área pintada antes de trocar o tamanho do mundo.')
  total+=s.points.length
  if(s.kind==='river'){
   const [x,z]=s.points[0],[a,b]=s.points.at(-1)
   check(!s.erase&&s.radius>=1&&s.radius<=10&&Math.hypot(a-x,b-z)>=3,'Arraste o rio por pelo menos 3 m, da nascente à saída. Use um raio de 1 a 10 m.')
   water+=1
  }
 }
 for(const h of d.history){
  check(record(h,['days','regime'])&&regimes.includes(h.regime)&&Number.isInteger(h.days)&&range(h.days,1,365),'Período climático inválido.')
  days+=h.days
 }
 check(total<=4096&&water<=8&&days<=730,'A região admite 4.096 pontos, 8 cursos e 730 dias de história autoral.')
 return d
}
export function regionalOrigin({biome,seed}){
 const [h,p,t,e]=biome==='humid'?[.8,.76,.58,.32]:biome==='arid'?[.19,.12,.78,.84]:[.56,.53,.53,.49]
 return createRegionalClimatology({version:1,seed,scaleM:68,humidity:[h,.17],precipitation:[p,.11],temperature:[t,.13],exposure:[e,.15]})
}
export function segmentDistance(x,z,a,b){
 const dx=b[0]-a[0],dz=b[1]-a[1],k=unit(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1))
 return Math.hypot(x-a[0]-dx*k,z-a[1]-dz*k)
}
export function distanceToStroke(x,z,s){
 let distance=Infinity
 for(let i=0;i<s.points.length;i++)distance=Math.min(distance,segmentDistance(x,z,s.points[i],s.points[i+1]??s.points[i]))
 return distance
}
// A stroke contributes at most once per sample, even at corners. Erasing a
// channel removes its whole hydraulic connection, never leaves floating ends.
export function paintTerritory(recipe,s){
 if(s.kind==='river'&&s.erase){
  recipe.strokes=recipe.strokes.filter(r=>r.kind!=='river'||!s.points.some(([x,z])=>distanceToStroke(x,z,r)<r.radius+s.radius))
 }else recipe.strokes.push(s)
}
export function masks(recipe,extent,n){
 const fields=Object.fromEntries(intentions.map(k=>[k,new Float32Array(n*n)]))
 const width=2*extent/n,at=i=>(i+.5)*width-extent,index=x=>Math.max(0,Math.min(n-1,Math.floor((x+extent)/width)))
 const coverage=new Float32Array(n*n)
 for(const s of recipe.strokes){
  const {kind,radius,softness,strength,points}=s,layer=fields[kind]
  coverage.fill(0)
  for(let k=0;k<points.length;k++){
   const a=points[k],b=points[k+1]??a
   const xmin=index(Math.min(a[0],b[0])-radius),xmax=index(Math.max(a[0],b[0])+radius)
   const zmin=index(Math.min(a[1],b[1])-radius),zmax=index(Math.max(a[1],b[1])+radius)
   for(let j=zmin;j<=zmax;j++)for(let i=xmin;i<=xmax;i++){
    const d=segmentDistance(at(i),at(j),a,b)
    const w=smooth((radius-d)/Math.max(width*.3,radius*softness))*strength
    coverage[j*n+i]=Math.max(coverage[j*n+i],w)
   }
  }
  for(let k=0;k<n*n;k++)if(coverage[k])layer[k]=s.erase?layer[k]*(1-coverage[k]):layer[k]+(1-layer[k])*coverage[k]
 }
 return {fields,n,extent,width,at,index,key:(x,z)=>index(z)*n+index(x)}
}
export function fieldSample(map,values,x,z){
 const {n,extent,width}=map,u=Math.max(0,Math.min(n-1,(x+extent)/width-.5)),v=Math.max(0,Math.min(n-1,(z+extent)/width-.5))
 const a=Math.floor(u),b=Math.floor(v),i=b*n+a,r=a<n-1?1:0,d=b<n-1?n:0
 return (1-v+b)*((1-u+a)*values[i]+(u-a)*values[i+r])+(v-b)*((1-u+a)*values[i+d]+(u-a)*values[i+d+r])
}
