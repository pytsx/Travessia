// Deterministic, bounded regional preparation. Positions are metres. The
// normalized soil, flux and population indices are not SI measurements.
import {noise} from './physics.js'
import {habitualSubstrateMoisture} from './moss-substrate.js'
import {createRegionalClimatology} from './regional-climatology.js'
import {finishSteps} from './preparation.js'

const unit=x=>Math.max(0,Math.min(1,x))
const range=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
const fields=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).every(k=>keys.includes(k))
const names=['height','delta','rock','rain','temperature','exposure','flow','water','wear','sediment','moisture','soil','pioneer','canopy','moss','litter','reserve']
const defaults={version:1,age:240,rain:1,erosion:1,fertility:1}
export function genesisRecipe(raw=defaults){
  if(!fields(raw,Object.keys(defaults))||raw.version!==1||!Number.isInteger(raw.age)||!range(raw.age,0,100000)||
     !range(raw.rain,0,2)||!range(raw.erosion,0,2)||!range(raw.fertility,0,2))throw RangeError('Receita de gênese inválida')
  return Object.freeze({...raw})
}
export function genesisClimate(seed){
  return createRegionalClimatology({version:1,seed,scaleM:96,humidity:[.57,.37],
    precipitation:[.53,.41],temperature:[.57,.34],exposure:[.5,.37]}).local
}

// Exponential response permits century-scale steps without an unstable
// explicit Euler update. A dead cohort enriches the next generation's soil.
const response=(dt,rate)=>1-Math.exp(-dt*rate)
export function succession(out,pioneer,canopy,moss,litter,moisture,temperature,exposure,soil,seedBank,dt){
  const warmth=unit(1-1.7*Math.abs(temperature-.56))
  const vigor=unit((moisture-.08)*1.7)*warmth
  const stress=unit(.16+1.3*(1-vigor)-.64*soil)
  const mortality=.004+.045*stress
  const recruitment=seedBank*soil*vigor*(.04+.16*pioneer)
  // Solve recruitment into gaps and canopy death together. Independently
  // saturating both terms would flip a mature forest at century steps.
  const balance=mortality+recruitment
  const loss=canopy*response(dt,mortality)
  out.canopy=unit(canopy+(recruitment/balance-canopy)*response(dt,balance))
  const herbs=unit((.16+soil)*vigor*1.48)*(1-.80*out.canopy)
  out.pioneer=unit(pioneer+(herbs-pioneer)*response(dt,.62))
  const shade=unit(.84-.72*exposure+.68*out.canopy)
  out.moss=unit(moss+(unit((moisture-.22)*1.5)*shade-moss)*response(dt,.11))
  out.litter=unit(litter*Math.exp(-dt*.047)+loss+.24*Math.max(0,pioneer-out.pioneer))
  return out
}

// Only the cropped core escapes. Frames own their arrays, so pausing and
// revisiting a stage never consume or mutate a generator's scratch state.
function capture(src,stride,pad,cells,step,x0,z0,stage,year,age,protectedAt){
  const n=cells+1,grid={}
  for(const name of names){
    const row=grid[name]=new Float32Array(n*n)
    for(let j=0;j<n;j++){
      const first=(pad+j)*stride+pad
      row.set(src[name].subarray(first,first+n),j*n)
    }
  }
  function sampleAt(x,z,out={},channels=names){
    const u=Math.max(0,Math.min(cells,(x-x0)/step)),v=Math.max(0,Math.min(cells,(z-z0)/step))
    const i=Math.min(cells-1,Math.floor(u)),j=Math.min(cells-1,Math.floor(v)),a=u-i,b=v-j,k=j*n+i
    for(const name of channels){
      const f=grid[name]
      out[name]=(1-b)*((1-a)*f[k]+a*f[k+1])+b*((1-a)*f[k+n]+a*f[k+n+1])
    }
    // Exact reserve boundaries win over interpolation from a coarser
    // neighbour. A protected point cannot inherit a fraction of a cut.
    if(channels===names&&protectedAt(x,z)){
      out.height-=out.delta
      out.reserve=1
      out.wear=out.sediment=out.delta=out.pioneer=out.canopy=out.moss=out.litter=0
    }
    return out
  }
  return {grid,cells,step,x0,z0,stage,year,age,sampleAt}
}

export function* genesisSteps({seed,recipe,step,cells,x0,z0,heightAt,climate=genesisClimate(seed),
  waterAt=()=>0,protectedAt=()=>false,woodland=1,habitatAt=null,snapshots=true,sliced=false}){
  const {age,rain,erosion,fertility}=genesisRecipe(recipe)
  if(!Number.isInteger(seed)||!range(seed,0,0xffffffff)||!range(step,.125,64)||!Number.isInteger(cells)||!range(cells,4,160)||
     !range(x0,-1e6,1e6)||!range(z0,-1e6,1e6)||!range(woodland,0,1)||typeof heightAt!=='function'||typeof climate?.sampleAt!=='function')
    throw RangeError('Domínio da gênese inválido')
  // One D8 transfer reads a neighbour's choice (radius 2). A biological
  // step reads one previous generation (radius 1). Halo covers the entire
  // dependency cone, including the final normal. No neighbour cache reads.
  const passes=age?Math.min(6,1+Math.floor(Math.log2(1+age))):0
  const epochs=age?Math.min(9,Math.ceil(Math.log2(1+age))):0
  const pad=2*passes+epochs+2,n=cells+1+2*pad,count=n*n
  const field=()=>new Float32Array(count)
  const g=Object.fromEntries(names.map(name=>[name,field()]))
  const humidity=field(),sun=field(),source=field(),marsh=field(),forest=field(),meadow=field(),bank=field()
  const bedrock=noise(seed^0x2eb17),cohort=noise(seed^0x182f1),profile={}
  const intent={}
  const frame=(stage,year)=>!snapshots&&year!==age?undefined:capture(g,n,pad,cells,step,x0,z0,stage,year,age,protectedAt)
  for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
    if(sliced&&!i&&j&&j%8===0)yield
    const x=x0+(i-pad)*step,z=z0+(j-pad)*step,y=heightAt(x,z)
    const p=climate.sampleAt(x,z,profile)
    if(![y,p.humidity,p.precipitation,p.temperature,p.exposure].every(Number.isFinite))throw RangeError('Campo regional inválido')
    const lock=protectedAt(x,z)
    const site=habitatAt?.(x,z,intent)
    if(site){
      forest[k]=unit(site.forest)
      meadow[k]=unit(site.meadow)
      marsh[k]=unit(site.marsh)
    }
    source[k]=unit(waterAt(x,z))
    g.reserve[k]=lock?1:0
    g.delta[k]=lock?0:-.44*marsh[k]
    g.height[k]=y+g.delta[k]
    g.rock[k]=site?unit(site.rock):unit(.46+.36*bedrock(x/23,z/23)+.18*bedrock(x/6,z/6))
    g.rain[k]=unit(p.precipitation*rain)
    g.temperature[k]=unit(p.temperature-.006*g.height[k])
    sun[k]=g.exposure[k]=unit(p.exposure)
    humidity[k]=unit(p.humidity*rain)
    bank[k]=unit(.13+.29*cohort(x/8,z/8)+forest[k])
  }
  let result=frame('relief',0)
  yield result
  if(!age)return result
  const offsets=[-n,-1,1,n,-n-1,-n+1,n-1,n+1]
  const debris=field(),incoming=field(),flux=field(),change=field()
  const baseYears=age*.18
  for(let t=0;t<passes;t++){
    incoming.fill(0);flux.fill(0);change.fill(0)
    const duration=Math.min(1.65,Math.log1p(baseYears/passes)/1.8)
    for(let j=1;j<n-1;j++)for(let i=1,k=j*n+1;i<n-1;i++,k++){
      let slope=0,to=k
      for(let d=0;d<8;d++){
        const q=k+offsets[d],s=(g.height[k]-g.height[q])/(d<4?step:step*Math.SQRT2)
        if(s>slope){slope=s;to=q}
      }
      const runoff=g.rain[k]*(.32+.45*g.rock[k])+source[k]*1.8+g.flow[k]
      const move=to===k?0:unit(.54+1.3*slope)
      const wear=g.reserve[k]?0:duration*erosion*.052*unit(slope*3.5)*unit(runoff)*(.98-.82*g.rock[k])
      const load=debris[k]+wear
      const settled=g.reserve[k]?0:load*(1-move*.83)
      g.wear[k]+=wear
      g.sediment[k]+=settled
      change[k]=settled-wear
      incoming[to]+=load-settled
      flux[to]+=move*runoff*.83
      g.water[k]=unit(Math.max(source[k],.85*marsh[k],unit((runoff-1.4)*.22)*(.92-.45*move)))
    }
    debris.set(incoming);g.flow.set(flux)
    for(let k=0;k<count;k++){
      g.height[k]+=change[k];g.delta[k]+=change[k]
    }
    result=frame('water',baseYears*(t+1)/passes)
    yield result
  }
  for(let k=n+1;k<count-n-1;k++){
    const dx=(g.height[k+1]-g.height[k-1])/(2*step),dz=(g.height[k+n]-g.height[k-n])/(2*step)
    g.exposure[k]=unit(sun[k]+.36*(dx-dz)/Math.hypot(1,dx,dz))
    const retention=habitualSubstrateMoisture(humidity[k],g.rain[k],Math.max(g.water[k],.75*marsh[k]))
    g.moisture[k]=unit(.17*humidity[k]+.77*retention+.21*unit(g.flow[k])+.17*forest[k]-.12*g.exposure[k])
    g.soil[k]=unit(fertility*(.21+.39*g.moisture[k]+.29*(1-g.rock[k])+.45*forest[k]+.31*meadow[k]+
      2*g.sediment[k]-.32*unit(Math.hypot(dx,dz))-.68*g.wear[k]))
  }
  result=frame('soil',baseYears)
  yield result
  const previous=field(),out={}
  let year=baseYears
  for(let t=1;t<=epochs;t++){
    const next=t===epochs?age:baseYears+(age-baseYears)*((2**t-1)/(2**epochs-1))
    previous.set(g.canopy)
    for(let k=n+1;k<count-n-1;k++){
      if(g.reserve[k]||source[k]>.55)continue
      const dispersal=(previous[k-1]+previous[k+1]+previous[k-n]+previous[k+n])*.25
      const seeds=unit(bank[k]+.84*dispersal)*woodland*(1-meadow[k])*(1-.86*marsh[k])
      succession(out,g.pioneer[k],previous[k],g.moss[k],g.litter[k],g.moisture[k],g.temperature[k],
        g.exposure[k],g.soil[k],seeds,next-year)
      g.pioneer[k]=out.pioneer;g.canopy[k]=out.canopy;g.moss[k]=out.moss;g.litter[k]=out.litter
      g.soil[k]=unit(g.soil[k]+.069*fertility*out.litter*(1-g.soil[k]))
    }
    year=next
    result=frame(t===epochs?'present':t<=2?'pioneers':'forest',year)
    yield result
  }
  return result
}
export const generateGenesis=options=>finishSteps(genesisSteps({...options,snapshots:false}))

// Region centres are aligned to the world lattice, including negatives.
// Fine meshes are still owned by the host. Only final coarse fields are
// cached. Warming and a synchronous miss drain the very same iterator.
export function regionalGenesis(options,{capacity=6}={}){
  const {cells,step}=options,width=cells*step,cache=new Map()
  if(!range(width,1,10000)||!Number.isInteger(capacity)||!range(capacity,1,32))throw RangeError('Invalid regional budget')
  const address=v=>Math.floor(v/width+.5)
  const key=(i,j)=>i+','+j
  function* prepare(i,j,snapshots=false){
    const id=key(i,j)
    if(cache.has(id))return cache.get(id)
    const tile=yield* genesisSteps({...options,snapshots,sliced:true,x0:(i-.5)*width,z0:(j-.5)*width})
    if(cache.has(id))return cache.get(id)
    if(cache.size>=capacity)cache.delete(cache.keys().next().value)
    cache.set(id,tile)
    return tile
  }
  let last
  function tileAt(x,z){
    if(last&&x>=last.x0&&x<last.x0+width&&z>=last.z0&&z<last.z0+width)return last
    const i=address(x),j=address(z),id=key(i,j)
    last=cache.get(id)
    if(last){cache.delete(id);cache.set(id,last)}
    else last=finishSteps(prepare(i,j))
    return last
  }
  let job
  function warm(x,z,radius){
    if(!job){
      for(let i=address(x-radius);i<=address(x+radius)&&!job;i++)
        for(let j=address(z-radius);j<=address(z+radius);j++)
          if(!cache.has(key(i,j))){job=prepare(i,j);break}
    }
    if(job?.next().done)job=null
  }
  return {sampleAt:(x,z,out,channels)=>tileAt(x,z).sampleAt(x,z,out,channels),
    prepareAt:(x,z)=>prepare(address(x),address(z),true),warm,get resident(){return cache.size}}
}

// Run once before mesh/collision construction. Height, bed, foundations
// and the walking queries of terrainGrid all read this same Float32Array.
export function* formTerrainSteps(field,{protectedAt=()=>false,...inputs}){
  const extent=field.step*field.resolution*.5
  const cells=Math.min(96,Math.max(32,Math.round(extent*1.4)))
  const history=yield* genesisSteps({seed:field.seed,climate:field.climatology,
    heightAt:field.bed??field.height,waterAt:(x,z)=>field.depth?.(x,z)>0?1:0,
    cells,step:2*extent/cells,x0:-extent,z0:-extent,protectedAt,...inputs})
  const scratch={},channels=['delta'],n=field.resolution+1
  for(let j=0,k=0;j<n;j++){
    for(let i=0;i<n;i++,k++){
      const x=i*field.step-extent,z=j*field.step-extent
      if(!protectedAt(x,z))field.heights[k]+=history.sampleAt(x,z,scratch,channels).delta
    }
    if(j%16===15)yield
  }
  field.genesis=history
  return field
}
